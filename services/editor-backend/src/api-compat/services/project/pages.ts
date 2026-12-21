import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import type { ProjectsService } from '../../../projects/projects.service';
import { legacyPagePatches, type EditorProject } from '../../../projects/project-projection';
import { rewritePageNavigationReferences } from '../../../projects/navigation-references';
import { isPageLockActive, pageLockCutoff, snapshotPageLocks } from '../../../projects/page-lock';
import { assertPageDeletable, pageDraft, requirePageRevision, type PageChanges, type CompatPage, type CompatPageRole } from '../../../projects/page-operations';
import { Project } from '../../../projects/entities/project.entity';
import type { UsersService } from '../../../users/users.service';
import type { EntityManager } from 'typeorm';
import type { SaveProjectPageDto } from '../../dto/save-project-page.dto';
import { isUUID } from 'class-validator';
import { findSubrouteViewport, firstSubroute, prepareSubrouteViewport } from '../subroute-viewport';
import { sharedComponents, sharedComponentChangeSchema } from '../shared-components';
import { prepareProjectSourceChange } from '../project-data-sources';
import type { ScreenDocument } from '@w3d/screen-core';
import type { CompatPageFolder } from './types';
import { buildDefaultPageContent, extractResponsiveConfigFromPage, getPageFolders, getPages, isControlPage, normalizeFolderId, normalizePageFolders, normalizePageRole, normalizePagesForSave, normalizeResponsiveProfiles, sortPage } from './document';
import { isSuperAdminUser } from './permission';

export class ProjectPages {
  constructor(
    private readonly projectsService: ProjectsService,
    private readonly usersService: UsersService,
  ) {}

  async listPages(projectId: string, userId: string): Promise<CompatPage[]> {
    const project = await this.findProjectVisibleForRead(projectId, userId);
    return getPages(project).map((page) => sortPage(page));
  }

  async getPageDetail(
    projectId: string,
    userId: string,
    params: { id?: string; pageUid?: string },
  ): Promise<(CompatPage & { draftRevision: number }) | null> {
    const project = await this.findProjectVisibleForRead(projectId, userId);
    const pages = getPages(project);
    const matches = pages.filter(
      (item) => (params.id && item.id === params.id) || (params.pageUid && item.pageUid === params.pageUid),
    );
    if (matches.length > 1) throw new ConflictException('页面标识不唯一，无法安全读取');
    const page = matches[0];
    return page
      ? { ...page, draftRevision: Number(project.draftRevision || 1) }
      : null;
  }

  private async pageOperationProject(
    userId: string, payload: Record<string, any>, manager?: EntityManager, directoryOnly = false,
  ) {
    const { project, permission } = await this.projectsService.findEditorProject(
      payload.projectId, userId, false, directoryOnly ? 'directory' : undefined, manager,
    );
    if (project.config?.templateSource || !['OWNER', 'EDIT'].includes(permission)) {
      throw new ForbiddenException('无权编辑该项目');
    }
    requirePageRevision(project, payload.expectedRevision);
    return project;
  }

  async createPage(
    userId: string,
    payload: Record<string, any>,
    manager?: EntityManager,
    initialContent?: string,
  ): Promise<{ pageUid: string; draftRevision: number }> {
    const project = await this.pageOperationProject(userId, payload, manager);
    const pages = getPages(project);
    const validFolderIds = new Set(getPageFolders(project).map((folder) => folder.id));
    const config = (project.config || {}) as Record<string, any>;
    const pageUid = globalThis.crypto.randomUUID();
    const parent = payload.parentPageUid == null ? undefined : pages.find((item) => item.pageUid === payload.parentPageUid);
    if (payload.parentPageUid != null && (!parent || parent.parentPageUid || isControlPage(parent))) {
      throw new BadRequestException('请选择一个顶级展示页作为父页面');
    }
    const viewport = parent && prepareSubrouteViewport(parent, userId, payload.lockSessionId);
    const defaultWidth = Number(viewport?.w || payload.width || config.defaultWidth || 1920);
    const defaultHeight = Number(viewport?.h || payload.height || config.defaultHeight || 1080);
    const contentJson = parent
      ? buildDefaultPageContent(defaultWidth, defaultHeight, false, [], 'full')
      : initialContent ?? this.resolveNewPageContent(project, payload, defaultWidth, defaultHeight);
    const pageRole = this.assertPageRoleAvailable(pages, parent ? 'display' : payload.pageRole);
    if (parent && !pages.some((item) => item.parentPageUid === parent.pageUid && item.pageUid === parent.defaultChildPageUid)) {
      parent.defaultChildPageUid = firstSubroute(pages, parent.pageUid)?.pageUid ?? pageUid;
    }
    const page: CompatPage = {
      id: globalThis.crypto.randomUUID(),
      pageUid,
      pageName: payload.pageName || '新页面',
      pageCode: payload.pageCode || '',
      description: payload.description || '',
      width: defaultWidth > 0 ? defaultWidth : 1920,
      height: defaultHeight > 0 ? defaultHeight : 1080,
      backgroundColor: payload.backgroundColor || '#00000000',
      backgroundImage: payload.backgroundImage || '',
      folderId: parent ? null : normalizeFolderId(payload.folderId, validFolderIds),
      ...(parent ? { parentPageUid: parent.pageUid } : {}),
      sortOrder: payload.sortOrder ?? pages.length + 1,
      isHome: parent || pageRole === 'control'
        ? 0
        : pages.length === 0 || !pages.some((item) => item.isHome === 1)
          ? 1
          : payload.isHome ? 1 : 0,
      pageRole,
      status: 0,
      contentJson,
      lockStatus: 0,
      createTime: new Date().toISOString(),
      updateTime: new Date().toISOString(),
    };

    if (page.isHome === 1) {
      pages.forEach((existing) => {
        existing.isHome = 0;
      });
    }
    pages.push(page);
    const draftRevision = await this.savePages(userId, project, pages, manager);
    return { pageUid, draftRevision };
  }

