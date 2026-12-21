import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ProjectsService } from '../../projects/projects.service';
import { rewritePageNavigationReferences, rewriteSharedComponentNavigation } from '../../projects/navigation-references';
import { Project } from '../../projects/entities/project.entity';
import { createProjectOnce } from '../../projects/project-creation-requests';
import { LegacyShareArchiveService } from '../../project-shares/legacy/archive.service';
import { ProjectRelease } from '../../project-releases/entities/project-release.entity';
import { UsersService } from '../../users/users.service';
import { DataSource, EntityManager, In, Repository } from 'typeorm';
import { sharedComponents } from './shared-components';
import type { ResponsiveProfile, CompatProjectPermission } from './project/types';
import { createDefaultPage, getCollaborators, getPageFolders, getPages, isControlPage, normalizePageRole, normalizePagesForSave, normalizeResponsiveProfiles, sortPage } from './project/document';
import { isSuperAdminUser } from './project/permission';

import { ProjectPages } from './project/pages';
import { ProjectTransfer } from './project/transfer';
import { ProjectCollaboration } from './project/collaboration';
import { ProjectSharing } from './project/sharing';

export type { CompatPageFolder, CompatCollaborator, CompatPageShare, CompatShare } from './project/types';

@Injectable()
export class ApiCompatProjectService {
  private readonly pages: ProjectPages;
  private readonly transfer: ProjectTransfer;
  private readonly collaboration: ProjectCollaboration;
  private readonly sharing: ProjectSharing;

  constructor(
    private readonly projectsService: ProjectsService,
    private readonly usersService: UsersService,
    @InjectRepository(ProjectRelease)
    private readonly projectReleaseRepository: Repository<ProjectRelease>,
    legacyShareArchives: LegacyShareArchiveService,
    private readonly dataSource: DataSource,
  ) {
    this.pages = new ProjectPages(projectsService, usersService);
    this.transfer = new ProjectTransfer(projectsService, dataSource);
    this.collaboration = new ProjectCollaboration(projectsService, usersService, projectReleaseRepository);
    this.sharing = new ProjectSharing(projectsService, usersService, projectReleaseRepository, legacyShareArchives);
  }

  async listProjects(userId: string, query: Record<string, any>) {
    const pageNum = Number(query.pageNum || 1);
    const pageSize = Number(query.pageSize || 20);
    const requester = await this.usersService.findById(userId);
    const isSuperAdmin = isSuperAdminUser(requester);
    const { projects: pagedProjects, context } = await this.projectsService.readVisibleSummaryPage(
      userId,
      isSuperAdmin,
      async (all, ownerMap, permissionFor, manager) => {
        const projectNameKeyword = this.resolveQueryText(query.projectName);
        const projectType = this.resolveQueryText(query.projectType);
        const ownerKeyword = this.resolveQueryText(
          query.ownerKeyword ??
            query.ownerName ??
            query.userKeyword ??
            query.userName ??
            query.username ??
            query.userId,
        );
        const permissionFilter = this.resolveProjectPermission(
          query.permission ?? query.currentUserPermission ?? query.permissionType,
        );

        const filtered = all.filter((item) => {
          if (projectType && (item.projectType || '2d') !== projectType) {
            return false;
          }
          if (projectNameKeyword) {
            if (!this.matchesKeyword([item.name], projectNameKeyword)) {
              return false;
            }
          }

          if (ownerKeyword) {
            const owner = ownerMap.get(String(item.userId));
            if (
              !this.matchesKeyword(
                [item.userId, owner?.username, owner?.nickname, owner?.email],
                ownerKeyword,
              )
            ) {
              return false;
            }
          }

          if (permissionFilter) {
            const currentPermission = permissionFor(item);
            if (currentPermission !== permissionFilter) {
              return false;
            }
          }

          return true;
        });

        const statusFilter =
          query.status == null || query.status === '' ? null : Number(query.status);
        const legacyCandidates = statusFilter === 0 || statusFilter === 1
          ? filtered.filter((project) =>
            !project.currentPublishedReleaseId && Number(project.config?.status ?? 0) === 0,
          ).map((project) => project.id)
          : [];
        const legacyPublished = await this.getCurrentReleaseMap(legacyCandidates, manager);
        const matching = statusFilter === null ? filtered : filtered.filter((project) => {
          const status = Number(project.config?.status ?? 0);
          const published = project.currentPublishedReleaseId || legacyPublished.has(project.id);
          return (status === 2 ? status : published ? 1 : status) === statusFilter;
        });
        const sorted = this.sortProjects(matching, query);
        const total = sorted.length;
        const current = pageNum > 0 ? pageNum : 1;
        const size = pageSize > 0 ? pageSize : 20;
        const start = (current - 1) * size;
        const pagedProjects = sorted.slice(start, start + size);
        const ids = pagedProjects.map((project) => project.id);
        const currentReleaseMap = await this.getCurrentReleaseMap(ids, manager);
        return {
          ids,
          context: { ownerMap, currentReleaseMap, permissions: new Map(pagedProjects.map((project) => [project.id, permissionFor(project)!])), total, current, size },
        };
      },
    );
    const { ownerMap, permissions, total, current, size, currentReleaseMap } = context;
    const records = pagedProjects.map((project) =>
      this.toCompatProject(project, currentReleaseMap.get(project.id), {
        owner: ownerMap.get(String(project.userId)),
        currentUserPermission: permissions.get(project.id)!,
      }),
    );

    return {
      records,
      total,
      size,
      current,
      pages: Math.ceil(total / size),
    };
  }

