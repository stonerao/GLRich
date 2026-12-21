import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'crypto';
import { In, Repository, type EntityManager } from 'typeorm';
import { PermissionsService } from '../permissions/permissions.service';
import { ProjectRelease } from '../project-releases/entities/project-release.entity';
import { ProjectReleasePage } from '../project-releases/entities/project-release-page.entity';
import { Project } from '../projects/entities/project.entity';
import { ProjectsService } from '../projects/projects.service';
import { UsersService } from '../users/users.service';
import { ProjectShare } from './entities/project-share.entity';
import { ShareLink } from '../share-links/entities/share-link.entity';
import { collectUnreferencedProjectReleases, lockPublicationSource } from '../projects/deletion';
import { lockOwnedShare } from './ownership';
import { User } from '../users/entities/user.entity';
import { readStandaloneScene } from '../public-share/scene-data';

type CreateProjectShareBody = {
  projectId: string;
  releaseId: string;
  shareName?: string;
  password?: string;
  expireTime?: string | number | Date | null;
  maxVisitCount?: number | null;
  shareCode?: string;
  routeNavConfig?: Record<string, any> | null;
};

type UpdateProjectShareBody = {
  id: string;
  releaseId?: string;
  expectedReleaseId?: string;
  shareName?: string;
  password?: string;
  expireTime?: string | number | Date | null;
  maxVisitCount?: number | null;
  routeNavConfig?: Record<string, any> | null;
};

const ROUTE_NAV_PRESETS = new Set(['dark-tech', 'glass', 'light-clean', 'minimal']);
const ROUTE_NAV_POSITIONS = new Set(['left', 'right']);
const DEFAULT_ROUTE_NAV_CONFIG = {
  visible: true,
  preset: 'dark-tech',
  position: 'left',
  defaultCollapsed: true,
  showProjectName: true,
  showHomeBadge: true,
  showPageIcon: true,
  width: 300,
  accentColor: '#51d6a9',
};

@Injectable()
export class ProjectSharesService {
  constructor(
    @InjectRepository(ProjectShare)
    private readonly shareRepository: Repository<ProjectShare>,
    @InjectRepository(ProjectRelease)
    private readonly releaseRepository: Repository<ProjectRelease>,
    @InjectRepository(ProjectReleasePage)
    private readonly releasePageRepository: Repository<ProjectReleasePage>,
    private readonly projectsService: ProjectsService,
    private readonly usersService: UsersService,
    private readonly permissionsService: PermissionsService,
  ) {}

  async list(userId: string, projectId?: string) {
    if (projectId) {
      const project = await this.projectsService.findOwnedPublicationSource(
        projectId,
        userId,
        userId,
      );
      const shares = await this.shareRepository.find({
        where: project ? { projectId } : { projectId, createdBy: userId },
        order: { createdAt: 'DESC' },
      });
      return this.toShareList(shares, project ? [project] : [], userId);
    }

    const currentUser = await this.usersService.findById(userId);
    const isSuperAdmin = currentUser
      ? this.permissionsService.isSuperAdmin(currentUser)
      : false;

    const projects = isSuperAdmin
      ? await this.projectsService.findAll()
      : await this.projectsService.findAllByUser(userId);
    const projectIds = projects.map((project) => project.id);
    const shares = await this.shareRepository.find({
      where: isSuperAdmin ? {} : [{ createdBy: userId }, ...(projectIds.length ? [{ projectId: In(projectIds) }] : [])],
      order: { createdAt: 'DESC' },
    });
    return this.toShareList(shares, projects, userId);
  }

  async detail(userId: string, id: string) {
    const share = await this.shareRepository.findOne({
      where: { id },
    });
    if (!share) {
      throw new NotFoundException('Share not found');
    }

    const project = await this.projectsService.findOwnedPublicationSource(
      share.projectId,
      userId,
      share.createdBy,
    );
    return this.toShareItem(share, project);
  }

  async create(userId: string, body: CreateProjectShareBody) {
    return this.projectsService.withLockedProject(body.projectId, (project, manager) =>
      this.createInTransaction(manager, project, userId, body));
  }