  async savePage(
    userId: string,
    payload: SaveProjectPageDto,
    manager?: EntityManager,
  ) {
    const { project, permission } = await this.projectsService.findEditorProject(
      payload.projectId, userId, false, 'save', manager,
    );
    if (project.config?.templateSource || !['OWNER', 'EDIT'].includes(permission)) {
      throw new ForbiddenException('无权编辑该项目');
    }
    const expectedRevision = requirePageRevision(project, payload.expectedRevision ?? project.draftRevision);
    const pages = getPages(project);
    const page = pages.find((p) => p.pageUid === payload.pageUid);
    if (!page) {
      throw new NotFoundException('页面不存在');
    }

    page.contentJson = payload.contentJson;
    let screen: ScreenDocument | undefined;
    try {
      const content = JSON.parse(payload.contentJson);
      const canvas = content?.editCanvasConfig;
      if (Number.isSafeInteger(canvas?.width) && canvas.width > 0) page.width = canvas.width;
      if (Number.isSafeInteger(canvas?.height) && canvas.height > 0) page.height = canvas.height;
      if (content && typeof content === 'object' && !Array.isArray(content) &&
          (content.componentList === undefined || Array.isArray(content.componentList)) &&
          !findSubrouteViewport(content.componentList)) {
        const children = pages.filter((child) => child.parentPageUid === page.pageUid);
        for (const child of children) {
          child.parentPageUid = null;
          child.folderId = page.folderId ?? null;
        }
        if (children.length) page.defaultChildPageUid = null;
      }
      if (Array.isArray(content?.componentList)) screen = content;
    } catch {
      // 兼容旧客户端原样保存的内容，尺寸只从可读的画布配置提取。
    }
    if (screen && (project.config?.projectDataSources?.length || screen.requestGlobalConfig?.projectDataSources)) {
      const { syncProjectDataSources } = await import('@w3d/screen-core');
      const previous = JSON.stringify(screen.requestGlobalConfig?.projectDataSources);
      syncProjectDataSources(screen, project.config?.projectDataSources ?? []);
      if (previous !== JSON.stringify(screen.requestGlobalConfig.projectDataSources)) page.contentJson = JSON.stringify(screen);
    }
    page.updateTime = new Date().toISOString();
    if (screen && project.config?.sharedComponents?.length) {
      const library = await sharedComponents(project.config, pages);
      if (library.applyPageSave(page, screen)) {
        const result = await this.saveSharedComponents(project, userId, pages, library, expectedRevision, {
          pageUid: page.pageUid, sessionId: payload.lockSessionId, requireSession: true,
        }, manager);
        return { draftRevision: result.draftRevision, contentJson: page.contentJson, changedContentPageUids: result.pageUids };
      }
    }
    const draftRevision = await this.savePages(userId, project, pages, manager, {
      editorUid: payload.pageUid, sessionId: payload.lockSessionId,
    });

    return {
      draftRevision,
      contentJson: page.contentJson !== payload.contentJson ? page.contentJson : undefined,
      changedContentPageUids: [page.pageUid],
    };
  }

