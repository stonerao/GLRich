import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'crypto';
import { isUUID } from 'class-validator';
import { DataSource, Repository } from 'typeorm';
import type { EntityManager } from 'typeorm';
import { Project } from '../projects/entities/project.entity';
import { ProjectsService } from '../projects/projects.service';
import { normalizeProjectPageIds } from '../projects/page-identity';
import { hasActivePageLocks } from '../projects/page-lock';
import { ProjectPage } from '../project-pages/entities/project-page.entity';
import { ProjectRelease } from './entities/project-release.entity';
import { ProjectReleasePage } from './entities/project-release-page.entity';
import type { ProjectPageRole } from '../project-pages/entities/project-page.entity';
import { ReleaseAssetsService } from './release-assets.service';
import { withoutDraftBiSource, withoutDraftBiSourceConfig } from './draft-bi-source';
import { assertNoRetiredComponents } from './retired-components';

type LegacyCompatPage = {
  id: string;
  pageUid: string;
  pageName: string;
  pageCode?: string;
  description?: string;
  width?: number;
  height?: number;
  backgroundColor?: string;
  backgroundImage?: string;
  folderId?: string | null;
  sortOrder?: number;
  isHome?: number;
  pageRole?: ProjectPageRole;
  parentPageUid?: string | null;
  defaultChildPageUid?: string | null;
  contentJson?: string;
};

type LegacyPageFolder = {
  id: string;
  name: string;
  parentId?: string | null;
  order?: number;
};

type ProjectConfigSnapshot = Record<string, any> | null;

@Injectable()
export class ProjectReleasesService {
  constructor(
    @InjectRepository(ProjectRelease)
    private readonly releaseRepository: Repository<ProjectRelease>,
    @InjectRepository(ProjectReleasePage)
    private readonly releasePageRepository: Repository<ProjectReleasePage>,
    private readonly projectsService: ProjectsService,
    private readonly dataSource: DataSource,
    private readonly assets: ReleaseAssetsService,
  ) {}

  async assertCanManageProject(project: Pick<Project, 'userId' | 'config'>, userId: string, manager?: EntityManager) {
    if (!(await this.projectsService.canEditProject(project, userId, manager, Boolean(manager)))) {
      throw new ForbiddenException('当前无权管理项目版本');
    }
  }

  private async findManageableProject(projectId: string, userId: string) {
    const project = await this.projectsService.findOneAccessibleByUser(projectId, userId);
    await this.assertCanManageProject(project, userId);
    return project;
  }

  private assertDraftRevision(project: Project, expectedRevision?: number) {
    if (expectedRevision === undefined) return;
    if (!Number.isInteger(expectedRevision) || expectedRevision < 0) {
      throw new BadRequestException('草稿版本无效');
    }
    if (Number(project.draftRevision) !== expectedRevision) {
      throw new ConflictException({
        code: 'PROJECT_REVISION_CONFLICT',
        message: '项目草稿已更新，请重新加载项目后再操作',
        currentRevision: project.draftRevision,
        expectedRevision,
      });
    }
  }

  async list(userId: string, projectId: string) {
    const project = await this.findManageableProject(projectId, userId);
    await this.ensureLegacyPublishedRelease(project, userId);
    return this.releaseRepository.find({
      where: { projectId },
      order: { versionNo: 'DESC' },
    });
  }

  async getCurrentPublished(userId: string, projectId: string) {
    const project = await this.findManageableProject(projectId, userId);
    await this.ensureLegacyPublishedRelease(project, userId);

    let release = project.currentPublishedReleaseId
      ? await this.releaseRepository.findOne({
          where: { id: project.currentPublishedReleaseId, projectId },
        })
      : null;

    if (!release) {
      release = await this.releaseRepository.findOne({
        where: { projectId, isCurrentPublished: 1 },
        order: { versionNo: 'DESC' },
      });
    }

    if (!release) {
      throw new NotFoundException('当前项目没有已发布版本');
    }

    return {
      ...release,
      projectName: project.name,
      projectType: this.getProjectType(project, release.projectType),
    };
  }

