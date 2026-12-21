import { BadRequestException, ConflictException, ForbiddenException, NotFoundException, UnauthorizedException } from '@nestjs/common';
import type { ProjectsService } from '../../../projects/projects.service';
import type { CompatPage } from '../../../projects/page-operations';
import { Project } from '../../../projects/entities/project.entity';
import type { LegacyShareArchiveService } from '../../../project-shares/legacy/archive.service';
import { legacyShareBelongsToProject } from '../../../project-shares/legacy/identity';
import type { ProjectRelease } from '../../../project-releases/entities/project-release.entity';
import { withoutDraftBiSource } from '../../../project-releases/draft-bi-source';
import type { UsersService } from '../../../users/users.service';
import { Repository } from 'typeorm';
import type { CompatPageShare, CompatShare } from './types';
import { getPageFolders, getPages, getShares, isControlPage, normalizePageRole } from './document';

export class ProjectSharing {
  constructor(
    private readonly projectsService: ProjectsService,
    private readonly usersService: UsersService,
    private readonly projectReleaseRepository: Repository<ProjectRelease>,
    private readonly legacyShareArchives: LegacyShareArchiveService,
  ) {}

  async createShare(
    userId: string,
    payload: {
      projectId: string;
      shareName?: string;
      password?: string;
      expireTime?: number | null;
      maxVisitCount?: number | null;
      shareCode?: string;
      versionRemark?: string;
    },
  ) {
    const createdBy = (await this.usersService.findById(userId))?.username || 'admin';
    return this.mutateShares(payload.projectId, userId, (project, shares) => {
      const pages = getPages(project);
      if (!pages.length) {
        throw new BadRequestException('项目中至少需要一个页面才能发布');
      }
      const now = new Date().toISOString();
      const shareCode = this.uniqueShareCode(payload.shareCode || this.generateShareCode(), shares);
      const entity: CompatShare = {
        id: globalThis.crypto.randomUUID(),
        projectId: project.id,
        projectName: project.name,
        coverImage: (project.config || {}).coverImage || '',
        shareCode,
        shareUrl: this.buildProjectShareUrl(shareCode),
        shareName: payload.shareName || project.name,
        password: payload.password || '',
        hasPassword: Boolean(payload.password),
        expireTime: payload.expireTime ? new Date(payload.expireTime).toISOString() : undefined,
        visitCount: 0,
        maxVisitCount: payload.maxVisitCount || undefined,
        status: 1,
        version: 1,
        versionRemark: payload.versionRemark || '',
        publishTime: now,
        createTime: now,
        updateTime: now,
        createBy: createdBy,
        pageShares: this.buildPageShares(shareCode, pages),
        tokens: [],
      };
      shares.push(entity);
      return entity;
    }, false);
  }

  async updateShare(userId: string, payload: Record<string, any>) {
    const id = String(payload.id || '');
    const project = await this.findProjectByShareId(userId, id);
    await this.mutateShares(project.id, userId, (current, shares) => {
      const share = shares.find((item) => item.id === id && legacyShareBelongsToProject(current.id, item));
      if (!share) throw new NotFoundException('分享不存在');
      share.shareName = payload.shareName ?? share.shareName;
      if (payload.password !== undefined) {
        share.password = String(payload.password || '');
        share.hasPassword = Boolean(payload.password);
        share.tokens = [];
        share.pageShares = share.pageShares.map((page) => ({
          ...page,
          hasPassword: share.hasPassword,
        }));
      }
      if (payload.expireTime !== undefined) {
        share.expireTime = payload.expireTime ? new Date(payload.expireTime).toISOString() : undefined;
      }
      if (payload.maxVisitCount !== undefined) {
        share.maxVisitCount = payload.maxVisitCount || undefined;
      }
      if (payload.versionRemark !== undefined) {
        share.versionRemark = payload.versionRemark;
      }
      share.version += 1;
      share.publishTime = new Date().toISOString();
      share.updateTime = new Date().toISOString();
    });
  }

