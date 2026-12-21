import { ApiError, readToken, requestData, requestEnvelope } from './client';
import type { PersistDocument, ProjectDataSource } from '@w3d/screen-core';

export interface Project {
    id: string;
    lockSessionSupported?: boolean;
    projectName: string;
    description?: string;
    projectType?: '2d' | '3d';
    coverImage?: string;
    status: number;
    pageCount: number;
    projectDataSources?: ProjectDataSource[];
    hasSharedComponents?: boolean;
    ownerName?: string;
    ownerUsername?: string;
    updateTime?: string;
    draftUpdatedAt?: string;
    publishTime?: string;
    draftRevision?: number;
    currentUserPermission?: 'OWNER' | 'EDIT' | 'VIEW' | 'ADMIN';
    currentPublishedReleaseId?: string | null;
    currentPublishedVersionNo?: number | null;
    hasUnpublishedChanges?: boolean;
    defaultWidth?: number;
    defaultHeight?: number;
    pages?: ProjectPage[];
    pageFolders?: PageFolder[];
}
export interface PageFolder { id: string; name: string; parentId?: string | null; order?: number }
export interface ProjectPage {
    id: string;
    sourcePageId?: string;
    pageUid: string;
    pageName: string;
    contentJson?: string;
    isHome?: number;
    draftRevision?: number;
    width?: number;
    height?: number;
    folderId?: string | null;
    parentPageUid?: string | null;
    defaultChildPageUid?: string | null;
    description?: string;
    pageCode?: string;
    sortOrder?: number;
    pageRole?: 'display' | 'control';
}
export interface PageResult<T> { records: T[]; total: number; current: number; size: number; pages: number }
export interface ProjectQuery {
    pageNum?: number;
    pageSize?: number;
    projectName?: string;
    projectType?: string;
    ownerKeyword?: string;
    status?: number;
    permission?: Project['currentUserPermission'];
}

export interface ProjectResponsiveProfile {
    key: string;
    name: string;
    width: number;
    height: number;
    previewScaleType: string;
    componentOverrides: Record<string, unknown>;
}
export interface ProjectCreateOptions {
    projectCode: string;
    description: string;
    defaultWidth: number;
    defaultHeight: number;
    responsiveEnabled: boolean;
    responsiveProfiles: ProjectResponsiveProfile[];
    createDefaultPage: boolean;
}

export const fetchProjects = (params: ProjectQuery, signal?: AbortSignal) =>
    requestData<PageResult<Project>>('/project/list', { params, signal });
export const fetchProject = (id: string, signal?: AbortSignal) =>
    requestData<Project>('/project/detail', { params: { id }, signal });
export const fetchProjectDirectory = (id: string, signal: AbortSignal) =>
    requestData<Project>('/project/detail', { params: { id, view: 'directory' }, signal });

let editorPages: { actor: string; id: string; revision: number; contents: Map<string, string | undefined> } | undefined;
function cachedEditorPages(actor: string, id: string) {
    return editorPages?.actor === actor && editorPages.id === id ? editorPages : undefined;
}

export async function fetchEditorProject(id: string, signal: AbortSignal) {
    const actor = readToken();
    const previous = cachedEditorPages(actor, id);
    const project = await requestData<Project & { pageContentsUnchanged?: boolean }>('/project/detail', {
        params: { id, knownContentRevision: previous?.revision }, signal
    });
    // 锁、权限和页面目录每次都取最新值，只有正文受草稿版本保护。
    if (previous && project.pageContentsUnchanged && project.draftRevision === previous.revision) {
        for (const page of project.pages || []) page.contentJson = previous.contents.get(page.pageUid);
    } else if (!signal.aborted && readToken() === actor && project.draftRevision !== undefined && project.pages &&
        project.draftRevision >= (cachedEditorPages(actor, id)?.revision ?? 0)) {
        editorPages = { actor, id, revision: project.draftRevision, contents: new Map(project.pages.map(page => [page.pageUid, page.contentJson])) };
    }
    return project;
}
export const fetchPage = (projectId: string, pageUid: string, signal?: AbortSignal) =>
    requestData<ProjectPage>('/project/page/detail', { params: { projectId, pageUid }, signal });
export const createProject = (data: { projectName: string; projectType: string } & Partial<ProjectCreateOptions>, requestId: string) =>
    requestData<Project>('/project/idempotent/create', { method: 'POST', headers: { 'Idempotency-Key': requestId }, data: {
        ...data, defaultWidth: data.defaultWidth ?? 1920, defaultHeight: data.defaultHeight ?? 1080, createDefaultPage: data.createDefaultPage ?? true
    } });
