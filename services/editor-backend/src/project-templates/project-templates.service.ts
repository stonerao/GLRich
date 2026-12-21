import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  ConflictException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'crypto';
import { DataSource, EntityManager, In, Repository } from 'typeorm';
import { isUUID } from 'class-validator';
import type { ProjectPage } from '../project-pages/entities/project-page.entity';
import { ProjectRelease } from '../project-releases/entities/project-release.entity';
import { withoutDraftBiSource, withoutDraftBiSourceConfig } from '../project-releases/draft-bi-source';
import { ProjectReleasePage } from '../project-releases/entities/project-release-page.entity';
import { Project } from '../projects/entities/project.entity';
import { readStandaloneScene } from '../public-share/scene-data';
import { ProjectsService } from '../projects/projects.service';
import { normalizeProjectPageIds } from '../projects/page-identity';
import { UsersService } from '../users/users.service';
import { CreateProjectFromTemplateDto } from './dto/create-project-from-template.dto';
import { CreateProjectTemplateDto } from './dto/create-project-template.dto';
import { QueryProjectTemplateDto } from './dto/query-project-template.dto';
import { UpdateProjectTemplateDto } from './dto/update-project-template.dto';
import { ProjectTemplate } from './entities/project-template.entity';
import {
  applyTemplateDataMode,
  collectTemplateComponentIds,
  remapTemplateReferences,
} from './clone';
import { recordLayoutFeedback, type LayoutFeedbackInput } from '../agent/dashboard/layout-library';
import { User } from '../users/entities/user.entity';
import { stableId } from './builtin/materialize';
import { TemplateAssetsService } from './assets.service';
import { TemplateAssetUseService } from '../projects/template-asset-use.service';
import { collectUnreferencedProjectReleases, lockPublicationSource } from '../projects/deletion';
import {
  attachCopiedSceneSource,
  authorizeTemplateReferences,
  clearTemplateOwnership,
  templateHash,
  templateSceneOptions,
  type TemplateSceneCopy,
} from './scene-copy';

type PageFolder = {
  id: string;
  name: string;
  parentId?: string | null;
  order?: number;
};

@Injectable()
export class ProjectTemplatesService {
  constructor(
    @InjectRepository(ProjectTemplate)
    private readonly templateRepository: Repository<ProjectTemplate>,
    @InjectRepository(Project)
    private readonly projectRepository: Repository<Project>,
    @InjectRepository(ProjectRelease)
    private readonly releaseRepository: Repository<ProjectRelease>,
    @InjectRepository(ProjectReleasePage)
    private readonly releasePageRepository: Repository<ProjectReleasePage>,
    private readonly projectsService: ProjectsService,
    private readonly usersService: UsersService,
    private readonly dataSource: DataSource,
    private readonly assets: TemplateAssetsService,
    private readonly assetUse: TemplateAssetUseService,
  ) {}

  async approveLayout(userId: string, input: LayoutFeedbackInput) {
    const project = await this.projectsService.findOneAccessibleByUser(input.projectId, userId);
    if (!(await this.projectsService.canEditProject(project, userId))) throw new ForbiddenException('无权审核该项目');
    if (project.draftRevision !== input.revision) throw new ConflictException('页面版本已变化，请刷新并重新检查效果');
    const pages = (project.config?.pages || []) as Array<{ id?: string; pageUid?: string; contentJson?: string }>;
    const page = normalizeProjectPageIds(project.id, pages).find((item) => item.pageUid === input.pageUid);
    if (!page?.contentJson) throw new BadRequestException('请先保存生成的页面');
    return recordLayoutFeedback(userId, JSON.parse(page.contentJson), input);
  }

  async create(userId: string, dto: CreateProjectTemplateDto) {
    if (!dto.templateName?.trim()) {
      throw new BadRequestException('模板名称不能为空');
    }

    return this.projectsService.withLockedProject(
      dto.projectId,
      async (project, manager) => {
        const template = await this.prepareCreate(manager, project, userId, dto);
        return manager.save(ProjectTemplate, template);
      },
    );
  }

