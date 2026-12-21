import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'crypto';
import { DataSource, EntityManager, Repository } from 'typeorm';
import { ProjectReleasePage } from '../project-releases/entities/project-release-page.entity';
import { ProjectRelease } from '../project-releases/entities/project-release.entity';
import { withoutDraftBiSource, withoutDraftBiSourceConfig } from '../project-releases/draft-bi-source';
import { Project } from '../projects/entities/project.entity';
import { createProjectOnce } from '../projects/project-creation-requests';
import { rewritePageNavigationReferences, rewriteSharedComponentNavigation } from '../projects/navigation-references';
import { ProjectsService } from '../projects/projects.service';
import { readStandaloneScene } from '../public-share/scene-data';
import { UsersService } from '../users/users.service';
import { CopyCommunityProjectDto } from './dto/copy-community-project.dto';
import { QueryCommunityProjectDto } from './dto/query-community-project.dto';
import { SubmitCommunityProjectDto } from './dto/submit-community-project.dto';
import { ProjectCommunityItem } from './entities/project-community-item.entity';
import { readLegacyCommunitySnapshot } from './legacy-snapshot';
import type { CommunityPageFolder, CommunityPageSnapshot } from './legacy-snapshot';
import { User } from '../users/entities/user.entity';

type CommunitySubmission = Pick<ProjectCommunityItem,
  'projectId' | 'releaseId' | 'title' | 'description' | 'coverImage' | 'projectType' | 'category' | 'tags'
  | 'status' | 'visibility' | 'createdBy' | 'creatorName'
>;

@Injectable()
export class ProjectCommunityService {
  constructor(
    @InjectRepository(ProjectCommunityItem)
    private readonly communityRepository: Repository<ProjectCommunityItem>,
    @InjectRepository(Project)
    private readonly projectRepository: Repository<Project>,
    @InjectRepository(ProjectRelease)
    private readonly releaseRepository: Repository<ProjectRelease>,
    @InjectRepository(ProjectReleasePage)
    private readonly releasePageRepository: Repository<ProjectReleasePage>,
    private readonly projectsService: ProjectsService,
    private readonly usersService: UsersService,
    private readonly dataSource: DataSource,
  ) {}

  async submit(userId: string, dto: SubmitCommunityProjectDto) {
    if (!dto.projectId) {
      throw new BadRequestException('缺少项目 ID');
    }

    return this.projectsService.withLockedProject(dto.projectId, async (project, manager) => {
      const prepared = await this.prepareSubmission(manager, project, userId, dto);
      return this.saveSubmission(manager, prepared);
    });
  }

  async prepareSubmission(manager: EntityManager, project: Project, userId: string, dto: SubmitCommunityProjectDto) {
    if (!(await this.projectsService.canEditProject(project, userId, manager, true))) {
      throw new ForbiddenException('当前无权提交该项目到社区中心');
    }
    const releaseId = project.currentPublishedReleaseId;
    if (dto.expectedReleaseId !== undefined && dto.expectedReleaseId !== releaseId) {
      throw new ConflictException('项目已切换发布版本，请刷新项目列表后重新打开发布窗口');
    }
    if (!releaseId) throw new BadRequestException('项目尚未发布，不能提交到社区中心');
    const release = await manager.getRepository(ProjectRelease).findOne({
      where: { id: releaseId, projectId: project.id },
    });
    if (!release) throw new NotFoundException('项目当前发布版本不存在');
    const title = (dto.title || project.name || '').trim();
    if (!title) throw new BadRequestException('社区作品名称不能为空');

    const creator = await manager.getRepository(User).findOneBy({ id: userId });
    const existing = await manager.getRepository(ProjectCommunityItem).findOne({
      where: { projectId: project.id, releaseId: release.id, createdBy: userId },
      lock: { mode: 'pessimistic_write' },
    });
    const payload: CommunitySubmission = {
      projectId: project.id,
      releaseId: release.id,
      title,
      description: dto.description?.trim() || project.description || null,
      coverImage: dto.coverImage || project.config?.coverImage || null,
      projectType: release.projectType || project.projectType || '2d',
      category: dto.category?.trim() || null,
      tags: Array.isArray(dto.tags) ? dto.tags.filter(Boolean) : [],
      status: 'ENABLED',
      visibility: 'PUBLIC',
      createdBy: userId,
      creatorName: creator?.nickname || creator?.username || null,
    };
    return { existing, payload };
  }