export const renameProject = (project: Project, projectName: string) =>
    requestEnvelope('/project/update', { method: 'POST', data: { id: project.id, projectName } });
export const copyProject = (id: string, requestId: string) =>
    requestData<string>('/project/idempotent/copy', { method: 'POST', headers: { 'Idempotency-Key': requestId }, params: { id } });
export const deleteProject = (id: string) =>
    requestEnvelope('/project/delete', { method: 'POST', params: { id } });

export interface ProjectSourceChange {
    source: ProjectDataSource;
    bindings?: Array<{ pageUid: string; componentId: string }>;
}
export const saveProjectSource = (projectId: string, expectedRevision: number, pageUid: string, lockSessionId: string | undefined, change: ProjectSourceChange) =>
    requestData<{ draftRevision: number; projectDataSources: ProjectDataSource[]; pages: Array<{ pageUid: string; contentJson: string }> }>('/project/data-sources', {
        method: 'POST', data: { projectId, expectedRevision, pageUid, lockSessionId, change }
    });

export interface PageLockStatus {
    lockStatus: number;
    lockUsername?: string;
    lockTime?: string;
    lockSessionSupported?: boolean;
}

export const fetchPageLock = (projectId: string, pageUid: string, signal?: AbortSignal) =>
    requestData<PageLockStatus>('/project/page/lockStatus', { params: { projectId, pageUid }, signal });

export const updatePageLock = (projectId: string, pageUid: string, lockSessionId: string, token: string, lockStatus: 0 | 1, force = false, renew = false) =>
    requestEnvelope('/project/page/updateLockStatus', { method: 'POST', data: { projectId, pageUid, lockStatus, force, lockSessionId, renew },
        headers: { Authorization: 'Bearer ' + token } });

export const persistPageWithLock = (lockSessionId?: string, token?: string): PersistDocument => async ({ projectId, pageUid, contentJson, expectedRevision, signal }) => {
    const actor = readToken();
    if (token !== undefined && actor !== token) throw Error('登录身份已变化，请切回原账号后保存');
    try {
        const body = await requestEnvelope<{ draftRevision: number; contentJson?: string; changedContentPageUids?: string[] }>('/project/page/save', {
            method: 'POST', data: { projectId, pageUid, contentJson, expectedRevision, lockSessionId }, signal,
            headers: token === undefined ? undefined : { Authorization: 'Bearer ' + token }
        });
        const draftRevision = body.draftRevision ?? body.data?.draftRevision;
        if (typeof draftRevision !== 'number') throw new Error('保存响应缺少工程版本，请重新加载后确认结果。');
        const changed = body.data?.changedContentPageUids;
        const cached = cachedEditorPages(actor, projectId);
        // 只有连续单页回执能推进缓存。复制索引，让在途的旧版目录仍配对原来的正文。
        if (changed?.length === 1 && changed[0] === pageUid && cached?.revision === expectedRevision &&
            draftRevision === expectedRevision + 1 && !signal.aborted && readToken() === actor) {
            const contents = new Map(cached.contents);
            contents.set(pageUid, body.data?.contentJson ?? contentJson);
            editorPages = { ...cached, revision: draftRevision, contents };
        }
        return { draftRevision, contentJson: body.data?.contentJson };
    } catch (error) {
        if (error instanceof ApiError && [0, 408, 500, 502, 503, 504].includes(error.status) && !signal?.aborted) {
            const saved = await fetchPage(projectId, pageUid, signal);
            if (saved.draftRevision === expectedRevision + 1 && saved.contentJson === contentJson) return { draftRevision: saved.draftRevision };
        }
        if (error instanceof ApiError && error.code === 'PROJECT_REVISION_CONFLICT') {
            const { RevisionConflictError } = await import('@w3d/screen-core');
            throw new RevisionConflictError(expectedRevision, error.currentRevision);
        }
        if (error instanceof ApiError && error.code === 'PAGE_LOCK_CONFLICT') {
            const { PageLockConflictError } = await import('@w3d/screen-core');
            throw new PageLockConflictError(lockSessionId ? undefined : '目标页面正在其他会话中编辑，未执行本次保存。');
        }
        throw error;
    }
};
export const persistPage: PersistDocument = persistPageWithLock();