  async prepareCreate(manager: EntityManager, project: Project, userId: string, dto: CreateProjectTemplateDto) {
    await this.ensureCanCreateTemplate(project, userId, manager);

    const releaseId = project.currentPublishedReleaseId;
    if (dto.expectedReleaseId !== undefined && dto.expectedReleaseId !== releaseId) {
      throw new ConflictException('项目已切换发布版本，请刷新项目列表后重新打开发布窗口');
    }
    if (!releaseId) throw new BadRequestException('项目未发布，不能设为模板');

    const release = await manager.getRepository(ProjectRelease).findOne({
      where: { id: releaseId, projectId: project.id },
    });
    if (!release) throw new NotFoundException('发布版本不存在');

    const creator = await manager.getRepository(User).findOneBy({ id: userId });
    return this.templateRepository.create({
      projectId: project.id,
      releaseId: release.id,
      templateName: dto.templateName.trim(),
      templateDesc: dto.templateDesc?.trim() || null,
      coverImage: dto.coverImage || (project.config as any)?.coverImage || null,
      projectType: release.projectType || project.projectType || '2d',
      category: dto.category?.trim() || null,
      tags: Array.isArray(dto.tags) ? dto.tags.filter(Boolean) : [],
      status: 'ENABLED',
      visibility: dto.visibility ?? 'LOGIN_VISIBLE',
      createdBy: userId,
      creatorName: creator?.nickname || creator?.username || null,
      useCount: 0,
      viewCount: 0,
    });
  }

  async list(userId: string, query: QueryProjectTemplateDto, managedProjectIds?: string[]) {
    const user = await this.usersService.findById(userId);
    const canManageBuiltins = Number(user?.isSuperAdmin) === 1;
    const includeDisabled =
      canManageBuiltins &&
      query.source === 'BUILTIN' &&
      String(query.includeDisabled) === 'true';
    const qb = this.templateRepository.createQueryBuilder('t');
    qb.where(
      '(t.visibility = :publicVisibility OR (t.visibility = :privateVisibility AND t.createdBy = :userId))',
      { publicVisibility: 'LOGIN_VISIBLE', privateVisibility: 'PRIVATE', userId },
    );
    if (managedProjectIds) {
      qb.innerJoin(Project, 'p', "p.id = t.projectId AND p.userId = :userId AND p.config->>'$.templateSource' IS NULL");
      qb.andWhere('t.source = :userTemplateSource', { userTemplateSource: 'USER' });
      qb.andWhere({ projectId: In(managedProjectIds) });
    } else if (!includeDisabled)
      qb.andWhere('t.status = :status', { status: 'ENABLED' });

    if (query.keyword) {
      qb.andWhere(
        '(t.templateName LIKE :keyword OR t.templateDesc LIKE :keyword)',
        {
          keyword: `%${query.keyword}%`,
        },
      );
    }

    if (query.projectType) {
      qb.andWhere('t.projectType = :projectType', {
        projectType: query.projectType,
      });
    }

    if (query.category) {
      qb.andWhere('t.category = :category', { category: query.category });
    }

    if (query.source)
      qb.andWhere('t.source = :source', { source: query.source });
    if (query.scenario)
      qb.andWhere('t.scenario = :scenario', { scenario: query.scenario });
    if (query.visualStyle)
      qb.andWhere('t.visualStyle = :visualStyle', {
        visualStyle: query.visualStyle,
      });

    const current = Number(query.pageNum || 1);
    const size = Number(query.pageSize || 20);
    qb.orderBy('t.updatedAt', 'DESC')
      .skip((current - 1) * size)
      .take(size);

    const [records, total] = await qb.getManyAndCount();
    const recordsWithPermission = await this.attachManagePermission(
      records,
      userId,
    );
    return {
      records: recordsWithPermission,
      canManageBuiltins,
      total,
      size,
      current,
      pages: Math.ceil(total / size),
    };
  }

