import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { industrialBusinessRuntimeSchema } from '@w3d/contracts/schemas';
import type { IndustrialCreateSession } from '@w3d/contracts/schemas';
import type { EntityManager } from 'typeorm';
import { Project } from '../projects/entities/project.entity';
import { ProjectsService } from '../projects/projects.service';
import { normalizeProjectPageIds } from '../projects/page-identity';
import { ProjectRelease } from '../project-releases/entities/project-release.entity';
import { ProjectReleasePage } from '../project-releases/entities/project-release-page.entity';
import type { IndustrialSourceSnapshot } from './entities/session';
import { hashValue, parseInput, record } from './value';
import { TemplateAssetUseService } from '../projects/template-asset-use.service';

function sceneData(config: unknown): Record<string, unknown> {
  const value = record(config);
  return record(value.w3dProjectData ?? value.projectData ?? value);
}

function findScene(
  value: unknown,
  id: string,
): Record<string, unknown> | undefined {
  if (!value || typeof value !== 'object') return undefined;
  if (Array.isArray(value)) {
    for (const child of value) {
      const found = findScene(child, id);
      if (found) return found;
    }
    return undefined;
  }
  const item = record(value);
  if (
    item.id === id &&
    (record(item.chartConfig).key === 'W3DEditor' || item.type === 'W3DEditor')
  )
    return item;
  for (const key of [
    'componentList',
    'groupList',
    'childrenList',
    'children',
    'components',
  ]) {
    const found = findScene(item[key], id);
    if (found) return found;
  }
  return undefined;
}

@Injectable()
export class IndustrialSourceService {
  constructor(
    private readonly projects: ProjectsService,
    private readonly templateAssets: TemplateAssetUseService,
  ) {}

  permission(project: Project, userId: string, manager?: EntityManager) {
    return this.projects.getCurrentUserPermission(project, userId, false, manager);
  }

  async authorize(
    manager: EntityManager,
    projectId: string,
    userId: string,
    write: boolean,
    lock = false,
  ): Promise<Project> {
    const project = await manager.getRepository(Project).findOne({
      where: { id: projectId },
      ...(lock ? { lock: { mode: 'pessimistic_write' as const } } : {}),
    });
    const permission = project && await this.projects.getCurrentUserPermission(project, userId, false, manager, lock);
    if (!project || !permission)
      throw new NotFoundException('项目不存在');
    if (write && (project.config?.templateSource || !['OWNER', 'EDIT'].includes(permission)))
      throw new ForbiddenException('无权写入该项目的业务数据');
    return project;
  }

  async authorizeRead(manager: EntityManager, projectId: string, userId: string) {
    // 分页授权只读原权限所需字段，不为每页传输整块场景配置。
    const project = await manager.getRepository(Project).createQueryBuilder('project')
      .select('project.userId', 'userId')
      .addSelect("JSON_OBJECT('collaborators', JSON_EXTRACT(project.config, '$.collaborators'), 'templateSource', JSON_EXTRACT(project.config, '$.templateSource'))", 'config')
      .where('project.id = :projectId', { projectId }).getRawOne<{ userId: string; config: unknown }>();
    const config = typeof project?.config === 'string' ? JSON.parse(project.config) : project?.config;
    const permission = project && await this.projects.getCurrentUserPermission({ userId: project.userId, config }, userId, false, manager);
    if (!project || !permission) throw new NotFoundException('项目不存在');
    return { canEdit: !config?.templateSource && ['OWNER', 'EDIT'].includes(permission) };
  }

  async authorizeRetained(manager: EntityManager, host: Project, userId: string, source: IndustrialSourceSnapshot) {
    if (hashValue(source.scene) !== source.sceneHash) throw new BadRequestException('会话保留的场景快照指纹不一致');
    const runtime = parseInput(industrialBusinessRuntimeSchema, source.businessRuntime);
    const sceneRuntime = parseInput(industrialBusinessRuntimeSchema, source.scene.businessRuntime);
    if (hashValue(runtime) !== hashValue(sceneRuntime)) throw new BadRequestException('会话保留的业务配置与场景不一致');
    if (host.id !== source.sourceSceneProjectId && !await this.templateAssets.canUseScene(
      manager, host.id, source.sourceSceneProjectId, userId,
      (project, actor) => this.projects.getCurrentUserPermission(project, actor, false, manager),
    )) await this.authorize(manager, source.sourceSceneProjectId, userId, false);
    if (source.sourceReleaseId && !await manager.getRepository(ProjectRelease).findOne({ where: { id: source.sourceReleaseId, projectId: source.sourceSceneProjectId } }))
      throw new NotFoundException('会话所需的固定源发布版本不可用');
  }