  async getProjectDetail(id: string, userId: string, knownContentRevision?: string, directoryOnly = false) {
    const requester = await this.usersService.findById(userId);
    const isSuperAdmin = isSuperAdminUser(requester);
    const { project, permission: currentUserPermission } = await this.projectsService.findEditorProject(
      id,
      userId,
      isSuperAdmin,
      directoryOnly ? 'directory' : typeof knownContentRevision === 'string' ? { knownContentRevision } : undefined,
    );
    const [owner, currentReleaseMap] = await Promise.all([
      project.userId === userId ? requester : this.usersService.findById(project.userId),
      this.getCurrentReleaseMap([project.id]),
    ]);
    const pages = getPages(project);
    const result = this.toCompatProject(project, currentReleaseMap.get(project.id), {
      owner,
      currentUserPermission,
    }, pages.length);
    result.pages = pages.map((page) => sortPage(page));
    if (!directoryOnly && Number(project.pageContentsOmitted) === 1) result.pageContentsUnchanged = true;
    result.hasSharedComponents = Number(project.sharedComponentCount ?? project.config?.sharedComponents?.length ?? 0) > 0;
    result.projectDataSources = project.config?.projectDataSources ?? [];
    result.lockSessionSupported = true;
    return result;
  }

  async createProject(
    userId: string,
    payload: {
      projectName: string;
      projectCode?: string;
      description?: string;
      coverImage?: string;
      theme?: string;
      defaultWidth?: number;
      defaultHeight?: number;
      responsiveEnabled?: boolean;
      responsiveProfiles?: ResponsiveProfile[];
      isPublic?: number;
      createDefaultPage?: boolean;
      projectType?: string;
    },
    requestId?: string,
    transactionManager?: EntityManager,
  ) {
    const create = async (manager?: EntityManager) => {
      const now = new Date().toISOString();
      const responsiveEnabled = Boolean(payload.responsiveEnabled);
      const responsiveProfiles = normalizeResponsiveProfiles(payload.responsiveProfiles);
      const defaultPage = createDefaultPage(
        payload.defaultWidth,
        payload.defaultHeight,
        responsiveEnabled,
        responsiveProfiles,
      );
      const config = {
        projectCode: payload.projectCode || '',
        coverImage: payload.coverImage || '',
        theme: payload.theme || '',
        defaultWidth: payload.defaultWidth || 1920,
        defaultHeight: payload.defaultHeight || 1080,
        responsiveEnabled,
        responsiveProfiles,
        isPublic: payload.isPublic ?? 0,
        status: 0,
        createTime: now,
        updateTime: now,
        pageFolders: [],
        pages: payload.createDefaultPage === false ? [] : [defaultPage],
      };

      return this.projectsService.create(userId, {
        name: payload.projectName,
        description: payload.description || '',
        config,
        projectType: payload.projectType,
        draftUpdatedAt: new Date(),
      }, undefined, manager);
    };
    const created = transactionManager
      ? await create(transactionManager)
      : await createProjectOnce(this.dataSource, userId, requestId, 'create', () => payload, create);

    return this.toCompatProject(created, null, { currentUserPermission: 'OWNER' });
  }

