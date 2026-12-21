import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { In, Repository, type EntityManager } from 'typeorm';
import { Project } from './entities/project.entity';
import { ProjectRelease } from '../project-releases/entities/project-release.entity';
import { ProjectTemplate } from '../project-templates/entities/project-template.entity';
import { ProjectCommunityItem } from '../project-community/entities/project-community-item.entity';
import { ProjectShare } from '../project-shares/entities/project-share.entity';
import { lockPublicationSource } from './deletion';
import type { ResourceReference } from '../resources/storage/types';
import type { ModelDependency } from '../models/storage/types';

export type TemplateAssetUseReference = ResourceReference | ModelDependency;
type GrantPayload = {
  schemaVersion: 1;
  rootProjectId: string;
  rootReleaseId: string;
  createdBy: string;
  projectIds: string[];
  templateReleaseId: string;
  dependencies: TemplateAssetUseReference[];
};
type Grant = { payload: GrantPayload; signature: string };

function canonical(value: any): any {
  if (Array.isArray(value)) return value.map(canonical);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonical(value[key])]));
}

@Injectable()
export class TemplateAssetUseService {
  constructor(
    @InjectRepository(Project) private readonly projects: Repository<Project>,
    private readonly config: ConfigService,
  ) {}

  private signature(payload: GrantPayload): string {
    const secret = this.config.get<string>('TEMPLATE_ASSET_GRANT_SECRET') || this.config.get<string>('JWT_SECRET');
    if (!secret || secret.length < 32 || /^(your[-_]|change[-_]?me|dev(elopment)?[-_]|(w3d[-_])?jwt[-_]secret|secret$)/i.test(secret))
      throw new InternalServerErrorException('模板资源使用许可需要至少 32 字符的持久签名密钥；请配置 TEMPLATE_ASSET_GRANT_SECRET');
    return createHmac('sha256', secret).update('w3d-template-asset-use:v1\n').update(JSON.stringify(canonical(payload))).digest('hex');
  }

  issue(payload: GrantPayload): Grant {
    return { payload, signature: this.signature(payload) };
  }

  private verify(release: ProjectRelease): GrantPayload | null {
    const grant: Grant | undefined = release.configSnapshot?.templateAssetUseGrant;
    if (!grant?.payload || typeof grant.signature !== 'string' || !/^[a-f0-9]{64}$/.test(grant.signature)) return null;
    const payload = grant.payload;
    if (payload.schemaVersion !== 1 || payload.rootReleaseId !== release.id || payload.rootProjectId !== release.projectId || payload.createdBy !== release.createdBy) return null;
    return timingSafeEqual(Buffer.from(grant.signature, 'hex'), Buffer.from(this.signature(payload), 'hex')) ? payload : null;
  }

  async lockConsumerGrantRoots(
    manager: EntityManager,
    projectId: string,
    userId: string,
  ): Promise<string[]> {
    const roots = await manager
      .getRepository(ProjectRelease)
      .createQueryBuilder('release')
      .select('release.projectId', 'projectId')
      .distinct(true)
      .where('release.createdBy = :userId', { userId })
      .andWhere('release.projectId != :projectId', { projectId })
      .andWhere(
        "JSON_CONTAINS(release.configSnapshot, :consumer, '$.templateAssetUseGrant.payload.projectIds') = 1",
        { consumer: JSON.stringify(projectId) },
      )
      .orderBy('release.projectId', 'ASC')
      .getRawMany<{ projectId: string }>();
    const orphanRoots: string[] = [];
    for (const root of roots) {
      // 先锁根工程或版本，再清理副本资产，串行化根工程与副本的并发删除。
      if (await lockPublicationSource(manager, root.projectId)) continue;
      const releases = await manager.getRepository(ProjectRelease).find({
        where: { projectId: root.projectId, createdBy: userId },
      });
      if (
        releases.some((release) =>
          this.verify(release)?.projectIds.includes(projectId),
        )
      )
        orphanRoots.push(root.projectId);
    }
    return orphanRoots;
  }

  async canUse(
    userId: string,
    reference: TemplateAssetUseReference,
    releasePins: string[],
    canRead: (project: Project, userId: string) => unknown | Promise<unknown>,
    manager: EntityManager = this.projects.manager,
  ): Promise<boolean> {
    if (!releasePins.length) return false;
    const releases = await manager.getRepository(ProjectRelease).find({ where: { id: In(releasePins) } });
    const expected = JSON.stringify(canonical(reference));
    for (const release of releases) {
      const dependencies: TemplateAssetUseReference[] = release.configSnapshot?.assetDependencies || [];
      if (dependencies.some((item) => JSON.stringify(canonical(item)) === expected)) {
        const template = await manager.getRepository(ProjectTemplate).exists({ where: [
          { releaseId: release.id, status: 'ENABLED', visibility: 'LOGIN_VISIBLE' },
          { releaseId: release.id, status: 'ENABLED', visibility: 'PRIVATE', createdBy: userId },
        ] });
        if (template) return true;
        if (await manager.getRepository(ProjectCommunityItem).exists({ where: { releaseId: release.id, status: 'ENABLED', visibility: 'PUBLIC' } })) return true;
        if (await manager.getRepository(ProjectShare).exists({ where: { releaseId: release.id, createdBy: userId } })) return true;
      }
      const payload = this.verify(release);
      if (!payload) continue;
      if (!payload.dependencies.some((item) => JSON.stringify(canonical(item)) === expected)) continue;
      const consumers = await manager.getRepository(Project).find({ where: { id: In(payload.projectIds), userId: payload.createdBy } });
      const permissions = await Promise.all(consumers.map((project) => canRead(project, userId)));
      if (permissions.some(Boolean)) return true;
    }
    return false;
  }

  async canUseScene(
    manager: EntityManager,
    hostId: string,
    sourceId: string,
    userId: string,
    canRead: (project: Project, userId: string) => unknown | Promise<unknown>,
  ): Promise<boolean> {
    const host = await manager.getRepository(Project).findOne({ where: { id: hostId } });
    if (!host || host.projectType !== '2d' || !(await canRead(host, userId))) return false;
    const source = await manager.getRepository(Project).findOne({ where: { id: sourceId }, select: { id: true, userId: true, projectType: true } });
    if (!source || source.projectType !== '3d') return false;
    const releases = await manager.getRepository(ProjectRelease).find({ where: { projectId: host.id } });
    return releases.some((release) => {
      const payload = this.verify(release);
      return payload && payload.createdBy === host.userId && source.userId === host.userId &&
        payload.projectIds.includes(sourceId) && sourceId !== host.id;
    });
  }
}