  saveSubmission(manager: EntityManager, { existing, payload }: { existing: ProjectCommunityItem | null; payload: CommunitySubmission }) {
    const item = existing ? Object.assign(existing, payload) : this.communityRepository.create({
      ...payload, copyCount: 0, viewCount: 0,
    });
    return manager.save(ProjectCommunityItem, item);
  }
  async list(userId: string, query: QueryCommunityProjectDto) {
    const results = await this.listPublicItems(query);
    const records = await Promise.all(
      results.records.map(async (item) => ({
        ...item,
        canManage: await this.canManageCommunityItem(item, userId),
      })),
    );
    return { ...results, records };
  }

  async listPublicItems(query: QueryCommunityProjectDto) {
    const qb = this.communityRepository.createQueryBuilder('c');
    qb.where('c.status = :status', { status: 'ENABLED' })
      .andWhere('c.visibility = :visibility', { visibility: 'PUBLIC' });

    if (query.keyword) {
      qb.andWhere(
        '(c.title LIKE :keyword OR c.description LIKE :keyword OR c.creatorName LIKE :keyword)',
        { keyword: `%${query.keyword}%` },
      );
    }

    if (query.projectType) {
      qb.andWhere('c.projectType = :projectType', { projectType: query.projectType });
    }

    if (query.category) {
      qb.andWhere('c.category = :category', { category: query.category });
    }

    if (query.tag) {
      qb.andWhere('JSON_CONTAINS(c.tags, :tag)', {
        tag: JSON.stringify(query.tag),
      });
    }

    const current = Math.max(Number(query.pageNum || 1), 1);
    const size = Math.max(Number(query.pageSize || 12), 1);
    qb.orderBy('c.updatedAt', 'DESC')
      .addOrderBy('c.id', 'ASC')
      .skip((current - 1) * size)
      .take(size);

    const [records, total] = await qb.getManyAndCount();
    return {
      records,
      total,
      size,
      current,
      pages: Math.ceil(total / size),
    };
  }

  async detail(userId: string, id: string) {
    const { item, release } = await this.getPublishedRelease(id);

    const releasePages = await this.releasePageRepository.find({
      where: { releaseId: item.releaseId },
      order: { sortOrder: 'ASC', createdAt: 'ASC' },
    });
    const snapshot = release.configSnapshot;
    const legacy =
      !releasePages.length &&
      (item.projectType || release.projectType || '2d') === '2d' &&
      Array.isArray(snapshot?.pages) &&
      snapshot.pages.length
        ? readLegacyCommunitySnapshot(item.projectId, withoutDraftBiSourceConfig(snapshot), release.pageFolders)
        : null;
    const pages = legacy
      ? legacy.pages.map((page) => ({ ...page, id: page.pageUid }))
      : releasePages;

    const counted = await this.communityRepository.increment(
      { id: item.id, status: 'ENABLED' },
      'viewCount',
      1,
    );
    if (!counted.affected)
      throw new NotFoundException('社区作品不存在或已下架');
    item.viewCount += 1;

    const projectData = this.extractPreviewProjectData(item, release);
    return {
      ...item,
      versionNo: release.versionNo,
      versionName: release.versionName,
      versionRemark: release.versionRemark,
      pageCount: pages.length,
      homePageUid:
        pages.find((page) => Number(page.isHome) === 1)?.pageUid ||
        pages[0]?.pageUid ||
        '',
      pageFolders: legacy?.folders || release.pageFolders || [],
      pages: pages.map((page) => ({
        id: page.id,
        sourcePageId: page.sourcePageId,
        pageUid: page.pageUid,
        pageName: page.pageName,
        pageCode: page.pageCode,
        description: page.description,
        folderId: page.folderId || null,
        sortOrder: page.sortOrder,
        isHome: page.isHome,
        pageRole: page.pageRole,
        contentJson: withoutDraftBiSource(page.contentJson || ''),
      })),
      projectData,
      canManage: await this.canManageCommunityItem(item, userId),
    };
  }
  async copyToProject(userId: string, dto: CopyCommunityProjectDto, requestId?: string) {
    if (!dto.projectName?.trim()) {
      throw new BadRequestException('项目名称不能为空');
    }
    const project = await createProjectOnce(this.dataSource, userId, requestId, 'community-copy', () => dto,
      (manager) => this.copyPublishedProject(userId, dto, manager));
    return { projectId: project.id, projectType: project.projectType || '2d' };
  }