  async createInTransaction(manager: EntityManager, project: Project, userId: string, body: CreateProjectShareBody) {
    if (project.userId !== userId)
      throw new NotFoundException('项目不存在');

    const release = await manager.getRepository(ProjectRelease).findOne({
      where: { id: body.releaseId, projectId: project.id },
    });
    if (!release) {
      throw new NotFoundException('Release not found');
    }
    if (release.projectType === '3d' && !readStandaloneScene(release.projectType, release.configSnapshot) &&
        !(await manager.getRepository(ProjectReleasePage).existsBy({ releaseId: release.id }))) {
      throw new BadRequestException('发布版本没有可分享的三维场景或页面');
    }

    const shareCode = await this.generateUniqueShareCode(
      body.shareCode,
      manager,
    );
    const share = this.shareRepository.create({
      id: randomUUID(),
      projectId: project.id,
      releaseId: body.releaseId,
      shareName: body.shareName || null,
      shareCode,
      password: body.password || null,
      hasPassword: body.password ? 1 : 0,
      expireTime: body.expireTime ? new Date(body.expireTime) : null,
      maxVisitCount: body.maxVisitCount ?? null,
      routeNavConfig: this.normalizeRouteNavConfig(body.routeNavConfig),
      visitCount: 0,
      status: 1,
      tokens: [],
      createdBy: userId,
    });

    const saved = await manager.save(ProjectShare, share);
    return this.toShareItem(saved, project, manager);
  }

  async update(userId: string, body: UpdateProjectShareBody) {
    if (body.releaseId !== undefined && (typeof body.releaseId !== 'string' || !body.releaseId.trim()))
      throw new BadRequestException('发布版本无效');
    const initial = await this.shareRepository.findOne({ where: { id: body.id } });
    if (!initial) throw new NotFoundException('分享不存在');
    return this.shareRepository.manager.transaction('READ COMMITTED', async (manager) => {
      await lockPublicationSource(manager, initial.projectId);
      return this.updateInTransaction(manager, userId, body);
    });
  }

  async updateInTransaction(manager: EntityManager, userId: string, body: UpdateProjectShareBody) {
    const { share, project } = await lockOwnedShare(
      manager,
      this.projectsService,
      body.id,
      userId,
    );
    if (body.expectedReleaseId !== undefined && body.expectedReleaseId !== share.releaseId)
      throw new ConflictException('分享已切换发布版本，请刷新后重新编辑');
    if (body.releaseId !== undefined && body.releaseId !== share.releaseId) {
      if (!project) throw new BadRequestException('源工程已删除，无法切换分享版本');
      const release = await manager.getRepository(ProjectRelease).findOne({
        where: { id: body.releaseId, projectId: share.projectId },
      });
      if (!release) throw new NotFoundException('发布版本不存在');
      const links = await manager.getRepository(ShareLink).find({
        where: { shareId: share.id },
        order: { id: 'ASC' },
        lock: { mode: 'pessimistic_write' },
      });
      const pages = await manager.getRepository(ProjectReleasePage).find({
        where: { releaseId: release.id },
      });
      if (release.projectType === '3d' && !pages.length && !readStandaloneScene(release.projectType, release.configSnapshot)) {
        throw new BadRequestException('发布版本没有可分享的三维场景或页面');
      }
      const pageByUid = new Map(pages.map((page) => [page.pageUid, page]));
      for (const link of links) {
        const page = link.targetPageUid ? pageByUid.get(link.targetPageUid) : undefined;
        if (link.linkType === 'PAGE' && !page)
          throw new BadRequestException('新版本缺少已有页面短链的目标页面，请先处理该短链');
        await manager.update(ShareLink, link.id, {
          releaseId: release.id,
          releasePageId: link.linkType === 'PAGE' ? page!.id : null,
        });
      }
    }
    const changes: Partial<ProjectShare> = {
      ...(body.releaseId !== undefined ? { releaseId: body.releaseId } : {}),
      ...(body.shareName !== undefined ? { shareName: body.shareName ?? share.shareName } : {}),
      ...(body.password !== undefined ? { password: body.password || null, hasPassword: body.password ? 1 : 0 } : {}),
      ...(body.expireTime !== undefined ? { expireTime: body.expireTime ? new Date(body.expireTime) : null } : {}),
      ...(body.maxVisitCount !== undefined ? { maxVisitCount: body.maxVisitCount ?? null } : {}),
      ...(Object.prototype.hasOwnProperty.call(body, 'routeNavConfig')
        ? {
            routeNavConfig: this.normalizeRouteNavConfig(body.routeNavConfig),
          }
        : {}),
    };
    if (!Object.keys(changes).length) return this.toShareItem(share, project, manager);
    await manager.update(ProjectShare, share.id, { ...changes, tokens: [] });
    const saved = await manager
      .getRepository(ProjectShare)
      .findOneByOrFail({ id: share.id });
    return this.toShareItem(saved, project, manager);
  }