  async listPages(userId: string, releaseId: string) {
    const release = await this.releaseRepository.findOne({
      where: { id: releaseId },
    });

    if (!release) {
      throw new NotFoundException('发布版本不存在');
    }

    await this.findManageableProject(release.projectId, userId);
    return this.releasePageRepository.find({
      where: { releaseId },
      order: { sortOrder: 'ASC', createdAt: 'ASC' },
    });
  }

  async getScreenSnapshot(userId: string, projectId: string, releaseId: string) {
    if (!isUUID(projectId) || !isUUID(releaseId)) throw new BadRequestException('工程或版本标识无效');
    const project = await this.projectsService.findAccessSummary(projectId);
    if (!project || !(await this.projectsService.getCurrentUserPermission(project, userId))) {
      throw new NotFoundException('项目不存在');
    }
    await this.assertCanManageProject(project, userId);
    // 二维发布页以独立快照为准，configSnapshot 可能重复包含整套页面正文。
    const release = await this.releaseRepository.findOne({
      select: { id: true, projectId: true, pageFolders: true },
      where: { id: releaseId, projectId },
    });
    if (!release) throw new NotFoundException('发布版本不存在');
    const pages = await this.releasePageRepository.find({
      where: { releaseId, projectId },
      order: { sortOrder: 'ASC', createdAt: 'ASC' },
    });
    return { id: release.id, projectId: release.projectId, pageFolders: release.pageFolders, pages };
  }

  async getSnapshot(userId: string, projectId: string, releaseId: string) {
    if (!isUUID(projectId) || !isUUID(releaseId)) throw new BadRequestException('工程或版本标识无效');
    const project = await this.findManageableProject(projectId, userId);
    const release = await this.releaseRepository.findOneBy({ id: releaseId, projectId });
    if (!release) throw new NotFoundException('发布版本不存在');
    return { ...release, projectName: project.name };
  }

  async captureExportProject(manager: EntityManager, project: Project, releaseId?: string) {
    const { id, name, description } = project;
    let projectType = project.projectType;
    let config = { ...(project.config ?? {}) };
    if (releaseId) {
      const release = await manager.getRepository(ProjectRelease).findOneBy({ id: releaseId, projectId: id });
      if (!release) throw new NotFoundException({ code: 'RESOURCE_NOT_FOUND', message: '找不到该工程的版本快照' });
      projectType = this.getProjectType(null, release.projectType);
      const releasePages = await manager.getRepository(ProjectReleasePage).find({
        where: { releaseId, projectId: id }, order: { sortOrder: 'ASC', createdAt: 'ASC' },
      });
      if (this.projectRequiresPageSnapshot(projectType) && !releasePages.length) {
        throw new BadRequestException({ code: 'EXPORT_SOURCE_UNAVAILABLE', message: '该版本没有可导出的页面快照' });
      }
      config = { ...(release.configSnapshot ?? {}) };
      if (releasePages.length) config = this.buildReleasePageCompatConfig(release, releasePages, config);
    } else if (!Object.hasOwn(config, 'pages')) {
      const pages = await this.loadSnapshotPages(manager, project);
      config.pages = pages.length ? pages : undefined;
    }
    for (const field of ['collaborators', 'shares', 'templateSource']) delete config[field];
    if (Array.isArray(config.pages)) {
      config.pages = config.pages.map((value: Record<string, unknown>) => {
        const page = { ...value };
        for (const field of ['lockStatus', 'lockUserId', 'lockUsername', 'lockTime', 'lockSessionId', 'publishedContentJson']) delete page[field];
        return page;
      });
    }
    return { id, name, description, projectType, config: withoutDraftBiSourceConfig(config) };
  }