  async getPublishedRelease(id: string, manager?: EntityManager, expectedReleaseId?: string) {
    const item = await this.getEnabledItemOrThrow(id, manager, expectedReleaseId !== undefined);
    if (expectedReleaseId !== undefined && item.releaseId !== expectedReleaseId) {
      throw new ConflictException({
        code: 'COMMUNITY_RELEASE_CHANGED',
        message: '社区作品的发布版本已变化，请重新读取作品',
        details: { expectedReleaseId, currentReleaseId: item.releaseId },
      });
    }
    const release = await (manager?.getRepository(ProjectRelease) ?? this.releaseRepository).findOne({
      where: { id: item.releaseId, projectId: item.projectId },
    });
    if (!release) throw new NotFoundException('社区作品绑定的发布版本不存在');
    return { item, release };
  }

  async copyPublishedProject(userId: string, dto: CopyCommunityProjectDto, manager?: EntityManager, expectedReleaseId?: string) {
    const { item, release } = await this.getPublishedRelease(dto.communityId, manager, expectedReleaseId);
    const releasePages = await (manager?.getRepository(ProjectReleasePage) ?? this.releasePageRepository).find({
      where: { releaseId: release.id },
      order: { sortOrder: 'ASC', createdAt: 'ASC' },
    });

    return releasePages.length
      ? this.copyPageSnapshot(userId, item, release, releasePages, dto, manager)
      : this.copyConfigSnapshot(userId, item, release, dto, manager);
  }