  async updateProject(userId: string, payload: Record<string, any>) {
    const id = payload.id;
    const current = await this.projectsService.findOneByIdAndUser(id, userId);
    const config = {
      ...(current.config || {}),
      projectCode: payload.projectCode ?? (current.config || {}).projectCode,
      coverImage: payload.coverImage ?? (current.config || {}).coverImage,
      theme: payload.theme ?? (current.config || {}).theme,
      defaultWidth: payload.defaultWidth ?? (current.config || {}).defaultWidth,
      defaultHeight: payload.defaultHeight ?? (current.config || {}).defaultHeight,
      responsiveEnabled: payload.responsiveEnabled ?? (current.config || {}).responsiveEnabled ?? false,
      responsiveProfiles: normalizeResponsiveProfiles(
        payload.responsiveProfiles ?? (current.config || {}).responsiveProfiles,
      ),
      isPublic: payload.isPublic ?? (current.config || {}).isPublic,
      status: payload.status ?? (current.config || {}).status ?? 0,
      updateTime: new Date().toISOString(),
      pages: getPages(current),
    };

    await this.projectsService.update(id, userId, {
      name: payload.projectName ?? current.name,
      description: payload.description ?? current.description,
      config,
      draftUpdatedAt: new Date(),
    }, Number(current.draftRevision));
  }

  async updateProjectStatus(id: string, userId: string, status: number) {
    const current = await this.projectsService.findOneByIdAndUser(id, userId);
    await this.projectsService.update(id, userId, {
      config: {
        ...(current.config || {}),
        status,
        updateTime: new Date().toISOString(),
      },
      draftUpdatedAt: new Date(),
    }, Number(current.draftRevision));
  }

  async deleteProject(id: string, userId: string) {
    await this.projectsService.remove(id, userId);
  }

  async copyProject(id: string, userId: string, requestId?: string): Promise<string> {
    const created = await createProjectOnce(this.dataSource, userId, requestId, 'copy', () => ({ id }), async (manager) => {
      const source = await this.projectsService.findOneByIdAndUser(id, userId, manager);
      const targetProjectId = globalThis.crypto.randomUUID();
      const sourcePages = getPages(source);
      const homePage = sourcePages.find((page) => !isControlPage(page) && Number(page.isHome) === 1);
      const clonedPages = sourcePages.map((page) => ({
        ...page,
        id: globalThis.crypto.randomUUID(),
        pageUid: page.pageUid,
        pageName: `${page.pageName || '页面'}_副本`,
        isHome: page === homePage ? 1 : 0,
        pageRole: normalizePageRole(page.pageRole),
        lockStatus: 0,
        lockUserId: '',
        lockUsername: '',
        lockTime: '',
        lockSessionId: '',
        createTime: new Date().toISOString(),
        updateTime: new Date().toISOString(),
      }));
      const pageReferences = sourcePages.map((page, index) => ({
        sourceId: page.id,
        sourceUid: page.pageUid,
        sourceName: page.pageName,
        sourceIsControl: isControlPage(page),
        targetId: clonedPages[index].id,
        targetUid: clonedPages[index].pageUid,
      }));
      for (const page of clonedPages) {
        if (typeof page.contentJson === 'string') {
          page.contentJson = rewritePageNavigationReferences(
            page.contentJson,
            pageReferences,
            undefined,
            { sourceId: source.id, targetId: targetProjectId },
          );
        }
      }

      return this.projectsService.create(
        userId,
        {
          name: `${source.name}_副本`,
          description: source.description || '',
          projectType: source.projectType,
          config: {
            ...(source.config || {}),
            ...(source.config?.sharedComponents ? { sharedComponents: rewriteSharedComponentNavigation(source.config.sharedComponents, pageReferences, undefined, { sourceId: source.id, targetId: targetProjectId }) } : {}),
            pageFolders: getPageFolders(source),
            pages: normalizePagesForSave(clonedPages),
            shares: [],
            status: 0,
            createTime: new Date().toISOString(),
            updateTime: new Date().toISOString(),
          },
          draftUpdatedAt: new Date(),
        },
        targetProjectId,
        manager,
      );
    });

    return created.id;
  }