  async deleteShare(userId: string, id: string) {
    const project = await this.findProjectByShareId(userId, id);
    await this.mutateShares(project.id, userId, (current, shares) => {
      const index = shares.findIndex((item) => item.id === id && legacyShareBelongsToProject(current.id, item));
      if (index < 0) throw new NotFoundException('分享不存在');
      shares.splice(index, 1);
    });
  }

  async listShares(
    userId: string,
    params: { pageNum?: number; pageSize?: number; projectName?: string },
  ) {
    const allProjects = await this.projectsService.findAllByUser(userId);
    const archived = await this.legacyShareArchives.findProjects(this.projectReleaseRepository.manager, {}, userId);
    const allShares = [...allProjects, ...archived].flatMap((project) => this.getProjectShares(project));
    const filtered = allShares.filter((item) => {
      if (!params.projectName) {
        return true;
      }
      return (item.projectName || '').includes(params.projectName);
    });

    const current = params.pageNum && params.pageNum > 0 ? params.pageNum : 1;
    const size = params.pageSize && params.pageSize > 0 ? params.pageSize : 10;
    const start = (current - 1) * size;
    const records = filtered.slice(start, start + size);
    return {
      records,
      total: filtered.length,
      size,
      current,
      pages: Math.ceil(filtered.length / size),
    };
  }

  async getShareDetail(userId: string, id: string) {
    const project = await this.findProjectByShareId(userId, id);
    const share = this.getProjectShares(project).find((item) => item.id === id);
    if (!share) {
      throw new NotFoundException('分享不存在');
    }
    return share;
  }

  async updateShareStatus(userId: string, id: string, status: number) {
    const project = await this.findProjectByShareId(userId, id);
    await this.mutateShares(project.id, userId, (current, shares) => {
      const share = shares.find((item) => item.id === id && legacyShareBelongsToProject(current.id, item));
      if (!share) throw new NotFoundException('分享不存在');
      share.status = status;
      share.updateTime = new Date().toISOString();
    });
  }

  async getShareByProjectId(userId: string, projectId: string) {
    let project: Project;
    try {
      project = await this.projectsService.findOneByIdAndUser(projectId, userId);
    } catch (error) {
      if (!(error instanceof NotFoundException)) throw error;
      const archived = await this.legacyShareArchives.findProjects(this.projectReleaseRepository.manager, { projectId }, userId);
      if (!archived.length) throw error;
      project = archived[0];
    }
    const share = this.getProjectShares(project)[0];
    if (!share) {
      throw new NotFoundException('项目暂无分享');
    }
    return share;
  }

  async listPageShares(userId: string, projectShareId: string) {
    const project = await this.findProjectByShareId(userId, projectShareId);
    const share = this.getProjectShares(project).find((item) => item.id === projectShareId);
    if (!share) {
      throw new NotFoundException('分享不存在');
    }
    return share.pageShares;
  }

  async updatePageShare(userId: string, payload: { id: string; shortCode?: string; password?: string }) {
    const found = await this.findProjectByPageShareId(userId, payload.id);
    await this.mutateShares(found.project.id, userId, (current, shares) => {
      const share = shares.find((item) => item.id === found.share.id && legacyShareBelongsToProject(current.id, item));
      if (!share) throw new NotFoundException('分享不存在');
      const pageShare = share.pageShares.find((item) => item.id === payload.id);
      if (!pageShare) throw new NotFoundException('页面分享不存在');
      if (payload.shortCode !== undefined) {
        if (payload.shortCode && !/^[a-zA-Z0-9]{1,50}$/.test(payload.shortCode)) {
          throw new BadRequestException('短码只能为1-50位字母数字');
        }
        pageShare.shortCode = payload.shortCode || '';
        pageShare.shortUrl = payload.shortCode
          ? this.buildProjectShareUrl(payload.shortCode)
          : '';
      }
      if (payload.password !== undefined) {
        pageShare.password = payload.password || '';
        pageShare.hasPassword = Boolean(payload.password);
      }
      share.updateTime = new Date().toISOString();
    });
  }