  async saveProjectSource(projectId: string, userId: string, expectedRevision: number, input: unknown, pageUid: string, lockSessionId?: string) {
    const { project } = await this.projectsService.findEditorProject(projectId, userId, false);
    if (project.projectType !== '2d' || !(await this.projectsService.canEditProject(project, userId))) throw new ForbiddenException('需要二维工程的编辑权限');
    if (expectedRevision !== project.draftRevision) throw new ConflictException({ code: 'PROJECT_REVISION_CONFLICT', currentRevision: project.draftRevision, message: '工程草稿已变化，请刷新后重试' });
    const pages = getPages(project);
    const { catalog, changed } = await prepareProjectSourceChange(input, project.config ?? {}, pages, { pageUid, sessionId: lockSessionId, userId });
    const draftUpdatedAt = new Date(), updateTime = draftUpdatedAt.toISOString();
    const configPatches: Array<{ path: string; value: unknown }> = [{ path: '$.projectDataSources', value: catalog }, { path: '$.updateTime', value: updateTime }];
    for (const [index, content] of changed) {
      configPatches.push({ path: '$.pages[' + index + '].contentJson', value: content }, { path: '$.pages[' + index + '].updateTime', value: updateTime });
    }
    const updated = await this.projectsService.commitDraftWithExpectedRevision(projectId, userId, expectedRevision, {
      config: project.config, draftUpdatedAt, configPatches: [...legacyPagePatches(project), ...configPatches],
      migrateStoredPages: project.pagesFromTable, pageLockSnapshot: snapshotPageLocks(project.config, new Set(changed.keys())),
    });
    return { draftRevision: updated.draftRevision, projectDataSources: catalog,
      pages: [...changed].map(([index, contentJson]) => ({ pageUid: pages[index].pageUid, contentJson })) };
  }

  async listSharedComponents(projectId: string, userId: string) {
    const { project } = await this.projectsService.findEditorProject(projectId, userId, false, 'shared');
    const pages = getPages(project);
    if (!project.config?.sharedComponents) return { draftRevision: project.draftRevision, items: [] };
    const library = await sharedComponents(project.config, pages);
    return { draftRevision: project.draftRevision, items: library.summary() };
  }

  async applySharedComponent(projectId: string, userId: string, expectedRevision: number, input: unknown, lockSessionId?: string, manager?: EntityManager) {
    const { project } = await this.projectsService.findEditorProject(projectId, userId, false, undefined, manager);
    if (project.projectType !== '2d' || !(await this.projectsService.canEditProject(project, userId, manager))) {
      throw new ForbiddenException('需要二维工程的编辑权限');
    }
    if (!Number.isSafeInteger(expectedRevision) || expectedRevision !== project.draftRevision) {
      throw new ConflictException({ code: 'PROJECT_REVISION_CONFLICT', message: '工程草稿已变化，请刷新后重试', currentRevision: project.draftRevision });
    }
    const parsed = sharedComponentChangeSchema.safeParse(input);
    if (!parsed.success) throw new BadRequestException('公共组件操作参数无效');
    const pages = getPages(project);
    const library = await sharedComponents(project.config ?? {}, pages);
    let componentId: string;
    try { componentId = library.apply(parsed.data); }
    catch (error) {
      if (error instanceof BadRequestException || error instanceof NotFoundException) throw error;
      throw new BadRequestException(error instanceof Error ? error.message : '公共组件操作失败');
    }
    const pageUid = parsed.data.action === 'place' ? parsed.data.placements[0].pageUid : parsed.data.pageUid;
    const result = await this.saveSharedComponents(project, userId, pages, library, expectedRevision, { pageUid, sessionId: lockSessionId }, manager);
    return { ...result, componentId, item: library.summary().find(item => item.id === componentId)! };
  }