  async detail(userId: string, id: string) {
    const template = await this.getTemplateOrThrow(id, userId);
    const release = await this.releaseRepository.findOne({
      where: { id: template.releaseId, projectId: template.projectId },
    });
    if (!release) throw new NotFoundException('模板绑定的发布版本不存在');
    const pages = await this.releasePageRepository.find({
      where: { releaseId: template.releaseId },
      order: { sortOrder: 'ASC', createdAt: 'ASC' },
    });

    const counted = await this.templateRepository.increment(
      { id: template.id },
      'viewCount',
      1,
    );
    if (!counted.affected) throw new NotFoundException('模板不存在');
    template.viewCount += 1;

    const [templateWithPermission] = await this.attachManagePermission(
      [template],
      userId,
    );

    return {
      ...templateWithPermission,
      sceneData: readStandaloneScene(release.projectType, release.configSnapshot) || null,
      dataFields: release.configSnapshot?.templateFields || [],
      versionNo: release.versionNo,
      versionName: release.versionName,
      pageCount: pages.length,
      homePageUid:
        pages.find((page) => Number(page.isHome) === 1)?.pageUid ||
        pages[0]?.pageUid ||
        '',
      pageFolders: release.pageFolders || [],
      pages: pages.map((page) => ({
        id: page.id,
        sourcePageId: page.sourcePageId,
        pageUid: page.pageUid,
        pageName: page.pageName,
        description: page.description,
        folderId: page.folderId || null,
        sortOrder: page.sortOrder,
        isHome: page.isHome,
        contentJson: withoutDraftBiSource(page.contentJson || ''),
      })),
    };
  }

  async availableTemplate(userId: string, id: string) {
    const template = await this.getTemplateOrThrow(id, userId);
    if (template.status !== 'ENABLED') throw new NotFoundException('模板不存在');
    return template;
  }
  async update(userId: string, dto: UpdateProjectTemplateDto) {
    return this.dataSource.transaction(async (manager) => {
      const template = await this.lockTemplate(manager, userId, { id: dto.id });
      const project = await manager
        .withRepository(this.projectRepository)
        .findOne({
          where: { id: template.projectId },
        });
      await this.ensureCanManageTemplate(template, project, userId, manager);
      await manager.update(ProjectTemplate, template.id, this.prepareUpdate(template, dto));
      return manager
        .getRepository(ProjectTemplate)
        .findOneByOrFail({ id: template.id });
    });
  }

  async lockTemplate(manager: EntityManager, userId: string, where: { id: string; projectId?: string; source?: 'USER' }) {
    const template = await manager.getRepository(ProjectTemplate).findOne({ where, lock: { mode: 'pessimistic_write' } });
    if (!template || !this.canReadTemplate(template, userId)) throw new NotFoundException('模板不存在');
    return template;
  }