  async create(
    userId: string,
    projectId: string,
    versionRemark?: string,
    publishNow = false,
    expectedRevision?: number,
  ) {
    await this.findManageableProject(projectId, userId);
    return this.dataSource.transaction(async (manager) => {
      // 草稿、页集合和版本号在同一项目锁内冻结，避免混入并发保存或残留旧页。
      const project = await manager.getRepository(Project).findOne({
        where: { id: projectId }, lock: { mode: 'pessimistic_write' },
      });
      if (!project) throw new NotFoundException('项目不存在');
      return this.createSnapshotInTransaction(
        manager,
        project,
        userId,
        versionRemark,
        publishNow,
        expectedRevision,
      );
    });
  }

  // 调用方先持有工程写锁，快照、版本号和资源 pin 共用同一事务。
  async createSnapshotInTransaction(
    manager: EntityManager,
    project: Project,
    userId: string,
    versionRemark?: string,
    publishNow = false,
    expectedRevision?: number,
    snapshotName?: string,
  ) {
    await this.assertCanManageProject(project, userId, manager);
    this.assertDraftRevision(project, expectedRevision);
    if (versionRemark != null && typeof versionRemark !== 'string') {
      throw new BadRequestException('版本说明必须为文本');
    }
    versionRemark = versionRemark?.trim();
    if (versionRemark && [...versionRemark].length > 500) {
      throw new BadRequestException('版本说明最多 500 个字符');
    }
    const projectId = project.id;
    const releaseId = randomUUID();
    const projectType = this.getProjectType(project);
    const configSnapshot = withoutDraftBiSourceConfig(this.cloneProjectConfig(project.config) || {});
    const pages = (await this.loadSnapshotPages(manager, project)).map((page) => ({
      ...page, contentJson: withoutDraftBiSource(page.contentJson || ''),
    }));
    if (this.projectRequiresPageSnapshot(projectType) && !pages.length) {
      throw new BadRequestException('项目下没有页面，无法发布');
    }
    assertNoRetiredComponents(pages);
    const latestRelease = await manager.getRepository(ProjectRelease).findOne({
      where: { projectId }, order: { versionNo: 'DESC' },
    });
    const versionNo = (latestRelease?.versionNo || 0) + 1;
    configSnapshot.assetDependencies = await this.assets.pinSnapshot(manager, configSnapshot, pages, releaseId, userId);
    await manager.save(ProjectRelease, {
      id: releaseId,
      projectId,
      versionNo,
      versionName: snapshotName ?? `v${versionNo}`,
      versionRemark: versionRemark || null,
      releaseStatus: 'PUBLISHED',
      isCurrentPublished: 0,
      createdBy: userId,
      pageFolders: this.getLegacyPageFolders(project),
      configSnapshot,
      projectType,
    });

    if (pages.length) {
      await manager.save(
        ProjectReleasePage,
        pages.map((page) => ({
          id: randomUUID(),
          releaseId,
          projectId,
          sourcePageId: page.id,
          pageUid: page.pageUid,
          pageName: page.pageName,
          pageCode: page.pageCode,
          description: page.description,
          width: page.width,
          height: page.height,
          backgroundColor: page.backgroundColor,
          backgroundImage: page.backgroundImage,
          folderId: (page as any).folderId || null,
          sortOrder: page.sortOrder,
          isHome: page.isHome,
          pageRole: this.normalizePageRole((page as any).pageRole),
          parentPageUid: page.parentPageUid ?? null,
          defaultChildPageUid: page.defaultChildPageUid ?? null,
          contentJson: page.contentJson,
        })),
      );
    }

    const projectPatch: Partial<Project> = {
      latestReleaseId: releaseId,
    };

    if (publishNow) {
      await manager.update(ProjectRelease, { projectId }, { isCurrentPublished: 0 });
      await manager.update(ProjectRelease, { id: releaseId }, { isCurrentPublished: 1 });
      projectPatch.currentPublishedReleaseId = releaseId;
      projectPatch.publishTime = new Date();
    }

    await manager.update(Project, { id: projectId }, projectPatch);
    return manager.getRepository(ProjectRelease).findOneByOrFail({ id: releaseId });
  }

  async publish(userId: string, projectId: string, releaseId: string) {
    await this.findManageableProject(projectId, userId);
    await this.dataSource.transaction(async (manager) =>
      this.publishInTransaction(manager, await this.lockProject(manager, projectId), userId, releaseId));
    return { success: true };
  }