  private toCompatProject(
    project: any,
    currentRelease: ProjectRelease | null | undefined,
    options: { owner?: any; currentUserPermission: CompatProjectPermission },
    pageCount = project.pageCount ?? getPages(project).length,
  ): any {
    const config = project.config || {};
    const draftUpdatedAt = project.draftUpdatedAt || config.updateTime || project.updatedAt;
    const publishTime = project.publishTime || config.publishTime || undefined;
    const currentPublishedReleaseId =
      project.currentPublishedReleaseId || currentRelease?.id || null;
    const currentPublishedVersionNo = currentRelease?.versionNo || null;
    const currentUserPermission = options.currentUserPermission;
    const ownerName = this.resolveOwnerName(options.owner);

    return {
      id: project.id,
      projectName: project.name,
      projectCode: config.projectCode || '',
      description: project.description || '',
      projectType: project.projectType || '2d',
      coverImage: config.coverImage || '',
      theme: config.theme || '',
      defaultWidth: config.defaultWidth || 1920,
      defaultHeight: config.defaultHeight || 1080,
      responsiveEnabled: Boolean(config.responsiveEnabled),
      responsiveProfiles: normalizeResponsiveProfiles(config.responsiveProfiles),
      status: Number(config.status ?? 0),
      isPublic: Number(config.isPublic ?? 0),
      pageCount,
      userId: project.userId,
      ownerName,
      ownerUsername: options.owner?.username || '',
      createTime: project.createdAt,
      updateTime: project.updatedAt,
      draftUpdatedAt,
      publishTime,
      currentPublishedReleaseId,
      currentPublishedVersionNo,
      draftRevision: Number(project.draftRevision || 1),
      hasUnpublishedChanges: this.hasUnpublishedChanges(
        draftUpdatedAt,
        publishTime,
        project.projectType === '3d' || pageCount > 0,
      ),
      isOwner: currentUserPermission === 'OWNER',
      currentUserPermission,
      pageFolders: getPageFolders(project),
    };
  }

  private resolveProjectPermission(value: any): CompatProjectPermission | '' {
    const permission = this.resolveQueryText(value).toUpperCase();
    if (
      permission === 'OWNER' ||
      permission === 'EDIT' ||
      permission === 'VIEW' ||
      permission === 'ADMIN'
    ) {
      return permission;
    }
    return '';
  }

  private resolveQueryText(value: any) {
    return String(value ?? '').trim();
  }

  private matchesKeyword(values: any[], keyword: string) {
    const target = keyword.trim().toLowerCase();
    if (!target) {
      return true;
    }
    return values.some((value) => String(value ?? '').toLowerCase().includes(target));
  }

  private resolveOwnerName(owner: any) {
    return owner?.nickname || owner?.username || '';
  }

  private sortProjects(projects: any[], query: Record<string, any>) {
    const orderBy = this.resolveProjectOrderField(query.orderBy);
    const direction = String(query.orderDirection || 'DESC').toUpperCase() === 'ASC' ? 1 : -1;

    return [...projects].sort((a, b) => {
      const left = this.getProjectSortValue(a, orderBy);
      const right = this.getProjectSortValue(b, orderBy);
      const compared = this.compareSortValue(left, right);
      return compared * direction;
    });
  }

  private resolveProjectOrderField(orderBy: any) {
    const field = String(orderBy || 'update_time').trim();
    const fieldMap: Record<string, string> = {
      update_time: 'updatedAt',
      updateTime: 'updatedAt',
      updatedAt: 'updatedAt',
      create_time: 'createdAt',
      createTime: 'createdAt',
      createdAt: 'createdAt',
      project_name: 'name',
      projectName: 'name',
      name: 'name',
      project_type: 'projectType',
      projectType: 'projectType',
      status: 'status',
    };
    return fieldMap[field] || 'updatedAt';
  }

  private getProjectSortValue(project: any, field: string) {
    if (field === 'status') {
      return Number((project.config || {}).status ?? 0);
    }
    return project[field];
  }

  private compareSortValue(left: any, right: any) {
    const leftTime = this.toTime(left);
    const rightTime = this.toTime(right);
    if (leftTime !== null || rightTime !== null) {
      return (leftTime || 0) - (rightTime || 0);
    }

    if (typeof left === 'number' || typeof right === 'number') {
      return Number(left || 0) - Number(right || 0);
    }

    return String(left ?? '').localeCompare(String(right ?? ''), 'zh-CN');
  }