  async publicGetShareToken(shareCode: string, password?: string) {
    return this.mutateShareByCode(shareCode, (project, share) => {
      this.checkShareFlags(share);
      if (share.hasPassword && share.password !== (password || '')) {
        throw new ForbiddenException('密码错误');
      }
      const token = globalThis.crypto.randomUUID();
      share.tokens = [...(share.tokens || []), token].slice(-20);
      return {
        shareToken: token,
        project: this.toPublicShareProject(share, project),
      };
    });
  }

  async publicGetShareProject(shareCode: string, pageUid?: string, shareToken?: string) {
    return this.mutateShareByCode(shareCode, (project, share) => {
      this.checkShareFlags(share);
      this.checkShareToken(share, shareToken);
      share.visitCount += 1;
      return {
        ...this.toPublicShareProject(share, project),
        page_uid_use: pageUid || this.getDefaultPageUid(share, project),
      };
    });
  }

  async publicGetSharePageByUid(shareCode: string, pageUid: string, shareToken?: string) {
    return this.mutateShareByCode(shareCode, (project, share) => {
      this.checkShareFlags(share);
      this.checkShareToken(share, shareToken);
      const page = getPages(project).find((item) => item.pageUid === pageUid);
      if (!page) throw new NotFoundException('页面不存在');
      const pageShare = share.pageShares.find((item) => item.pageUid === pageUid);
      if (pageShare) pageShare.visitCount += 1;
      return {
        id: page.id,
        pageUid: page.pageUid,
        pageName: page.pageName,
        projectId: project.id,
        projectName: project.name,
        width: page.width,
        height: page.height,
        backgroundColor: page.backgroundColor,
        backgroundImage: page.backgroundImage,
        pageRole: normalizePageRole(page.pageRole),
        publishedContentJson: withoutDraftBiSource(page.contentJson || ''),
      };
    });
  }

  async publicGetSharePageById(shareCode: string, pageId: string, shareToken?: string) {
    const located = await this.findShareByCode(shareCode);
    if (!located) {
      throw new NotFoundException('分享不存在');
    }

    const page = getPages(located.project).find((item) => item.id === pageId || item.pageUid === pageId);
    if (!page) {
      throw new NotFoundException('页面不存在');
    }

    return this.publicGetSharePageByUid(shareCode, page.pageUid, shareToken);
  }

  async publicVerifySharePassword(shareCode: string, password: string) {
    const located = await this.findShareByCode(shareCode);
    if (!located) {
      throw new NotFoundException('分享不存在');
    }
    return located.share.password === (password || '');
  }

  async publicCheckShare(shareCode: string) {
    const located = await this.findShareByCode(shareCode);
    if (!located) {
      return {
        valid: false,
        isExpired: false,
        isDisabled: false,
        isOverLimit: false,
        message: '分享不存在',
      };
    }

    const flags = this.getShareFlags(located.share);
    return {
      valid: !flags.isExpired && !flags.isDisabled && !flags.isOverLimit,
      ...flags,
      message: flags.isExpired
        ? '分享已过期'
        : flags.isDisabled
          ? '分享已禁用'
          : flags.isOverLimit
            ? '访问次数已达上限'
            : '分享有效',
    };
  }

  private getProjectShares(project: any): CompatShare[] {
    return getShares(project).filter((share) => legacyShareBelongsToProject(project.id, share));
  }

  private uniqueShareCode(base: string, currentShares: CompatShare[]) {
    const normalized = base.replace(/[^a-zA-Z0-9]/g, '').slice(0, 50) || this.generateShareCode();
    if (!currentShares.some((item) => item.shareCode === normalized)) {
      return normalized;
    }

    let candidate = normalized;
    let seq = 1;
    while (currentShares.some((item) => item.shareCode === candidate)) {
      candidate = `${normalized}${seq}`.slice(0, 50);
      seq += 1;
    }
    return candidate;
  }

  private generateShareCode() {
    return Math.random().toString(36).slice(2, 10);
  }

  private buildProjectShareUrl(shareCode: string) {
    return `/view/share/${shareCode}`;
  }