  async currentReleaseId(manager: EntityManager, project: Project) {
    if (project.currentPublishedReleaseId) return project.currentPublishedReleaseId;
    const legacy = await manager.getRepository(ProjectRelease).findOne({
      where: { projectId: project.id, isCurrentPublished: 1 }, order: { versionNo: 'DESC' }, select: ['id'],
    });
    return legacy?.id ?? null;
  }

  async publishInTransaction(
    manager: EntityManager, project: Project, userId: string, releaseId: string,
    expectedCurrentReleaseId?: string | null,
  ) {
    await this.assertCanManageProject(project, userId, manager);
    const projectId = project.id;
    if (expectedCurrentReleaseId !== undefined) {
      const currentReleaseId = await this.currentReleaseId(manager, project);
      if (currentReleaseId !== expectedCurrentReleaseId) {
        throw new ConflictException({
          code: 'RELEASE_POINTER_CONFLICT', message: '线上版本已变化，请重新提交审批',
          details: { expectedCurrentReleaseId, currentReleaseId },
        });
      }
    }
    const exists = await manager.getRepository(ProjectRelease).existsBy({ id: releaseId, projectId });
    if (!exists) throw new NotFoundException('发布版本不存在');
    const pages = await manager.getRepository(ProjectReleasePage).find({
      where: { releaseId }, select: ['pageName', 'contentJson'],
    });
    assertNoRetiredComponents(pages);
    await manager.update(ProjectRelease, { projectId }, { isCurrentPublished: 0 });
    await manager.update(ProjectRelease, { id: releaseId }, { isCurrentPublished: 1 });
    await manager.update(Project, { id: projectId }, {
      currentPublishedReleaseId: releaseId, latestReleaseId: releaseId, publishTime: new Date(),
    });
    return { currentPublishedReleaseId: releaseId };
  }

  async restoreDraft(
    userId: string,
    projectId: string,
    releaseId: string,
    expectedRevision?: number,
  ) {
    await this.findManageableProject(projectId, userId);
    const { draftRevision } = await this.dataSource.transaction(async (manager) =>
      this.restoreDraftInTransaction(manager, await this.lockProject(manager, projectId), userId, releaseId, expectedRevision));
    return { success: true, draftRevision };
  }

  async restoreDraftInTransaction(
    manager: EntityManager, project: Project, userId: string, releaseId: string, expectedRevision?: number,
  ) {
    const projectId = project.id;
    await this.assertCanManageProject(project, userId, manager);
    this.assertDraftRevision(project, expectedRevision);
    const legacyConfig = project.config ?? {};
    const hasLockedPage = Object.hasOwn(legacyConfig, 'pages')
      ? hasActivePageLocks(legacyConfig)
      : await manager.getRepository(ProjectPage).existsBy({ projectId, lockStatus: 1 });
    if (hasLockedPage) {
      throw new ConflictException({ code: 'PAGE_LOCK_CONFLICT', message: '工程有页面正在编辑，关闭相关编辑会话后再恢复草稿' });
    }
    const release = await manager.getRepository(ProjectRelease).findOne({
      where: { id: releaseId, projectId },
    });
    const releasePages = await manager.getRepository(ProjectReleasePage).find({
      where: { releaseId, projectId },
      order: { sortOrder: 'ASC', createdAt: 'ASC' },
    });

    if (!release) {
      throw new NotFoundException('发布快照不存在');
    }

    const projectType = this.getProjectType(project, release.projectType);
    if (this.projectRequiresPageSnapshot(projectType) && !releasePages.length) {
      throw new NotFoundException('发布快照不存在');
    }

    const snapshotConfig = this.buildRestoredProjectConfig(project, release, releasePages);
    // 恢复只替换草稿，保留旧表原始行和已发布快照。
    const draftRevision = project.draftRevision + 1;
    await manager.update(Project, { id: projectId }, {
      draftUpdatedAt: project.currentPublishedReleaseId === releaseId && project.publishTime ? project.publishTime : new Date(),
      config: snapshotConfig,
      draftRevision,
    });
    return { draftRevision };
  }