  async remove(userId: string, id: string) {
    const share = await this.shareRepository.findOne({
      where: { id },
    });
    if (!share) {
      throw new NotFoundException('Share not found');
    }

    await this.shareRepository.manager.transaction(
      'READ COMMITTED',
      async (manager) => {
        const project = await lockPublicationSource(manager, share.projectId);
        await lockOwnedShare(manager, this.projectsService, id, userId);
        await manager.delete(ShareLink, { shareId: id });
        await manager.delete(ProjectShare, { id });
        if (!project)
          await collectUnreferencedProjectReleases(manager, share.projectId);
      },
    );
    return { success: true };
  }
  async updateStatus(userId: string, id: string, status: number) {
    await this.shareRepository.manager.transaction((manager) =>
      this.setStatusInTransaction(manager, userId, id, status));
    return { success: true };
  }

  async setStatusInTransaction(manager: EntityManager, userId: string, id: string, status: number, invalidateSessions = false) {
    await lockOwnedShare(manager, this.projectsService, id, userId);
    await manager.update(ProjectShare, id, { status, ...(invalidateSessions ? { tokens: [] } : {}) });
  }
  async findByProject(userId: string, projectId: string) {
    const shares = await this.list(userId, projectId);
    const share = shares[0];
    if (!share) {
      throw new NotFoundException('Share not found');
    }

    return share;
  }

  private async generateUniqueShareCode(
    input?: string,
    manager?: EntityManager,
  ) {
    const candidate = (input || Math.random().toString(36).slice(2, 10))
      .trim()
      .toLowerCase();

    if (!/^[a-z0-9][a-z0-9-_]{3,63}$/.test(candidate)) {
      throw new BadRequestException('Invalid share code');
    }

    const repository = manager
      ? manager.withRepository(this.shareRepository)
      : this.shareRepository;
    const exists = await repository.findOne({
      where: { shareCode: candidate },
    });
    const legacyAlias = await (manager || this.shareRepository.manager)
      .getRepository(ShareLink).existsBy({ fullPath: `/view/share/${candidate}` });
    if (exists || legacyAlias) {
      throw new BadRequestException('Share code already exists');
    }

    return candidate;
  }
  private normalizeRouteNavConfig(input?: Record<string, any> | null) {
    const raw = input && typeof input === 'object' ? input : {};
    const width = Number(raw.width || DEFAULT_ROUTE_NAV_CONFIG.width);
    const accentColor = String(raw.accentColor || DEFAULT_ROUTE_NAV_CONFIG.accentColor).trim();

    return {
      visible: raw.visible !== false,
      preset: ROUTE_NAV_PRESETS.has(raw.preset) ? raw.preset : DEFAULT_ROUTE_NAV_CONFIG.preset,
      position: ROUTE_NAV_POSITIONS.has(raw.position) ? raw.position : DEFAULT_ROUTE_NAV_CONFIG.position,
      defaultCollapsed: raw.defaultCollapsed !== false,
      showProjectName: raw.showProjectName !== false,
      showHomeBadge: raw.showHomeBadge !== false,
      showPageIcon: raw.showPageIcon !== false,
      width: Number.isFinite(width) ? Math.min(Math.max(Math.round(width), 240), 420) : DEFAULT_ROUTE_NAV_CONFIG.width,
      accentColor: /^#[0-9a-f]{6}$/i.test(accentColor) ? accentColor : DEFAULT_ROUTE_NAV_CONFIG.accentColor,
    };
  }