  prepareUpdate(template: ProjectTemplate, dto: Omit<UpdateProjectTemplateDto, 'id'>) {
    return {
      templateName: dto.templateName === undefined ? template.templateName : dto.templateName.trim(),
      templateDesc: dto.templateDesc === undefined ? template.templateDesc : dto.templateDesc?.trim() || null,
      coverImage: dto.coverImage === undefined ? template.coverImage : dto.coverImage || null,
      category: dto.category === undefined ? template.category : dto.category?.trim() || null,
      tags: dto.tags === undefined ? template.tags : Array.isArray(dto.tags) ? dto.tags.filter(Boolean) : [],
      status: dto.status === undefined ? template.status : dto.status,
    };
  }
  async remove(userId: string, id: string) {
    const initial = await this.getTemplateOrThrow(id, userId);
    await this.dataSource.transaction('READ COMMITTED', async (manager) => {
      const project = await lockPublicationSource(manager, initial.projectId);
      const template = await manager
        .getRepository(ProjectTemplate)
        .findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
      if (!template || !this.canReadTemplate(template, userId))
        throw new NotFoundException('模板不存在');
      await this.ensureCanManageTemplate(template, project, userId, manager);
      if (template.source === 'BUILTIN') {
        await manager.update(ProjectTemplate, id, { status: 'DISABLED' });
      } else {
        await manager.delete(ProjectTemplate, { id });
        if (!project)
          await collectUnreferencedProjectReleases(manager, initial.projectId);
      }
    });
    return { success: true };
  }
  async createProject(userId: string, dto: CreateProjectFromTemplateDto, transactionManager?: EntityManager) {
    if (!dto.projectName?.trim()) {
      throw new BadRequestException('项目名称不能为空');
    }
    if (!isUUID(dto.clientRequestId)) throw new BadRequestException('创建模板项目需要有效的 clientRequestId');
    const sceneStrategy = dto.sceneStrategy || 'copy';
    if (!['copy', 'reference'].includes(sceneStrategy)) throw new BadRequestException('三维创建策略无效');
    const requestHash = templateHash({
      templateId: dto.templateId,
      ...(dto.expectedReleaseId !== undefined ? { expectedReleaseId: dto.expectedReleaseId } : {}),
      projectName: dto.projectName.trim(),
      description: dto.description?.trim() || '',
      sceneStrategy,
      dataMode: dto.dataMode || 'sample',
    });
    const projectId = stableId(`template-copy:${userId}:${dto.clientRequestId}`);
    const releaseId = stableId(`template-copy-release:${projectId}`);
    const create = async (manager: EntityManager) => {
      // 同一用户的重试在数据库锁内串行化，回执存于不可变发布快照，不依赖可编辑草稿。
      const user = await manager.getRepository(User).findOne({
        where: { id: userId }, lock: { mode: 'pessimistic_write' },
      });
      if (!user) throw new NotFoundException('用户不存在');
      const previous = await manager.getRepository(ProjectRelease).findOne({ where: { id: releaseId, projectId } });
      if (previous) {
        const receipt = previous.configSnapshot?.templateCreation;
        if (previous.createdBy !== userId || receipt?.requestHash !== requestHash)
          throw new ConflictException('同一创建请求不能更改模板或参数');
        const ids = [projectId, ...(receipt.sceneProjects || []).map((item: any) => item.projectId)];
        for (const id of ids) {
          const saved = await manager.getRepository(Project).findOne({ where: { id, userId } });
          if (!saved) throw new ConflictException('已创建的模板项目被删除，请使用新的创建请求');
        }
        return { projectId, projectType: previous.projectType, sceneStrategy, sceneProjects: receipt.sceneProjects || [] };
      }
      const template = await manager.getRepository(ProjectTemplate).findOne({
        where: { id: dto.templateId }, lock: { mode: 'pessimistic_write' },
      });
      if (!template || !this.canReadTemplate(template, userId)) throw new NotFoundException('模板不存在');
      if (dto.expectedReleaseId !== undefined && dto.expectedReleaseId !== template.releaseId) {
        throw new ConflictException({
          code: 'TEMPLATE_RELEASE_CONFLICT', message: '模板已切换发布版本，请重新选择模板',
        });
      }
      return this.createProjectSnapshot(manager, userId, dto, template, projectId, releaseId, requestHash);
    };
    return transactionManager ? create(transactionManager) : this.dataSource.transaction(create);
  }