  private async saveSharedComponents(project: EditorProject, userId: string, pages: CompatPage[], library: Awaited<ReturnType<typeof sharedComponents>>,
    expectedRevision: number, editor: { pageUid: string; sessionId?: string; requireSession?: boolean }, manager?: EntityManager) {
    if (!library.changed.size) return { draftRevision: project.draftRevision, pageUids: [] as string[] };
    const draftUpdatedAt = new Date(), updateTime = draftUpdatedAt.toISOString();
    const { syncProjectDataSources } = await import('@w3d/screen-core');
    const configPatches: Array<{ path: string; value: unknown }> = [{ path: '$.sharedComponents', value: library.definitions }, { path: '$.updateTime', value: updateTime }];
    let editorIndex: number | undefined;
    const affectedIndexes = new Set<number>();
    pages.forEach((page, index) => {
      const original = project.config.pages[index] as CompatPage;
      if (library.changed.has(page.pageUid)) {
        const editorPage = page.pageUid === editor.pageUid && Boolean(editor.sessionId);
        const ownsLock = editorPage && original.lockSessionId === editor.sessionId && original.lockUserId === userId;
        if (isPageLockActive(original) && !ownsLock) {
          throw new ConflictException({ code: 'PAGE_LOCK_CONFLICT', message: `「${page.pageName}」正在编辑，关闭该页面的其他会话后可同步公共组件` });
        }
        if (editorPage && (editor.requireSession || ownsLock)) editorIndex = index;
        else affectedIndexes.add(index);
        const document = library.documents.get(page.pageUid)!;
        syncProjectDataSources(document, project.config?.projectDataSources ?? []);
        page.contentJson = JSON.stringify(document);
        configPatches.push({ path: `$.pages[${index}].contentJson`, value: page.contentJson }, { path: `$.pages[${index}].updateTime`, value: updateTime });
      }
      for (const field of ['width', 'height', 'parentPageUid', 'folderId', 'defaultChildPageUid'] as const) {
        if (page[field] !== original[field]) configPatches.push({ path: `$.pages[${index}].${field}`, value: page[field] });
      }
    });
    const updated = await this.projectsService.commitDraftWithExpectedRevision(project.id, userId, expectedRevision, {
      config: project.config, draftUpdatedAt, configPatches: [...legacyPagePatches(project), ...configPatches],
      migrateStoredPages: project.pagesFromTable, pageLockSnapshot: snapshotPageLocks(project.config, affectedIndexes),
      pageLock: editorIndex === undefined ? undefined : { index: editorIndex, sessionId: editor.sessionId! },
    }, manager);
    return { draftRevision: updated.draftRevision, pageUids: [...library.changed] };
  }

  async deletePage(
    userId: string,
    payload: { projectId: string; pageUid: string; expectedRevision?: number; lockSessionId?: string },
    manager?: EntityManager,
  ) {
    const project = await this.pageOperationProject(userId, payload, manager);
    let pages = getPages(project);
    assertPageDeletable(project.id, pages, payload.pageUid, userId, payload.lockSessionId);
    pages = pages.filter((p) => p.pageUid !== payload.pageUid);
    for (const page of pages) {
      if (page.defaultChildPageUid === payload.pageUid) {
        page.defaultChildPageUid = firstSubroute(pages, page.pageUid)?.pageUid ?? null;
      }
    }

    if (pages.length > 0 && !pages.some((p) => p.isHome === 1)) {
      const fallbackHome = pages.find((page) => !page.parentPageUid && !isControlPage(page));
      if (fallbackHome) fallbackHome.isHome = 1;
    }

    return this.savePages(userId, project, pages, manager);
  }

  async updatePage(userId: string, payload: Record<string, any>, manager?: EntityManager) {
    const project = await this.pageOperationProject(userId, payload, manager, payload.width === undefined && payload.height === undefined);
    const prepared = this.preparePageUpdate(project, payload);
    if (!prepared) throw new NotFoundException('页面不存在');
    if (payload.defaultChildPageUid !== undefined) {
      if (!prepared.pages.some((page) => page.pageUid === payload.defaultChildPageUid && page.parentPageUid === prepared.page.pageUid)) {
        throw new BadRequestException('默认子路由须属于当前父页面');
      }
      prepared.page.defaultChildPageUid = payload.defaultChildPageUid;
    }
    prepared.page.updateTime = new Date().toISOString();
    return this.savePages(userId, project, prepared.pages, manager, {
      editorUid: prepared.dimensions ? prepared.page.pageUid : undefined, sessionId: payload.lockSessionId,
    });
  }

  assertPageRoleAvailable(pages: ReadonlyArray<{ pageUid?: string; pageRole?: unknown }>, role: unknown, pageUid?: string): CompatPageRole {
    const nextRole = normalizePageRole(role);
    if (nextRole === 'control' && pages.some((page) => (pageUid === undefined || page.pageUid !== pageUid) &&
        normalizePageRole(page.pageRole) === 'control')) {
      throw new BadRequestException('一个项目仅支持创建一个操作页面');
    }
    return nextRole;
  }

  previewPageUpdate(project: Pick<Project, 'id' | 'config'>, payload: Record<string, any>) {
    const prepared = this.preparePageUpdate(project, payload);
    if (!prepared) return null;
    const normalized = normalizePagesForSave(prepared.pages);
    const page = normalized.find((item) => item.pageUid === prepared.page.pageUid)!;
    const homePageUid = normalized.find((item) => item.isHome === 1)?.pageUid ?? null;
    return { page, homePageUid };
  }

