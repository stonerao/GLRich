import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { In, type EntityManager } from 'typeorm';
import type { CompatShare } from '../../api-compat/services/api-compat-project.service';
import { Project } from '../../projects/entities/project.entity';
import { ProjectRelease } from '../../project-releases/entities/project-release.entity';
import { ProjectReleasePage } from '../../project-releases/entities/project-release-page.entity';
import { ProjectReleasesService } from '../../project-releases/project-releases.service';
import { ProjectShare } from '../entities/project-share.entity';
import { ShareLink } from '../../share-links/entities/share-link.entity';
import { legacyPageShares, syncLegacyPageLinks } from './page-links';
import { legacyShareBelongsToProject } from './identity';
import {
  collectUnreferencedProjectReleases,
  lockPublicationSource,
} from '../../projects/deletion';

@Injectable()
export class LegacyShareArchiveService {
  constructor(private readonly releases: ProjectReleasesService) {}

  async archive(manager: EntityManager, project: Project) {
    const allShares = project.config.shares as CompatShare[];
    for (const share of allShares.filter((item) => !legacyShareBelongsToProject(project.id, item))) {
      const source = await manager.getRepository(Project).findOne({ where: { id: share.projectId } });
      const sourceHasShare = Array.isArray(source?.config?.shares) && source.config.shares.some(
        (item: CompatShare) => item.id === share.id && item.shareCode === share.shareCode && legacyShareBelongsToProject(source.id, item),
      );
      const archived = await manager.getRepository(ProjectShare).findOne({
        where: { id: share.id, projectId: share.projectId, shareCode: share.shareCode },
      });
      if (!sourceHasShare && !archived) {
        throw new ConflictException('副本包含来源不明的旧分享，无法确认已发布内容已保留，请先核对该分享');
      }
    }
    const shares = allShares.filter((share) => legacyShareBelongsToProject(project.id, share));
    const config = { ...project.config };
    delete config.shares;
    for (const share of shares) {
      const release = await this.releases.createSnapshotInTransaction(
        manager,
        Object.assign(new Project(), project, { config }),
        project.userId,
        share.versionRemark || '旧分享独立快照',
      );
      const releasePages = await manager.getRepository(ProjectReleasePage).find({
        where: { releaseId: release.id },
        order: { sortOrder: 'ASC', createdAt: 'ASC' },
      });
      release.configSnapshot = {
        ...release.configSnapshot,
        pages: release.configSnapshot?.pages ?? releasePages.map((page) => ({
          ...page,
          id: page.sourcePageId,
          createTime: page.createdAt.toISOString(),
          updateTime: page.createdAt.toISOString(),
        })),
        projectName: project.name,
        description: project.description,
        legacyShareMetadata: share,
        legacyShareSource: {
          userId: project.userId,
          createdAt: project.createdAt,
          updatedAt: project.updatedAt,
          draftRevision: project.draftRevision,
        },
      };
      await manager.save(ProjectRelease, release);
      await manager.insert(ProjectShare, {
        id: share.id,
        projectId: project.id,
        releaseId: release.id,
        ...this.shareChanges(share),
        shareCode: share.shareCode,
        routeNavConfig: null,
        createdBy: project.userId,
        createdAt: new Date(share.createTime),
        updatedAt: new Date(share.updateTime),
      });
      const archived = await manager.getRepository(ProjectShare).findOneByOrFail({ id: share.id });
      await syncLegacyPageLinks(manager, archived, release, share);
      await manager.save(ProjectRelease, release);
    }
    // 独立分享与资源 pin 已在当前事务内落盘，后续回收按独立引用判断。
    project.config = { ...project.config, shares: [] };
    await manager.update(Project, project.id, { config: project.config });
  }

  async findProjects(
    manager: EntityManager,
    match: Record<string, unknown>,
    userId?: string,
  ): Promise<Project[]> {
    const query = manager.getRepository(ProjectShare).createQueryBuilder('share')
      .innerJoin(ProjectRelease, 'release', 'release.id = share.releaseId')
      .leftJoin(Project, 'source', 'source.id = share.projectId')
      .where('source.id IS NULL')
      .andWhere("JSON_CONTAINS(release.configSnapshot, :match, '$.legacyShareMetadata') = 1", {
        match: JSON.stringify(match),
      });
    if (userId) query.andWhere('share.createdBy = :userId', { userId });
    const shares = await query.orderBy('share.updatedAt', 'DESC').getMany();
    if (!shares.length) return [];
    const releases = await manager.getRepository(ProjectRelease).find({
      where: { id: In(shares.map((share) => share.releaseId)) },
    });
    const byId = new Map(releases.map((release) => [release.id, release]));
    const links = await manager.getRepository(ShareLink).find({ where: { shareId: In(shares.map((share) => share.id)) } });
    return shares.map((share) => this.project(share, byId.get(share.releaseId)!, links.filter((link) => link.shareId === share.id)));
  }