  private async createProjectSnapshot(
    manager: EntityManager,
    userId: string,
    dto: CreateProjectFromTemplateDto,
    template: ProjectTemplate,
    newProjectId: string,
    newReleaseId: string,
    requestHash: string,
  ) {
    if (template.status !== 'ENABLED') {
      throw new BadRequestException('模板已下线，不能继续使用');
    }
    const release = await manager.getRepository(ProjectRelease).findOne({
      where: { id: template.releaseId, projectId: template.projectId },
    });
    if (!release) {
      throw new NotFoundException('模板绑定的发布版本不存在');
    }

    const releasePages = await manager.getRepository(ProjectReleasePage).find({
      where: { releaseId: template.releaseId },
      order: { sortOrder: 'ASC', createdAt: 'ASC' },
    });
    if (!releasePages.length && !readStandaloneScene(release.projectType, release.configSnapshot)) {
      throw new NotFoundException('模板发布版本没有可复制的页面或三维场景');
    }

    const folderIdMap = new Map<string, string>();
    const sourceFolders = Array.isArray(release.pageFolders)
      ? release.pageFolders
      : [];
    sourceFolders.forEach((folder) => {
      const newId = randomUUID();
      folderIdMap.set(folder.id, newId);
    });
    const pageFolders: PageFolder[] = sourceFolders.map((folder) => {
      return {
        id: folderIdMap.get(folder.id) || randomUUID(),
        name: folder.name,
        parentId: folder.parentId
          ? folderIdMap.get(folder.parentId) || null
          : null,
        order: folder.order ?? 0,
      };
    });

    const referenceIds = new Map(folderIdMap);
    referenceIds.set(template.projectId, newProjectId);
    const pageIds = releasePages.map((page) => {
      const id = randomUUID();
      const pageUid = randomUUID();
      referenceIds.set(page.sourcePageId, id);
      referenceIds.set(page.pageUid, pageUid);
      return { id, pageUid };
    });
    const nowIso = new Date().toISOString();
    if (!release.configSnapshot) throw new BadRequestException('模板缺少固定发布配置，不能使用来源工程的最新草稿');
    const frozenAssets = release.configSnapshot.assetDependencies || [];
    // 仅在本次事务内复用固定地址解析与字节校验，不跨用户或请求保留授权。
    const versionedUrls = new Map<string, Promise<string>>();
    const verifiedAssets = new Set<string>();
    const fixedConfig = await this.assets.versionSnapshot(release.configSnapshot ? withoutDraftBiSourceConfig(release.configSnapshot) : null, manager, userId, frozenAssets, versionedUrls);
    const pageContents = await this.assets.versionSnapshot(releasePages.map((page) => ({ contentJson: withoutDraftBiSource(page.contentJson || '') })), manager, userId, frozenAssets, versionedUrls);
    const contents = pageContents.map((page: { contentJson: string }) => JSON.parse(page.contentJson || '{}'));
    for (const content of contents)
      collectTemplateComponentIds(content, referenceIds);
    collectTemplateComponentIds(
      fixedConfig,
      referenceIds,
    );
    const clonedContents = remapTemplateReferences(contents, referenceIds);
    if (template.source === 'BUILTIN')
      clonedContents.forEach((content: any) => applyTemplateDataMode(content, dto.dataMode || 'sample'));
    const sourceConfig = remapTemplateReferences(fixedConfig, referenceIds) as Record<string, any>;
    clearTemplateOwnership(sourceConfig);
    delete sourceConfig.pages;
    Object.assign(sourceConfig, await this.assets.versionSnapshot({ coverImage: template.coverImage || sourceConfig.coverImage || '' }, manager, userId, frozenAssets, versionedUrls));
    const sceneStrategy = dto.sceneStrategy || 'copy';
    const options = templateSceneOptions([clonedContents, sourceConfig]);
    const sceneCopies = new Map<string, TemplateSceneCopy>();
    if (sceneStrategy === 'reference') {
      await authorizeTemplateReferences(manager, options, this.projectsService, userId);
    } else {
      for (const option of options) {
        const hash = templateHash(option.projectData);
        const key = `${option.projectSource.projectId}:${hash}`;
        let copy = sceneCopies.get(key);
        if (!copy) {
          const projectId = stableId(`template-scene:${newProjectId}:${key}`);
          copy = {
            projectId, releaseId: stableId(`template-scene-release:${projectId}`),
            name: `${dto.projectName.trim()}-${option.projectSource.projectName || '三维场景'}`.slice(0, 255),
            scene: option.projectData, hash, options: [],
          };
          sceneCopies.set(key, copy);
        }
        copy.options.push(option);
      }
    }
    // 资源检查和 pin 先于任何工程写入，且只允许固定模板发布图中的同版本依赖。
    const dependencies = await this.assets.pinFixed(manager, sourceConfig, clonedContents.map((content: any) => ({ contentJson: JSON.stringify(content) })) as ProjectPage[], frozenAssets, newReleaseId, userId, verifiedAssets);
    const draftUpdatedAt = new Date();
    const sceneProjects: Array<{ projectId: string; releaseId: string; sceneHash: string; revision: string }> = [];
    for (const copy of sceneCopies.values()) {
      const sceneConfig = { w3dProjectData: copy.scene, pages: [] };
      const assets = await this.assets.pinFixed(manager, sceneConfig, [], frozenAssets, copy.releaseId, userId, verifiedAssets);
      const saved = await manager.save(Project, {
        id: copy.projectId, userId, projectType: '3d', name: copy.name,
        description: dto.description?.trim() || '', config: { ...sceneConfig, assetDependencies: assets },
        draftRevision: 1, draftUpdatedAt, latestReleaseId: copy.releaseId,
        currentPublishedReleaseId: null, publishTime: null,
      });
      await manager.save(ProjectRelease, {
        id: copy.releaseId, projectId: saved.id, createdBy: userId,
        projectType: '3d', versionNo: 1, versionName: 'v1',
        versionRemark: '模板固定三维快照', releaseStatus: 'PUBLISHED', isCurrentPublished: 0,
        configSnapshot: { ...sceneConfig, assetDependencies: assets }, pageFolders: [],
      });
      attachCopiedSceneSource(copy, saved);
      sceneProjects.push({ projectId: saved.id, releaseId: copy.releaseId, sceneHash: copy.hash, revision: copy.options[0].projectSource.revision });
    }
    const compatPages = releasePages.map((page, index) => {
      const { id: pageId, pageUid } = pageIds[index];
      const content = clonedContents[index];
      return {
        id: pageId,
        pageUid,
        pageName: page.pageName,
        pageCode: page.pageCode || '',
        description: page.description || '',
        width: page.width,
        height: page.height,
        backgroundColor: page.backgroundColor || '#00000000',
        backgroundImage: page.backgroundImage || '',
        folderId: page.folderId ? folderIdMap.get(page.folderId) || null : null,
        sortOrder: page.sortOrder,
        isHome: page.isHome,
        pageRole: page.pageRole || 'display',
        status: 0,
        contentJson: JSON.stringify(content),
        lockStatus: 0,
        lockUserId: '',
        lockUsername: '',
        lockTime: '',
        createTime: nowIso,
        updateTime: nowIso,
      };
    });

    const templateCreation = { requestHash, templateId: template.id, templateReleaseId: release.id, sceneStrategy, sceneProjects };
    const createdProject = await manager.save(Project, {
      id: newProjectId,
      name: dto.projectName.trim(),
      description: dto.description?.trim() || template.templateDesc || '',
      projectType: release.projectType || template.projectType || '2d',
      userId,
      config: {
        ...sourceConfig,
        assetDependencies: dependencies,
        templateCreation,
        templateDataMode: dto.dataMode || 'sample',
        projectCode: '',
        coverImage: sourceConfig.coverImage || '',
        theme: sourceConfig.theme || '',
        defaultWidth:
          sourceConfig.defaultWidth || releasePages[0]?.width || 1920,
        defaultHeight:
          sourceConfig.defaultHeight || releasePages[0]?.height || 1080,
        isPublic: 0,
        status: 0,
        createTime: nowIso,
        updateTime: nowIso,
        pageFolders,
        pages: compatPages,
      },
      draftUpdatedAt,
      draftRevision: 1,
      publishTime: null,
      currentPublishedReleaseId: null,
      latestReleaseId: newReleaseId,
    });

    await manager.save(ProjectRelease, {
      id: newReleaseId, projectId: createdProject.id, createdBy: userId,
      projectType: createdProject.projectType, versionNo: 1, versionName: 'v1',
      versionRemark: '模板创建固定快照', releaseStatus: 'PUBLISHED', isCurrentPublished: 0,
      configSnapshot: {
        ...createdProject.config,
        ...(sceneStrategy === 'copy' ? { templateAssetUseGrant: this.assetUse.issue({
          schemaVersion: 1, rootProjectId: createdProject.id, rootReleaseId: newReleaseId,
          createdBy: userId, projectIds: [createdProject.id, ...sceneProjects.map((item) => item.projectId)],
          templateReleaseId: release.id, dependencies,
        }) } : {}),
      }, pageFolders,
    });
    if (compatPages.length) await manager.save(ProjectReleasePage, compatPages.map((page) => ({
      ...page, id: randomUUID(), sourcePageId: page.id,
      releaseId: newReleaseId, projectId: createdProject.id,
    })));

    template.useCount += 1;
    await manager.save(ProjectTemplate, template);

    return {
      projectId: createdProject.id,
      projectType: createdProject.projectType || '2d',
      sceneStrategy,
      sceneProjects,
    };
  }