  private preparePageUpdate(project: Pick<Project, 'id' | 'config'>, payload: Record<string, any>) {
    const pages = getPages(project);
    const validFolderIds = new Set(getPageFolders(project).map((folder) => folder.id));
    const page = pages.find((p) => p.pageUid === payload.pageUid);
    if (!page) {
      return null;
    }

    page.pageName = payload.pageName ?? page.pageName;
    page.pageCode = payload.pageCode ?? page.pageCode;
    page.description = payload.description ?? page.description;
    const dimensions = payload.width !== undefined || payload.height !== undefined;
    if (dimensions) {
      const width = Number(payload.width ?? page.width);
      const height = Number(payload.height ?? page.height);
      if (!Number.isSafeInteger(width) || width <= 0 || !Number.isSafeInteger(height) || height <= 0) {
        throw new BadRequestException('画布宽高必须为正整数');
      }
      let content: Record<string, any>;
      try {
        content = JSON.parse(page.contentJson || '{}');
        if (!content || typeof content !== 'object' || Array.isArray(content)) throw new Error();
      } catch {
        throw new BadRequestException('页面内容无法读取，未修改画布尺寸');
      }
      if (content.editCanvasConfig?.width !== width || content.editCanvasConfig?.height !== height) {
        content.editCanvasConfig = { ...content.editCanvasConfig, width, height };
        page.contentJson = JSON.stringify(content);
      }
      page.width = width;
      page.height = height;
    }
    page.backgroundColor = payload.backgroundColor ?? page.backgroundColor;
    page.backgroundImage = payload.backgroundImage ?? page.backgroundImage;
    if (payload.folderId !== undefined) {
      page.folderId = normalizeFolderId(payload.folderId, validFolderIds);
    }
    if (payload.pageRole !== undefined) {
      const nextRole = this.assertPageRoleAvailable(pages, payload.pageRole, page.pageUid);
      if (nextRole === 'control' && (page.parentPageUid || pages.some((item) => item.parentPageUid === page.pageUid))) {
        throw new BadRequestException('父页面和子路由须为展示页');
      }
      page.pageRole = nextRole;
      if (nextRole === 'control') {
        page.isHome = 0;
      }
    }
    page.sortOrder = payload.sortOrder ?? page.sortOrder;
    return { pages, page, dimensions };
  }

  async copyPage(
    userId: string,
    payload: { projectId: string; pageUid: string; pageName?: string; expectedRevision?: number },
    manager?: EntityManager,
  ): Promise<{ pageUid: string; draftRevision: number | null }> {
    const project = await this.pageOperationProject(userId, payload, manager);
    const pages = getPages(project);
    const source = pages.find((p) => p.pageUid === payload.pageUid);
    if (!source) {
      throw new NotFoundException('页面不存在');
    }

    const sources = [source, ...pages.filter((page) => page.parentPageUid === source.pageUid)];
    const copies: CompatPage[] = sources.map((page) => ({
      ...page,
      id: globalThis.crypto.randomUUID(),
      pageUid: globalThis.crypto.randomUUID(),
      pageName: page === source ? payload.pageName ?? `${source.pageName}_副本` : page.pageName,
      isHome: 0,
      pageRole: 'display',
      lockStatus: 0,
      lockUserId: '',
      lockUsername: '',
      lockTime: '',
      lockSessionId: '',
      createTime: new Date().toISOString(),
      updateTime: new Date().toISOString(),
    }));
    const copied = copies[0];
    if (sources.length > 1) {
      const references = sources.map((page, index) => ({
        sourceId: page.id,
        sourceUid: page.pageUid,
        targetId: copies[index].id,
        targetUid: copies[index].pageUid,
      }));
      copied.defaultChildPageUid = references.find((page) => page.sourceUid === source.defaultChildPageUid)?.targetUid ?? null;
      for (const copy of copies) {
        if (copy !== copied) copy.parentPageUid = copied.pageUid;
        if (copy.contentJson) copy.contentJson = rewritePageNavigationReferences(copy.contentJson, references, undefined, undefined, undefined, true);
      }
    }

    pages.push(...copies);
    const updated = await this.savePages(userId, project, pages, manager);
    return { pageUid: copied.pageUid, draftRevision: updated };
  }