  async remove(userId: string, id: string) {
    const item = await this.communityRepository.findOne({ where: { id } });
    if (!item) {
      throw new NotFoundException('社区作品不存在');
    }

    const canManage = await this.canManageCommunityItem(item, userId);
    if (!canManage) {
      throw new ForbiddenException('当前无权下架该社区作品');
    }

    await this.communityRepository.update(item.id, { status: 'DISABLED' });
    return { success: true };
  }
  private async copyPageSnapshot(
    userId: string,
    item: ProjectCommunityItem,
    release: ProjectRelease,
    releasePages: CommunityPageSnapshot[],
    dto: CopyCommunityProjectDto,
    transaction?: EntityManager,
  ) {
    const projectType = release.projectType || item.projectType || '2d';
    if (!release.configSnapshot || typeof release.configSnapshot !== 'object' || Array.isArray(release.configSnapshot)) {
      throw new NotFoundException('社区作品缺少发布配置快照，无法安全复制');
    }
    const targetProjectId = randomUUID();
    const projectReference = item.projectId
      ? { sourceId: item.projectId, targetId: targetProjectId }
      : undefined;
    const folderIdMap = new Map<string, string>();
    const sourceFolders = Array.isArray(release.pageFolders)
      ? release.pageFolders
      : [];
    sourceFolders.forEach((folder) => {
      if (folderIdMap.has(folder.id)) throw new ConflictException('页面文件夹标识重复，无法安全复制');
      folderIdMap.set(folder.id, randomUUID());
    });

    const pageFolders: CommunityPageFolder[] = sourceFolders.map((folder) => ({
      id: folderIdMap.get(folder.id) || randomUUID(),
      name: folder.name,
      parentId: folder.parentId
        ? folderIdMap.get(folder.parentId) || null
        : null,
      order: folder.order ?? 0,
    }));

    const pageIds = releasePages.map(() => randomUUID());
    const pageReferences = releasePages.map((page, index) => ({
      sourceId: page.sourcePageId,
      sourceUid: page.pageUid,
      sourceName: page.pageName,
      sourceIsControl: page.pageRole === 'control',
      targetId: pageIds[index],
      targetUid: page.pageUid,
    }));
    const nowIso = new Date().toISOString();
    const compatPages = releasePages.map((page, index) => {
      const legacy = { ...page.legacyMetadata };
      delete legacy.publishedContentJson;
      delete legacy.sourcePageId;
      if (Object.prototype.hasOwnProperty.call(legacy, 'projectId')) legacy.projectId = targetProjectId;
      return {
        ...legacy,
        id: pageIds[index],
        pageUid: page.pageUid,
        pageName: page.pageName,
        pageCode: page.pageCode || '',
        description: page.description || '',
        width: page.width,
        height: page.height,
        backgroundColor: page.backgroundColor || '#00000000',
        backgroundImage: page.backgroundImage || '',
        folderId: page.folderId ? folderIdMap.get(page.folderId) || null : null,
        sortOrder: page.sortOrder ?? index + 1,
        isHome: page.isHome,
        pageRole: page.pageRole,
        status: 0,
        contentJson: rewritePageNavigationReferences(
          withoutDraftBiSource(page.contentJson || ''),
          pageReferences,
          folderIdMap,
          projectReference,
        ),
        lockStatus: 0,
        lockUserId: '',
        lockUsername: '',
        lockTime: '',
        lockSessionId: '',
        createTime: nowIso,
        updateTime: nowIso,
      };
    });

    const baseConfig = this.sanitizeCopiedConfig(release.configSnapshot);
    const draftUpdatedAt = new Date();

    const save = async (manager: EntityManager) => {
      const createdProject = await manager.save(Project, {
        id: targetProjectId,
        name: dto.projectName.trim(),
        description:
          dto.description?.trim() ||
          item.description ||
          '',
        projectType,
        userId,
        config: {
          ...baseConfig,
          ...(baseConfig.sharedComponents ? { sharedComponents: rewriteSharedComponentNavigation(baseConfig.sharedComponents, pageReferences, folderIdMap, projectReference) } : {}),
          projectCode: '',
          coverImage: item.coverImage || (baseConfig as any).coverImage || '',
          isPublic: 0,
          status: 0,
          createTime: nowIso,
          updateTime: nowIso,
          pageFolders,
          pages: compatPages,
          collaborators: [],
          shares: [],
        },
        draftUpdatedAt,
        publishTime: null,
        currentPublishedReleaseId: null,
        latestReleaseId: null,
      });

      await manager.increment(
        ProjectCommunityItem,
        { id: item.id },
        'copyCount',
        1,
      );

      return createdProject;
    };
    return transaction ? save(transaction) : this.dataSource.transaction(save);
  }
  private async copyConfigSnapshot(
    userId: string,
    item: ProjectCommunityItem,
    release: ProjectRelease,
    dto: CopyCommunityProjectDto,
    transaction?: EntityManager,
  ) {
    const projectType = release.projectType || item.projectType || '3d';
    if (projectType === '2d') {
      if (!release.configSnapshot || typeof release.configSnapshot !== 'object' || Array.isArray(release.configSnapshot)) {
        throw new NotFoundException('社区作品缺少发布配置快照，无法安全复制');
      }
      const snapshot = this.sanitizeCopiedConfig(release.configSnapshot);
      const legacy = readLegacyCommunitySnapshot(item.projectId, snapshot, release.pageFolders);
      return this.copyPageSnapshot(
        userId,
        item,
        { ...release, configSnapshot: snapshot, pageFolders: legacy.folders },
        legacy.pages,
        dto,
        transaction,
      );
    }
    if (!readStandaloneScene(projectType, release.configSnapshot)) {
      throw new NotFoundException('社区作品发布快照为空，无法复制');
    }
    const snapshot = this.sanitizeCopiedConfig(release.configSnapshot);

    const nowIso = new Date().toISOString();
    const save = async (manager: EntityManager) => {
      const createdProject = await manager.save(Project, {
        id: randomUUID(),
        name: dto.projectName.trim(),
        description:
          dto.description?.trim() ||
          item.description ||
          '',
        projectType,
        userId,
        config: {
          ...snapshot,
          projectCode: '',
          coverImage: item.coverImage || (snapshot as any).coverImage || '',
          isPublic: 0,
          status: 0,
          createTime: nowIso,
          updateTime: nowIso,
          collaborators: [],
          shares: [],
        },
        draftUpdatedAt: new Date(),
        publishTime: null,
        currentPublishedReleaseId: null,
        latestReleaseId: null,
      });

      await manager.increment(
        ProjectCommunityItem,
        { id: item.id },
        'copyCount',
        1,
      );

      return createdProject;
    };
    return transaction ? save(transaction) : this.dataSource.transaction(save);
  }
  private async getEnabledItemOrThrow(id: string, manager?: EntityManager, lock = false) {
    const item = await (manager?.getRepository(ProjectCommunityItem) ?? this.communityRepository).findOne({
      where: { id },
      ...(lock ? { lock: { mode: 'pessimistic_write' as const } } : {}),
    });
    if (!item || item.status !== 'ENABLED' || item.visibility !== 'PUBLIC') {
      throw new NotFoundException('社区作品不存在或已下架');
    }
    return item;
  }