  private canReadTemplate(template: ProjectTemplate, userId: string) {
    return (
      template.visibility === 'LOGIN_VISIBLE' ||
      (template.visibility === 'PRIVATE' && template.createdBy === userId)
    );
  }

  private async getTemplateOrThrow(id: string, userId: string) {
    const template = await this.templateRepository.findOne({ where: { id } });
    if (!template || !this.canReadTemplate(template, userId)) {
      throw new NotFoundException('模板不存在');
    }
    return template;
  }

  private async ensureCanCreateTemplate(project: Project, userId: string, manager: EntityManager) {
    if (!(await this.projectsService.canEditProject(project, userId, manager, true))) {
      throw new ForbiddenException('当前无权将该项目设为模板');
    }
  }

  private async ensureCanManageTemplate(
    template: ProjectTemplate,
    project: Project | null,
    userId: string,
    manager?: EntityManager,
  ) {
    if (template.source === 'BUILTIN') {
      const user = manager
        ? await manager.getRepository(User).findOneBy({ id: userId })
        : await this.usersService.findById(userId);
      if (Number(user?.isSuperAdmin) === 1) return;
      throw new ForbiddenException('默认模板由平台管理员维护');
    }
    if (this.canManageTemplate(template, project, userId)) {
      return;
    }
    throw new ForbiddenException('当前无权管理该模板');
  }
  private async attachManagePermission(
    templates: ProjectTemplate[],
    userId: string,
  ) {
    if (!templates.length) {
      return [];
    }

    const projects = await this.projectRepository.find({
      where: {
        id: In(templates.map((item) => item.projectId)),
      },
    });
    const projectMap = new Map(
      projects.map((project) => [project.id, project]),
    );

    const user = await this.usersService.findById(userId);
    return templates.map((template) => {
      const project = projectMap.get(template.projectId);
      return {
        ...template,
        pageCount: Number(project?.config?.templatePageCount || 0) || undefined,
        canManage:
          template.source === 'BUILTIN'
            ? Number(user?.isSuperAdmin) === 1
            : this.canManageTemplate(template, project, userId),
      };
    });
  }

  private canManageTemplate(
    template: ProjectTemplate,
    project: Project | null | undefined,
    userId: string,
  ) {
    const isCreator = template.createdBy === userId;
    const isOwner = project?.userId === userId;
    if (isCreator || isOwner) {
      return true;
    }

    return false;
  }
}