  async setHomePage(
    userId: string,
    payload: { projectId: string; pageUid: string; expectedRevision?: number },
    manager?: EntityManager,
  ) {
    const project = await this.pageOperationProject(userId, payload, manager, true);
    const pages = getPages(project);
    const targetPage = pages.find((page) => page.pageUid === payload.pageUid);
    if (!targetPage) {
      throw new NotFoundException('页面不存在');
    }
    if (isControlPage(targetPage) || targetPage.parentPageUid) {
      throw new BadRequestException('首页须为顶级展示页');
    }
    pages.forEach((page) => {
      page.isHome = page.pageUid === payload.pageUid ? 1 : 0;
      page.updateTime = new Date().toISOString();
    });

    return this.savePages(userId, project, pages, manager);
  }

  prepareSubrouteAttachment(project: Project, userId: string, input: {
    parentPageUid: string; childPageUids: string[]; defaultChildPageUid: string;
  }) {
    const pages = getPages(project);
    const byUid = new Map(pages.map((page) => [page.pageUid, page]));
    const parent = byUid.get(input.parentPageUid);
    if (!parent || parent.parentPageUid || isControlPage(parent)) {
      throw new BadRequestException('请选择一个顶级展示页作为父页面');
    }
    const childPageIds = () => pages.filter((page) => page.parentPageUid === parent.pageUid)
      .sort((a, b) => a.sortOrder - b.sortOrder).map((page) => page.pageUid);
    const parentUids = new Set(pages.flatMap((page) => page.parentPageUid ? [page.parentPageUid] : []));
    const children = input.childPageUids.map((uid) => {
      const child = byUid.get(uid);
      if (!child) throw new NotFoundException('工程内找不到子路由页面');
      if (child === parent || child.isHome === 1 || isControlPage(child) || parentUids.has(uid) ||
          (child.parentPageUid && child.parentPageUid !== parent.pageUid)) {
        throw new BadRequestException(`「${child.pageName}」不能挂到指定父页面`);
      }
      return child;
    });
    const currentChildren = childPageIds();
    const before = { defaultChildPageUid: parent.defaultChildPageUid ?? null, childPageUids: currentChildren };
    const attached = new Set([...currentChildren, ...input.childPageUids]);
    if (!attached.has(input.defaultChildPageUid)) throw new BadRequestException('默认子路由须属于当前父页面');
    const locked = [parent, ...children].find((page) => isPageLockActive(page));
    if (locked) throw new ConflictException({ code: 'PAGE_LOCK_CONFLICT', message: `「${locked.pageName}」正在编辑` });
    const content = parent.contentJson;
    const viewport = prepareSubrouteViewport(parent, userId, undefined);
    for (const child of children) child.parentPageUid = parent.pageUid;
    parent.defaultChildPageUid = input.defaultChildPageUid;
    const after = { defaultChildPageUid: parent.defaultChildPageUid, childPageUids: childPageIds() };
    const viewportCreated = content !== parent.contentJson;
    const changed = viewportCreated || before.defaultChildPageUid !== after.defaultChildPageUid || currentChildren.length !== after.childPageUids.length;
    return { pages, before, after, viewport, viewportCreated, changed };
  }

  async attachPageSubroutes(project: Project, userId: string, input: Parameters<ProjectPages['prepareSubrouteAttachment']>[2],
    expectedRevision: number, manager: EntityManager) {
    requirePageRevision(project, expectedRevision);
    const { pages, after, changed, viewportCreated } = this.prepareSubrouteAttachment(project, userId, input);
    const draftRevision = changed ? await this.savePages(userId, project, pages, manager, {
      guardedUids: [input.parentPageUid, ...input.childPageUids],
    }) : expectedRevision;
    return { ...after, viewportCreated, draftRevision };
  }