  private async lockProject(manager: EntityManager, id: string) {
    const project = await manager.getRepository(Project).findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
    if (!project) throw new NotFoundException('项目不存在');
    return project;
  }

  private getLegacyPages(project: Project): LegacyCompatPage[] {
    const pages = (project.config as any)?.pages;
    if (!Array.isArray(pages)) {
      return [];
    }
    return normalizeProjectPageIds(project.id, pages as LegacyCompatPage[]);
  }

  private async loadSnapshotPages(manager: EntityManager, project: Project): Promise<Array<ProjectPage & Pick<LegacyCompatPage, 'parentPageUid' | 'defaultChildPageUid'>>> {
    const repository = manager.getRepository(ProjectPage);
    if (!Object.prototype.hasOwnProperty.call(project.config || {}, 'pages')) {
      return repository.find({
        where: { projectId: project.id },
        order: { sortOrder: 'ASC', createdAt: 'ASC' },
        lock: { mode: 'pessimistic_read' },
      });
    }
    if (!Array.isArray(project.config?.pages)) {
      throw new BadRequestException('项目页面配置无效，无法创建发布快照');
    }
    return this.getLegacyPages(project).map((page) => Object.assign(repository.create({
      id: page.id,
      projectId: project.id,
      pageUid: page.pageUid,
      pageName: page.pageName,
      pageCode: page.pageCode || null,
      description: page.description || null,
      width: page.width ?? 1920,
      height: page.height ?? 1080,
      backgroundColor: page.backgroundColor || '#00000000',
      backgroundImage: page.backgroundImage || null,
      folderId: page.folderId || null,
      sortOrder: page.sortOrder ?? 0,
      isHome: page.isHome || 0,
      pageRole: this.normalizePageRole(page.pageRole),
      lockStatus: 0,
      lockUserId: null,
      lockUsername: null,
      lockTime: null,
      contentJson: page.contentJson || '',
    }), { parentPageUid: page.parentPageUid, defaultChildPageUid: page.defaultChildPageUid }));
  }

  private getLegacyPageFolders(project: Project): LegacyPageFolder[] {
    const folders = (project.config as any)?.pageFolders;
    return Array.isArray(folders) ? folders : [];
  }

  private getProjectType(project?: Project | null, fallback = '2d') {
    const raw = project?.projectType || fallback;
    return typeof raw === 'string' && raw.trim() ? raw.trim() : '2d';
  }

  private projectRequiresPageSnapshot(projectType: string) {
    return projectType === '2d';
  }

  private normalizePageRole(value: unknown): ProjectPageRole {
    return value === 'control' ? 'control' : 'display';
  }

  private cloneProjectConfig(config: any): ProjectConfigSnapshot {
    if (!config || typeof config !== 'object') {
      return null;
    }

    try {
      return JSON.parse(JSON.stringify(config)) as ProjectConfigSnapshot;
    } catch {
      return null;
    }
  }

  private buildReleasePageCompatConfig(
    release: ProjectRelease,
    releasePages: ProjectReleasePage[],
    fallbackConfig: any,
  ) {
    return {
      ...(fallbackConfig || {}),
      pages: releasePages.map((page) => ({
        id: page.sourcePageId || page.id,
        pageUid: page.pageUid,
        pageName: page.pageName,
        pageCode: page.pageCode || '',
        description: page.description || '',
        width: page.width,
        height: page.height,
        backgroundColor: page.backgroundColor || '#00000000',
        backgroundImage: page.backgroundImage || '',
        folderId: page.folderId || null,
        sortOrder: page.sortOrder,
        isHome: page.isHome,
        pageRole: this.normalizePageRole((page as any).pageRole),
        parentPageUid: page.parentPageUid,
        defaultChildPageUid: page.defaultChildPageUid,
        status: 0,
        contentJson: page.contentJson,
        lockStatus: 0,
        lockUserId: '',
        lockUsername: '',
        lockTime: '',
        createTime: new Date().toISOString(),
        updateTime: new Date().toISOString(),
      })),
      pageFolders: release.pageFolders || (fallbackConfig as any)?.pageFolders || [],
      updateTime: new Date().toISOString(),
    };
  }