  private buildPageShares(shareCode: string, pages: CompatPage[]): CompatPageShare[] {
    return pages.map((page) => ({
      id: globalThis.crypto.randomUUID(),
      sourcePageId: page.id,
      pageUid: page.pageUid,
      pageName: page.pageName,
      defaultUrl: `${this.buildProjectShareUrl(shareCode)}?pageUid=${page.pageUid}`,
      shortCode: '',
      shortUrl: '',
      hasPassword: false,
      visitCount: 0,
      status: 1,
      isHome: page.isHome === 1,
      pageRole: normalizePageRole(page.pageRole),
    }));
  }

  private async mutateShares<T>(
    projectId: string,
    userId: string,
    mutate: (project: Project, shares: CompatShare[]) => T,
    allowArchived = true,
  ): Promise<T> {
    try {
      return await this.projectsService.withLockedProject(projectId, async (project, manager) => {
        if (project.config?.templateSource) {
          throw new ForbiddenException('默认模板来源项目由平台维护');
        }
        if (project.userId !== userId) throw new ForbiddenException('无权操作该项目');
        const shares = getShares(project);
        const result = mutate(project, shares);
        await manager.update(Project, project.id, {
          config: {
            ...(project.config || {}),
            shares,
            updateTime: new Date().toISOString(),
          },
          draftRevision: () => '`draftRevision` + 1',
        });
        return result;
      });
    } catch (error) {
      if (!(error instanceof NotFoundException) || !allowArchived) throw error;
      return this.projectReleaseRepository.manager.transaction('READ COMMITTED', (manager) =>
        this.legacyShareArchives.mutate(manager, projectId, userId, mutate),
      );
    }
  }

  private async mutateShareByCode<T>(
    shareCode: string,
    mutate: (project: Project, share: CompatShare) => T,
  ): Promise<T> {
    const located = await this.findShareByCode(shareCode);
    if (!located) throw new NotFoundException('分享不存在');
    return this.mutateShares(located.project.id, located.project.userId, (project, shares) => {
      const share = shares.find((item) => item.shareCode === shareCode && legacyShareBelongsToProject(project.id, item));
      if (!share) throw new NotFoundException('分享不存在');
      return mutate(project, share);
    });
  }

  private async findProjectByShareId(userId: string, shareId: string) {
    const projects = await this.findProjectsWithLegacyShare({ id: shareId }, userId);
    const matches = projects.filter((item) => this.getProjectShares(item).some((share) => share.id === shareId));
    if (matches.length > 1) throw new ConflictException('分享标识对应多个项目，无法安全定位');
    if (!matches.length) {
      if (projects.some((item) => getShares(item).some((share) => share.id === shareId))) {
        throw new ConflictException('旧分享来源无法确认，请核对原项目或独立快照');
      }
      throw new NotFoundException('分享不存在');
    }
    return matches[0];
  }

  private async findProjectByPageShareId(userId: string, pageShareId: string) {
    const projects = await this.findProjectsWithLegacyShare({ pageShares: [{ id: pageShareId }] }, userId);
    const matches = projects.flatMap((project) => {
      const shares = this.getProjectShares(project);
      return shares.filter((share) => share.pageShares.some((page) => page.id === pageShareId)).map((share) => ({ project, share, shares }));
    });
    if (matches.length > 1) throw new ConflictException('页面分享标识对应多个项目，无法安全定位');
    if (!matches.length) {
      if (projects.some((project) => getShares(project).some((share) => share.pageShares.some((page) => page.id === pageShareId)))) {
        throw new ConflictException('旧分享来源无法确认，请核对原项目或独立快照');
      }
      throw new NotFoundException('页面分享不存在');
    }
    return matches[0];
  }