  private async canManageCommunityItem(item: ProjectCommunityItem, userId: string) {
    if (item.createdBy === userId) {
      return true;
    }

    const project = await this.projectRepository.findOne({ where: { id: item.projectId } });
    if (!project) {
      return false;
    }
    if (project.userId === userId) {
      return true;
    }

    return false;
  }

  private extractPreviewProjectData(item: ProjectCommunityItem, release: ProjectRelease) {
    const snapshot = release.configSnapshot ? withoutDraftBiSourceConfig(release.configSnapshot) : null;
    if (!snapshot || typeof snapshot !== 'object') {
      return null;
    }

    const projectType = release.projectType || item.projectType;
    if (projectType === '3d') {
      return readStandaloneScene(projectType, snapshot) || null;
    }
    return snapshot.projectData || null;
  }

  private sanitizeCopiedConfig(config: any) {
    const cloned = withoutDraftBiSourceConfig(this.cloneJson(config) || {});
    this.stripSensitiveFields(cloned);
    delete cloned.collaborators;
    delete cloned.shares;
    return cloned;
  }

  private cloneJson<T>(value: T): T | null {
    if (!value || typeof value !== 'object') {
      return null;
    }

    try {
      return JSON.parse(JSON.stringify(value)) as T;
    } catch {
      return null;
    }
  }

  private stripSensitiveFields(value: any) {
    if (!value || typeof value !== 'object') {
      return;
    }

    if (Array.isArray(value)) {
      value.forEach((item) => this.stripSensitiveFields(item));
      return;
    }

    Object.keys(value).forEach((key) => {
      if (/password|passwd|token|secret|accessKey|secretKey|authorization|cookie/i.test(key)) {
        delete value[key];
        return;
      }
      this.stripSensitiveFields(value[key]);
    });
  }
}