  private async toShareList(shares: ProjectShare[], projects: Project[], userId: string) {
    const projectMap = new Map(
      projects.map((project) => [project.id, project]),
    );
    const unlisted = [...new Set(shares.map(share => share.projectId).filter(id => !projectMap.has(id)))];
    if (unlisted.length) {
      const sources = await this.shareRepository.manager.getRepository(Project).find({
        where: { id: In(unlisted) }, select: { id: true, name: true, userId: true },
      });
      for (const source of sources) projectMap.set(source.id, source);
    }
    const ownerIds = [...new Set([...projectMap.values()].map(project => project.userId).concat(shares.map(share => share.createdBy)))];
    const owners = ownerIds.length
      ? await Promise.all(
          ownerIds.map((ownerId) => this.usersService.findById(ownerId)),
        )
      : [];
    const ownerMap = new Map(
      owners
        .filter((owner): owner is NonNullable<typeof owner> => Boolean(owner))
        .map((owner) => [owner.id, owner]),
    );
    const releaseIds = shares.map((share) => share.releaseId);
    const releases = releaseIds.length
      ? await this.releaseRepository.find({
          where: { id: In(releaseIds) },
        })
      : [];
    const releaseMap = new Map(
      releases.map((release) => [release.id, release]),
    );
    const releasePages = releaseIds.length
      ? await this.releasePageRepository.find({
          where: { releaseId: In(releaseIds) },
          order: { sortOrder: 'ASC', createdAt: 'ASC' },
        })
      : [];
    const releasePageMap = this.groupReleasePagesByReleaseId(releasePages);

    return shares.map((share) => {
      const project = projectMap.get(share.projectId);
      const release = releaseMap.get(share.releaseId);
      const owner = ownerMap.get(project?.userId || share.createdBy);
      const pages = releasePageMap.get(share.releaseId) || [];
      return {
        ...this.managementFields(share),
        canManage: (project?.userId || share.createdBy) === userId,
        projectName: project?.name || release?.configSnapshot?.projectName || share.shareName || '已删除工程',
        sourceProjectDeleted: !project,
        ownerName: owner?.nickname || owner?.username || '',
        ownerUsername: owner?.username || '',
        shareUrl: `/view/share/${share.shareCode}`,
        releaseVersionNo: release?.versionNo || null,
        version: release?.versionNo || null,
        pageShares: this.buildPageShares(share, pages),
      };
    });
  }

  private async toShareItem(
    share: ProjectShare,
    project: Project | null,
    manager?: EntityManager,
  ) {
    const releaseRepository = manager
      ? manager.withRepository(this.releaseRepository)
      : this.releaseRepository;
    const pageRepository = manager
      ? manager.withRepository(this.releasePageRepository)
      : this.releasePageRepository;
    const release = await releaseRepository.findOne({
      where: { id: share.releaseId },
    });
    const ownerId = project?.userId || share.createdBy;
    const owner = manager
      ? await manager.getRepository(User).findOneBy({ id: ownerId })
      : await this.usersService.findById(ownerId);
    const pages = await pageRepository.find({
      where: { releaseId: share.releaseId },
      order: { sortOrder: 'ASC', createdAt: 'ASC' },
    });

    return {
      ...this.managementFields(share),
      canManage: true,
      projectName:
        project?.name ||
        release?.configSnapshot?.projectName ||
        share.shareName ||
        '已删除工程',
      sourceProjectDeleted: !project,
      ownerName: owner?.nickname || owner?.username || '',
      ownerUsername: owner?.username || '',
      shareUrl: `/view/share/${share.shareCode}`,
      releaseVersionNo: release?.versionNo || null,
      version: release?.versionNo || null,
      pageShares: this.buildPageShares(share, pages),
    };
  }

  private managementFields(share: ProjectShare) {
    const { password: _password, tokens: _tokens, ...fields } = share;
    return fields;
  }
  private groupReleasePagesByReleaseId(pages: ProjectReleasePage[]) {
    const map = new Map<string, ProjectReleasePage[]>();
    pages.forEach((page) => {
      const list = map.get(page.releaseId) || [];
      list.push(page);
      map.set(page.releaseId, list);
    });
    return map;
  }

  private buildPageShares(share: ProjectShare, pages: ProjectReleasePage[]) {
    return pages.map((page) => ({
      id: `${share.id}:${page.pageUid}`,
      sourcePageId: page.sourcePageId,
      pageUid: page.pageUid,
      pageName: page.pageName,
      defaultUrl: `/view/share/${share.shareCode}?pageUid=${page.pageUid}`,
      shortCode: '',
      shortUrl: '',
      hasPassword: share.hasPassword === 1,
      visitCount: 0,
      status: 1,
      isHome: page.isHome === 1,
      pageRole: (page as any).pageRole === 'control' ? 'control' : 'display',
      demoModeEnabled: this.isDemoPage(page),
    }));
  }

  private isDemoPage(page: ProjectReleasePage) {
    if (page.pageRole === 'control') return false;
    try {
      const content = JSON.parse(page.contentJson) as {
        editCanvasConfig?: { demoMode?: { enabled?: unknown } };
      } | null;
      return Boolean(content?.editCanvasConfig?.demoMode?.enabled);
    } catch {
      return false;
    }
  }
}