  private async findShareByCode(shareCode: string) {
    const projects = await this.findProjectsWithLegacyShare({ shareCode });
    const matches = projects.flatMap((project) => {
      const shares = this.getProjectShares(project);
      return shares.filter((share) => share.shareCode === shareCode).map((share) => ({ project, share, shares }));
    });
    if (matches.length > 1) throw new ConflictException('分享地址对应多个项目，无法安全定位');
    if (!matches.length && projects.some((project) => getShares(project).some((share) => share.shareCode === shareCode))) {
      throw new ConflictException('旧分享来源无法确认，请核对原项目或独立快照');
    }
    return matches[0] || null;
  }

  private async findProjectsWithLegacyShare(match: Record<string, unknown>, userId?: string) {
    const query = this.projectReleaseRepository.manager
      .getRepository(Project)
      .createQueryBuilder('project')
      .where("JSON_CONTAINS(project.config, :share, '$.shares') = 1", {
        share: JSON.stringify(match),
      });
    if (userId) query.andWhere('project.userId = :userId', { userId });
    const projects = await query.orderBy('project.updatedAt', 'DESC').getMany();
    const archived = await this.legacyShareArchives.findProjects(this.projectReleaseRepository.manager, match, userId);
    return [...projects.filter((project) => !project.config?.templateSource), ...archived];
  }

  private getShareFlags(share: CompatShare) {
    const now = Date.now();
    const expireAt = share.expireTime ? new Date(share.expireTime).getTime() : 0;
    return {
      isExpired: Boolean(expireAt && expireAt < now),
      isDisabled: Number(share.status) !== 1,
      isOverLimit: Boolean(share.maxVisitCount && share.visitCount >= share.maxVisitCount),
    };
  }

  private checkShareFlags(share: CompatShare) {
    const flags = this.getShareFlags(share);
    if (flags.isDisabled) {
      throw new ForbiddenException('分享已禁用');
    }
    if (flags.isExpired) {
      throw new ForbiddenException('分享已过期');
    }
    if (flags.isOverLimit) {
      throw new ForbiddenException('访问次数已达上限');
    }
  }

  private checkShareToken(share: CompatShare, shareToken?: string) {
    const tokens = share.tokens || [];
    if (!tokens.length && !share.hasPassword) {
      return;
    }
    if (!shareToken || !tokens.some((token) => token === shareToken || token === `admitted:${shareToken}`)) {
      throw new UnauthorizedException('分享访问凭证无效');
    }
  }

  private toPublicShareProject(share: CompatShare, project: any) {
    const pages = getPages(project).map((page) => ({
      id: page.id,
      pageUid: page.pageUid,
      pageName: page.pageName,
      pageCode: page.pageCode || '',
      description: page.description || '',
      pageUrl: `${this.buildProjectShareUrl(share.shareCode)}?pageUid=${page.pageUid}`,
      folderId: page.folderId ?? null,
      width: page.width,
      height: page.height,
      backgroundColor: page.backgroundColor,
      backgroundImage: page.backgroundImage,
      publishedContentJson: withoutDraftBiSource(page.contentJson || ''),
      isHome: page.isHome === 1,
      pageRole: normalizePageRole(page.pageRole),
      parentPageUid: page.parentPageUid,
      defaultChildPageUid: page.defaultChildPageUid,
      sortOrder: page.sortOrder,
    }));

    const flags = this.getShareFlags(share);
    return {
      shareCode: share.shareCode,
      projectId: project.id,
      projectName: project.name,
      description: project.description || '',
      coverImage: share.coverImage || '',
      theme: (project.config || {}).theme || '',
      defaultWidth: (project.config || {}).defaultWidth || 1920,
      defaultHeight: (project.config || {}).defaultHeight || 1080,
      hasPassword: share.hasPassword,
      ...flags,
      pageFolders: getPageFolders(project),
      pages,
    };
  }

  private getDefaultPageUid(share: CompatShare, project: any) {
    const pages = getPages(project);
    const home = pages.find((page) => page.isHome === 1 && !isControlPage(page));
    if (home) {
      return home.pageUid;
    }

    const first = pages.find((page) => !isControlPage(page)) || pages[0];
    if (first) {
      return first.pageUid;
    }

    const sharePage = share.pageShares[0];
    return sharePage?.pageUid || '';
  }
}