  async savePageTree(
    userId: string,
    payload: {
      projectId: string;
      pageFolders?: CompatPageFolder[];
      pageFolderMap?: Record<string, string | null>;
      pageOrderMap?: Record<string, number>;
      expectedRevision?: number;
    },
    manager?: EntityManager,
  ) {
    const project = await this.pageOperationProject(userId, payload, manager, true);
    const { pageOrderMap, pageFolderMap } = payload;
    const pageFolders = normalizePageFolders(payload.pageFolders ?? (pageOrderMap ? getPageFolders(project) : undefined));
    const validFolderIds = new Set(pageFolders.map((folder) => folder.id));
    const previousPages = getPages(project);
    const reorderedParents = new Set<string>();
    const pages = previousPages.map((page) => {
      const order = pageOrderMap && Object.hasOwn(pageOrderMap, page.id) ? pageOrderMap[page.id] : undefined;
      if (order !== undefined && (!Number.isSafeInteger(order) || order < 0)) {
        throw new BadRequestException('页面排序必须为非负整数');
      }
      if (page.parentPageUid && order !== undefined) reorderedParents.add(page.parentPageUid);
      return {
        ...page,
        folderId: normalizeFolderId(pageOrderMap && !Object.hasOwn(pageFolderMap ?? {}, page.id) ? page.folderId : pageFolderMap?.[page.id], validFolderIds),
        sortOrder: order ?? page.sortOrder,
        updateTime: pageOrderMap ? page.updateTime : new Date().toISOString(),
      };
    });
    for (const parent of pages.filter((page) => reorderedParents.has(page.pageUid))) {
      if (pages.some((child) => child.parentPageUid === parent.pageUid && child.pageUid === parent.defaultChildPageUid)) continue;
      // 旧工程可能按首个子路由隐式确定默认页，排序前把该默认页固定下来。
      const previousDefault = firstSubroute(previousPages, parent.pageUid);
      if (previousDefault && previousDefault.pageUid !== firstSubroute(pages, parent.pageUid)?.pageUid) {
        parent.defaultChildPageUid = previousDefault.pageUid;
      }
    }

    const draftRevision = await this.savePages(userId, project, pages, manager, { folders: pageFolders });

    return {
      pages: pages.map((page) => sortPage(page)),
      pageFolders,
      draftRevision,
    };
  }

  async getPageLockStatus(projectId: string, userId: string, pageUid: string) {
    const requester = await this.usersService.findById(userId);
    const { project } = await this.projectsService.findEditorProject(
      projectId, userId, isSuperAdminUser(requester), 'locks',
    );
    const page = getPages(project).find((p) => p.pageUid === pageUid);
    if (!page || !isPageLockActive(page)) {
      return { lockStatus: 0, lockSessionSupported: true };
    }

    return {
      lockStatus: page.lockStatus || 0,
      lockUserId: page.lockUserId || '',
      lockUsername: page.lockUsername || '',
      lockTime: page.lockTime || '',
      lockSessionSupported: true,
    };
  }

  async updatePageLockStatus(
    projectId: string,
    userId: string,
    pageUid: string,
    lockStatus: number,
    lockUser: { id: string; username: string },
    force = false,
    lockSessionId?: string,
    renew = false,
  ) {
    if (lockStatus !== 0 && lockStatus !== 1) {
      throw new BadRequestException('无效的页面锁状态');
    }
    if (lockSessionId !== undefined && !isUUID(lockSessionId)) {
      throw new BadRequestException('无效的页面锁会话');
    }
    if (renew && (lockStatus !== 1 || !lockSessionId || force)) {
      throw new BadRequestException('无效的页面锁续期请求');
    }
    const lockedProject = await this.projectsService.updateConfigWithoutDraftMutation(
      projectId,
      userId,
      (project) => {
        const pages = getPages(project);
        const index = pages.findIndex((p) => p.pageUid === pageUid);
        const page = pages[index];
        if (!page) throw new NotFoundException('页面不存在');
        const path = `$.pages[${index}]`;
        const now = Date.now();
        const active = isPageLockActive(page, pageLockCutoff(now));
        const ownsLock = page.lockUserId === userId && (page.lockSessionId || '') === (lockSessionId || '');
        if (renew) {
          // 休眠恢复的会话可以继续续期，前提是页面仍登记在该会话名下。
          if (page.lockStatus !== 1 || !ownsLock) {
            throw new ConflictException({ code: 'PAGE_LOCK_CONFLICT', message: '页面编辑锁已失效，请重新打开页面' });
          }
          return {
            patches: [{ path: `${path}.lockTime`, value: new Date(now).toISOString() }],
            renew: true,
          };
        }
        if (lockStatus === 1 && active && !ownsLock && !force) {
          throw new ConflictException({ code: 'PAGE_LOCK_CONFLICT', message: '页面正在其他会话中编辑，请确认后强制打开' });
        }
        if (lockStatus === 0 && page.lockSessionId &&
          (page.lockUserId !== userId || page.lockSessionId !== lockSessionId)) return;
        if (lockStatus === 0 && page.lockUserId !== userId) {
          if (!force) return;
          if (project.userId !== userId) {
            throw new ForbiddenException('只能解锁本人锁定的页面');
          }
        }
        // 已持有项目行锁。按原数组下标写协作字段，避免回写正文或补齐旧页面标识。
        const updateTime = new Date(now).toISOString();
        const fields = {
          lockStatus,
          lockUserId: lockStatus ? userId : '',
          lockUsername: lockStatus ? lockUser.username : '',
          lockTime: lockStatus ? updateTime : '',
          lockSessionId: lockStatus ? lockSessionId || '' : '',
          updateTime,
        };
        return {
          patches: Object.entries(fields).map(([key, value]) => ({
            path: `${path}.${key}`,
            value,
          })),
        };
      },
      lockStatus === 0 && Boolean(lockSessionId),
    );
    return Number(lockedProject.draftRevision || 1);
  }