  async resolve(
    manager: EntityManager,
    host: Project,
    userId: string,
    request: IndustrialCreateSession,
  ): Promise<IndustrialSourceSnapshot> {
    let source: Project;
    if (host.id === request.sourceSceneProjectId) source = host;
    else if (host.projectType === '2d' && await this.templateAssets.canUseScene(
      manager, host.id, request.sourceSceneProjectId, userId,
      (project, actor) => this.projects.getCurrentUserPermission(project, actor, false, manager),
    )) {
      // 许可仅允许读取当前二维页面内嵌的配对快照，不授予整个三维工程的读写权限。
      source = (await manager.getRepository(Project).findOne({
        where: { id: request.sourceSceneProjectId }, select: { id: true, projectType: true },
      }))!;
    } else source = await this.authorize(
      manager,
      request.sourceSceneProjectId,
      userId,
      false,
    );
    if (source.projectType !== '3d')
      throw new BadRequestException('业务源必须为三维项目');
    let scene: Record<string, unknown>;
    let sourceRevision: number | null = null;
    let sourceReleaseId: string | null = request.sourceReleaseId ?? null;
    if (host.projectType === '3d') {
      if (
        host.id !== source.id ||
        request.pageUid ||
        request.sceneInstanceId ||
        request.businessReleaseId
      ) {
        throw new BadRequestException('独立三维业务必须使用自身场景');
      }
      if (sourceReleaseId) {
        const release = await manager
          .getRepository(ProjectRelease)
          .findOne({ where: { id: sourceReleaseId, projectId: source.id } });
        if (!release || release.projectType !== '3d')
          throw new NotFoundException('源场景发布快照不存在');
        scene = sceneData(release.configSnapshot);
      } else {
        sourceRevision = source.draftRevision;
        scene = sceneData(source.config);
      }
    } else {
      if (!request.pageUid || !request.sceneInstanceId)
        throw new BadRequestException('二维业务需要明确页面和三维组件实例');
      let content: string;
      if (request.businessReleaseId) {
        const release = await manager.getRepository(ProjectRelease).findOne({
          where: { id: request.businessReleaseId, projectId: host.id },
        });
        const page =
          release &&
          (await manager.getRepository(ProjectReleasePage).findOne({
            where: {
              releaseId: release.id,
              projectId: host.id,
              pageUid: request.pageUid,
            },
          }));
        if (!page) throw new NotFoundException('业务页面发布快照不存在');
        content = page.contentJson;
      } else {
        const pages: unknown = record(host.config).pages;
        const page = Array.isArray(pages)
          ? normalizeProjectPageIds(host.id, pages.map(record)).find((item) => item.pageUid === request.pageUid)
          : undefined;
        if (!page || typeof page.contentJson !== 'string')
          throw new NotFoundException('业务页面不存在');
        content = page.contentJson;
      }
      let pageData: unknown;
      try {
        pageData = JSON.parse(content);
      } catch {
        throw new BadRequestException('业务页面快照无法解析');
      }
      const component = findScene(pageData, request.sceneInstanceId);
      const option = record(component?.option);
      const reference = record(option.projectSource);
      if (!component || reference.projectId !== source.id)
        throw new BadRequestException('页面未引用指定源场景');
      sourceReleaseId =
        typeof reference.releaseId === 'string' && reference.releaseId
          ? reference.releaseId
          : null;
      if (
        request.sourceReleaseId !== undefined &&
        request.sourceReleaseId !== sourceReleaseId
      )
        throw new BadRequestException('源发布版本与页面快照不一致');
      if (!sourceReleaseId) {
        const revision =
          typeof reference.revision === 'string' &&
          /^\d+:/.test(reference.revision)
            ? Number(reference.revision.split(':')[0])
            : NaN;
        if (!Number.isInteger(revision) || revision < 0)
          throw new BadRequestException('页面场景缺少可验证的来源版本');
        sourceRevision = revision;
      } else {
        const release = await manager
          .getRepository(ProjectRelease)
          .findOne({ where: { id: sourceReleaseId, projectId: source.id } });
        if (!release)
          throw new NotFoundException('页面引用的源场景发布版本不存在');
      }
      // 页面保存的内嵌快照是业务事实源，源工程的后续编辑不能改变已创建会话。
      scene = sceneData(option.projectData);
    }
    if (
      request.sourceRevision !== undefined &&
      request.sourceRevision !== sourceRevision
    )
      throw new BadRequestException('源草稿版本与保存的场景不一致');
    if (!scene.scene && !Array.isArray(scene.components))
      throw new BadRequestException('场景快照未保存工程数据');
    const businessRuntime = parseInput(
      industrialBusinessRuntimeSchema,
      scene.businessRuntime,
    );
    if (!businessRuntime.enabled)
      throw new BadRequestException('当前场景尚未启用工业业务');
    if (businessRuntime.profile !== 'alumina')
      throw new BadRequestException({
        code: 'INDUSTRIAL_PROFILE_UNSUPPORTED',
        message: '当前服务不支持该业务规则版本',
      });
    return {
      sourceSceneProjectId: source.id,
      sourceRevision,
      sourceReleaseId,
      businessReleaseId: request.businessReleaseId ?? null,
      pageUid: request.pageUid ?? null,
      sceneInstanceId: request.sceneInstanceId ?? null,
      sceneHash: hashValue(scene),
      scene,
      businessRuntime,
    };
  }
}