  private buildRestoredProjectConfig(
    project: Project,
    release: ProjectRelease,
    releasePages: ProjectReleasePage[],
  ) {
    let restored: Record<string, any>;
    if (release.configSnapshot && typeof release.configSnapshot === 'object') {
      const snapshot = this.cloneProjectConfig(release.configSnapshot) || {};
      restored = releasePages.length ? this.buildReleasePageCompatConfig(release, releasePages, snapshot) : snapshot;
    } else {
      restored = this.buildReleasePageCompatConfig(release, releasePages, project.config || {});
    }
    // 恢复内容时保留事务锁内的当前协作权限、分享和来源标记。
    const current = project.config || {};
    for (const field of ['collaborators', 'shares', 'templateSource']) {
      if (Object.prototype.hasOwnProperty.call(current, field)) restored[field] = current[field];
      else delete restored[field];
    }
    return restored;
  }

  private async ensureLegacyPublishedRelease(candidate: Project, userId: string) {
    const hasPublishedMarker = Boolean(
      candidate.publishTime ||
        candidate.currentPublishedReleaseId ||
        candidate.latestReleaseId,
    );
    if (!hasPublishedMarker) {
      return;
    }

    await this.dataSource.transaction(async (manager) => {
      const project = await manager.getRepository(Project).findOne({
        where: { id: candidate.id }, lock: { mode: 'pessimistic_write' },
      });
      if (!project) return;
      await this.assertCanManageProject(project, userId, manager);
      const existing = await manager.getRepository(ProjectRelease).findOne({
        where: { projectId: project.id },
      });
      if (existing) return;
      const pages = (await this.loadSnapshotPages(manager, project)).map((page) => ({
        ...page, contentJson: withoutDraftBiSource(page.contentJson || ''),
      }));
      if (!pages.length && this.projectRequiresPageSnapshot(this.getProjectType(project))) return;
      const releaseId = project.currentPublishedReleaseId || project.latestReleaseId || randomUUID();
      const configSnapshot = withoutDraftBiSourceConfig(this.cloneProjectConfig(project.config) || {});
      configSnapshot.assetDependencies = await this.assets.pinSnapshot(manager, configSnapshot, pages, releaseId, project.userId);
      await manager.save(ProjectRelease, {
        id: releaseId,
        projectId: project.id,
        versionNo: 1,
        versionName: 'v1',
        versionRemark: 'Legacy published snapshot',
        releaseStatus: 'PUBLISHED',
        isCurrentPublished: 1,
        createdBy: project.userId,
        pageFolders: this.getLegacyPageFolders(project),
        configSnapshot,
        projectType: this.getProjectType(project),
      });

      if (pages.length) {
        await manager.save(
          ProjectReleasePage,
          pages.map((page) => ({
            id: randomUUID(),
            releaseId,
            projectId: project.id,
            sourcePageId: page.id,
            pageUid: page.pageUid,
            pageName: page.pageName,
            pageCode: page.pageCode,
            description: page.description,
            width: page.width,
            height: page.height,
            backgroundColor: page.backgroundColor,
            backgroundImage: page.backgroundImage,
            folderId: (page as any).folderId || null,
            sortOrder: page.sortOrder,
            isHome: page.isHome,
            pageRole: this.normalizePageRole((page as any).pageRole),
            parentPageUid: page.parentPageUid ?? null,
            defaultChildPageUid: page.defaultChildPageUid ?? null,
            contentJson: page.contentJson,
          })),
        );
      }

      await manager.update(
        Project,
        { id: project.id },
        {
          currentPublishedReleaseId: releaseId,
          latestReleaseId: releaseId,
          publishTime: project.publishTime || new Date(),
        },
      );
    });
  }
}