  private toTime(value: any) {
    if (!value && value !== 0) {
      return null;
    }
    if (value instanceof Date) {
      return value.getTime();
    }
    if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value)) {
      const time = new Date(value).getTime();
      return Number.isFinite(time) ? time : null;
    }
    return null;
  }

  private async getCurrentReleaseMap(projectIds: string[], manager?: EntityManager) {
    if (!projectIds.length) {
      return new Map<string, ProjectRelease>();
    }

    const releaseRepository = manager?.getRepository(ProjectRelease) ?? this.projectReleaseRepository;
    const releases = await releaseRepository.find({
      select: { id: true, projectId: true, versionNo: true },
      where: {
        projectId: In(projectIds),
        isCurrentPublished: 1,
      },
    });

    return new Map(releases.map((release) => [release.projectId, release]));
  }

  private hasUnpublishedChanges(
    draftUpdatedAt: string | Date | undefined,
    publishTime: string | Date | undefined,
    hasDraftContent: boolean,
  ) {
    if (!hasDraftContent) {
      return false;
    }

    if (!publishTime) {
      return true;
    }

    const draftTs = this.toTimestamp(draftUpdatedAt);
    const publishTs = this.toTimestamp(publishTime);
    if (!draftTs || !publishTs) {
      return false;
    }

    return draftTs > publishTs;
  }

  private toTimestamp(value?: string | Date) {
    if (!value) {
      return 0;
    }

    const timestamp = new Date(value).getTime();
    return Number.isNaN(timestamp) ? 0 : timestamp;
  }

  getPageFolders(project: Pick<Project, 'config'>) {
    return getPageFolders(project);
  }

  getCollaborators(project: Pick<Project, 'config'>) {
    return getCollaborators(project);
  }

  listPages(...args: Parameters<ProjectPages['listPages']>) {
    return this.pages.listPages(...args);
  }

  getPageDetail(...args: Parameters<ProjectPages['getPageDetail']>) {
    return this.pages.getPageDetail(...args);
  }

  createPage(...args: Parameters<ProjectPages['createPage']>) {
    return this.pages.createPage(...args);
  }

  savePage(...args: Parameters<ProjectPages['savePage']>) {
    return this.pages.savePage(...args);
  }

  saveProjectSource(...args: Parameters<ProjectPages['saveProjectSource']>) {
    return this.pages.saveProjectSource(...args);
  }

  listSharedComponents(...args: Parameters<ProjectPages['listSharedComponents']>) {
    return this.pages.listSharedComponents(...args);
  }

  applySharedComponent(...args: Parameters<ProjectPages['applySharedComponent']>) {
    return this.pages.applySharedComponent(...args);
  }

  deletePage(...args: Parameters<ProjectPages['deletePage']>) {
    return this.pages.deletePage(...args);
  }

  updatePage(...args: Parameters<ProjectPages['updatePage']>) {
    return this.pages.updatePage(...args);
  }

  assertPageRoleAvailable(...args: Parameters<ProjectPages['assertPageRoleAvailable']>) {
    return this.pages.assertPageRoleAvailable(...args);
  }

  previewPageUpdate(...args: Parameters<ProjectPages['previewPageUpdate']>) {
    return this.pages.previewPageUpdate(...args);
  }

  copyPage(...args: Parameters<ProjectPages['copyPage']>) {
    return this.pages.copyPage(...args);
  }

  setHomePage(...args: Parameters<ProjectPages['setHomePage']>) {
    return this.pages.setHomePage(...args);
  }

  prepareSubrouteAttachment(...args: Parameters<ProjectPages['prepareSubrouteAttachment']>) {
    return this.pages.prepareSubrouteAttachment(...args);
  }

  attachPageSubroutes(...args: Parameters<ProjectPages['attachPageSubroutes']>) {
    return this.pages.attachPageSubroutes(...args);
  }

  savePageTree(...args: Parameters<ProjectPages['savePageTree']>) {
    return this.pages.savePageTree(...args);
  }

  getPageLockStatus(...args: Parameters<ProjectPages['getPageLockStatus']>) {
    return this.pages.getPageLockStatus(...args);
  }

  updatePageLockStatus(...args: Parameters<ProjectPages['updatePageLockStatus']>) {
    return this.pages.updatePageLockStatus(...args);
  }

  getPageComponents(...args: Parameters<ProjectPages['getPageComponents']>) {
    return this.pages.getPageComponents(...args);
  }

  exportProject(...args: Parameters<ProjectTransfer['exportProject']>) {
    return this.transfer.exportProject(...args);
  }

  buildProjectExport(...args: Parameters<ProjectTransfer['buildProjectExport']>) {
    return this.transfer.buildProjectExport(...args);
  }

  importProjectFromJson(...args: Parameters<ProjectTransfer['importProjectFromJson']>) {
    return this.transfer.importProjectFromJson(...args);
  }

  createImportedProject(...args: Parameters<ProjectTransfer['createImportedProject']>) {
    return this.transfer.createImportedProject(...args);
  }

  createCopiedProject(...args: Parameters<ProjectTransfer['createCopiedProject']>) {
    return this.transfer.createCopiedProject(...args);
  }

  importProjectFromZipFile(...args: Parameters<ProjectTransfer['importProjectFromZipFile']>) {
    return this.transfer.importProjectFromZipFile(...args);
  }

  addCollaborator(...args: Parameters<ProjectCollaboration['addCollaborator']>) {
    return this.collaboration.addCollaborator(...args);
  }

  removeCollaborator(...args: Parameters<ProjectCollaboration['removeCollaborator']>) {
    return this.collaboration.removeCollaborator(...args);
  }

  updateCollaboratorPermission(...args: Parameters<ProjectCollaboration['updateCollaboratorPermission']>) {
    return this.collaboration.updateCollaboratorPermission(...args);
  }

  updateCollaboratorStatus(...args: Parameters<ProjectCollaboration['updateCollaboratorStatus']>) {
    return this.collaboration.updateCollaboratorStatus(...args);
  }

  listCollaborators(...args: Parameters<ProjectCollaboration['listCollaborators']>) {
    return this.collaboration.listCollaborators(...args);
  }

  withCollaboratorGrant(...args: Parameters<ProjectCollaboration['withCollaboratorGrant']>) {
    return this.collaboration.withCollaboratorGrant(...args);
  }

  getCollaboratorOptions(...args: Parameters<ProjectCollaboration['getCollaboratorOptions']>) {
    return this.collaboration.getCollaboratorOptions(...args);
  }

  createShare(...args: Parameters<ProjectSharing['createShare']>) {
    return this.sharing.createShare(...args);
  }

  updateShare(...args: Parameters<ProjectSharing['updateShare']>) {
    return this.sharing.updateShare(...args);
  }

  deleteShare(...args: Parameters<ProjectSharing['deleteShare']>) {
    return this.sharing.deleteShare(...args);
  }

  listShares(...args: Parameters<ProjectSharing['listShares']>) {
    return this.sharing.listShares(...args);
  }

  getShareDetail(...args: Parameters<ProjectSharing['getShareDetail']>) {
    return this.sharing.getShareDetail(...args);
  }

  updateShareStatus(...args: Parameters<ProjectSharing['updateShareStatus']>) {
    return this.sharing.updateShareStatus(...args);
  }

  getShareByProjectId(...args: Parameters<ProjectSharing['getShareByProjectId']>) {
    return this.sharing.getShareByProjectId(...args);
  }

  listPageShares(...args: Parameters<ProjectSharing['listPageShares']>) {
    return this.sharing.listPageShares(...args);
  }

  updatePageShare(...args: Parameters<ProjectSharing['updatePageShare']>) {
    return this.sharing.updatePageShare(...args);
  }

  publicGetShareToken(...args: Parameters<ProjectSharing['publicGetShareToken']>) {
    return this.sharing.publicGetShareToken(...args);
  }

  publicGetShareProject(...args: Parameters<ProjectSharing['publicGetShareProject']>) {
    return this.sharing.publicGetShareProject(...args);
  }

  publicGetSharePageByUid(...args: Parameters<ProjectSharing['publicGetSharePageByUid']>) {
    return this.sharing.publicGetSharePageByUid(...args);
  }

  publicGetSharePageById(...args: Parameters<ProjectSharing['publicGetSharePageById']>) {
    return this.sharing.publicGetSharePageById(...args);
  }

  publicVerifySharePassword(...args: Parameters<ProjectSharing['publicVerifySharePassword']>) {
    return this.sharing.publicVerifySharePassword(...args);
  }

  publicCheckShare(...args: Parameters<ProjectSharing['publicCheckShare']>) {
    return this.sharing.publicCheckShare(...args);
  }
}