  async getPageComponents(projectId: string, userId: string, pageUid: string) {
    const project = await this.findProjectVisibleForRead(projectId, userId);
    const page = getPages(project).find((p) => p.pageUid === pageUid);
    if (!page?.contentJson) {
      return [];
    }

    try {
      const content = JSON.parse(page.contentJson);
      const candidates = Array.isArray(content?.componentList)
        ? content.componentList
        : Array.isArray(content?.components)
          ? content.components
          : [];

      const result: Array<{ id: string; title: string; triggers: Array<{ key: string; label: string }> }> = [];
      const walk = (list: any[]) => {
        list.forEach((item) => {
          if (!item) {
            return;
          }
          const id = item?.id || item?.uuid || '';
          if (id) {
            result.push({
              id,
              title:
                item?.attr?.title ||
                item?.chartConfig?.title ||
                item?.title ||
                item?.name ||
                item?.id ||
                '未命名组件',
              triggers: this.getComponentBaseEventTriggers(item),
            });
          }

          const children = [
            ...(Array.isArray(item?.groupList) ? item.groupList : []),
            ...(Array.isArray(item?.childrenList) ? item.childrenList : []),
          ];
          if (children.length) {
            walk(children);
          }
        });
      };

      walk(candidates);
      return result.filter((item) => Boolean(item.id));

      return candidates
        .map((item: any) => ({
          id: item?.id || item?.uuid || '',
          title:
            item?.attr?.title ||
            item?.chartConfig?.title ||
            item?.title ||
            item?.name ||
            item?.id ||
            '未命名组件',
        }))
        .filter((item: { id: string }) => Boolean(item.id));
    } catch {
      return [];
    }
  }

  private async findProjectVisibleForRead(projectId: string, userId: string) {
    const requester = await this.usersService.findById(userId);
    const { project } = await this.projectsService.findEditorProject(projectId, userId, isSuperAdminUser(requester));
    return project;
  }

  private resolveNewPageContent(
    project: any,
    payload: Record<string, any>,
    defaultWidth: number,
    defaultHeight: number,
  ) {
    const inheritProjectResponsive = payload.inheritProjectResponsive !== false;
    const sourceResponsiveConfig = payload.copyResponsiveFromPageUid
      ? extractResponsiveConfigFromPage(project, String(payload.copyResponsiveFromPageUid))
      : null;

    if (sourceResponsiveConfig) {
      return buildDefaultPageContent(
        defaultWidth,
        defaultHeight,
        Boolean(sourceResponsiveConfig.responsiveEnabled),
        normalizeResponsiveProfiles(sourceResponsiveConfig.responsiveProfiles),
      );
    }

    if (inheritProjectResponsive) {
      const config = (project.config || {}) as Record<string, any>;
      return buildDefaultPageContent(
        defaultWidth,
        defaultHeight,
        Boolean(config.responsiveEnabled),
        normalizeResponsiveProfiles(config.responsiveProfiles),
      );
    }

    return buildDefaultPageContent(defaultWidth, defaultHeight, false, []);
  }

  private getComponentBaseEventTriggers(component: any) {
    const baseEvent = component?.events?.baseEvent;
    if (!baseEvent || typeof baseEvent !== 'object') {
      return [];
    }

    return Object.keys(baseEvent).map((key) => ({
      key,
      label: this.getTriggerLabel(key),
    }));
  }

  private getTriggerLabel(key: string) {
    const labels: Record<string, string> = {
      click: '单击',
      dblclick: '双击',
      mouseenter: '鼠标移入',
      mouseleave: '鼠标移出',
      change: '值变化',
    };
    return labels[key] || key;
  }

  private async savePages(
    userId: string, project: EditorProject, pages: CompatPage[], manager?: EntityManager, changes: PageChanges = {},
  ) {
    const draft = pageDraft(project, normalizePagesForSave(pages), changes);
    const receipt = await this.projectsService.commitDraftWithExpectedRevision(
      project.id, userId, project.draftRevision, draft, manager,
    );
    return receipt.draftRevision;
  }
}