  async mutate<T>(
    manager: EntityManager,
    projectId: string,
    userId: string,
    mutate: (project: Project, shares: CompatShare[]) => T,
  ): Promise<T> {
    if (await lockPublicationSource(manager, projectId)) {
      throw new NotFoundException('分享不存在');
    }
    const shares = await manager.getRepository(ProjectShare).find({
      where: { projectId, createdBy: userId },
      order: { id: 'ASC' },
      lock: { mode: 'pessimistic_write' },
    });
    const releases = await manager.getRepository(ProjectRelease).find({ where: { projectId } });
    const byId = new Map(releases.map((release) => [release.id, release]));
    const archived = shares.filter((share) => byId.get(share.releaseId)?.configSnapshot?.legacyShareMetadata);
    if (!archived.length) throw new NotFoundException('分享不存在');
    const links = await manager.getRepository(ShareLink).find({
      where: { shareId: In(archived.map((share) => share.id)) },
      order: { id: 'ASC' },
      lock: { mode: 'pessimistic_write' },
    });
    const current = archived.map((share) => this.compatShare(share, byId.get(share.releaseId)!, links.filter((link) => link.shareId === share.id)));
    const previous = new Map(current.map((share) => [share.id, JSON.stringify(share)]));
    const result = mutate(this.project(archived[0], byId.get(archived[0].releaseId)!, links.filter((link) => link.shareId === archived[0].id)), current);
    const byShareId = new Map(current.map((share) => [share.id, share]));
    for (const share of archived) {
      const updated = byShareId.get(share.id);
      if (!updated) {
        await manager.delete(ShareLink, { shareId: share.id });
        await manager.delete(ProjectShare, { id: share.id });
        continue;
      }
      if (JSON.stringify(updated) === previous.get(share.id)) continue;
      const release = byId.get(share.releaseId)!;
      await manager.update(ProjectShare, share.id, this.shareChanges(updated));
      const before = JSON.parse(previous.get(share.id)!) as CompatShare;
      if (JSON.stringify(before.pageShares) !== JSON.stringify(updated.pageShares)) {
        await syncLegacyPageLinks(manager, share, release, updated,
          release.configSnapshot?.legacyPageLinksVersion === 1 ? before : undefined);
      }
      release.configSnapshot = { ...release.configSnapshot, legacyShareMetadata: updated };
      await manager.save(ProjectRelease, release);
    }
    if (current.length < archived.length) {
      await collectUnreferencedProjectReleases(manager, projectId);
    }
    return result;
  }

  private shareChanges(share: CompatShare) {
    return {
      shareName: share.shareName || null,
      password: share.password || null,
      hasPassword: share.hasPassword ? 1 : 0,
      expireTime: share.expireTime ? new Date(share.expireTime) : null,
      maxVisitCount: share.maxVisitCount ?? null,
      visitCount: share.visitCount,
      status: share.status,
      tokens: share.tokens || [],
    };
  }

  private compatShare(share: ProjectShare, release: ProjectRelease, links: ShareLink[]): CompatShare {
    return {
      ...release.configSnapshot!.legacyShareMetadata,
      pageShares: legacyPageShares(release.configSnapshot!.legacyShareMetadata, release, links),
      id: share.id,
      projectId: share.projectId,
      shareCode: share.shareCode,
      shareName: share.shareName || '',
      password: share.password || '',
      hasPassword: share.hasPassword === 1,
      expireTime: share.expireTime?.toISOString(),
      maxVisitCount: share.maxVisitCount ?? undefined,
      visitCount: share.visitCount,
      status: share.status,
      tokens: share.tokens || [],
      updateTime: share.updatedAt.toISOString(),
    };
  }

  private project(share: ProjectShare, release: ProjectRelease, links: ShareLink[]): Project {
    const snapshot = release.configSnapshot!;
    const source = snapshot.legacyShareSource;
    return Object.assign(new Project(), {
      id: share.projectId,
      name: snapshot.projectName,
      description: snapshot.description || '',
      userId: share.createdBy,
      projectType: release.projectType,
      createdAt: new Date(source.createdAt),
      updatedAt: new Date(source.updatedAt),
      draftRevision: source.draftRevision,
      config: { ...snapshot, shares: [this.compatShare(share, release, links)] },
    });
  }
}
