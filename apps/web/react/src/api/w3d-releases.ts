import type { W3DRelease, W3DReleaseHost, W3DReleaseProject } from '@w3d/editor-w3d-react';
import { readToken, requestData } from './client';
import type { PageFolder, ProjectPage } from './projects';

export interface ScreenRelease {
    id: string;
    projectId: string;
    pageFolders?: PageFolder[] | null;
    pages: ProjectReleasePage[];
}

export interface ProjectReleasePage extends ProjectPage {
    releaseId: string;
    projectId: string;
    sourcePageId: string;
    contentJson: string;
    width: number;
    height: number;
}

export const fetchProjectReleasePages = (releaseId: string, signal?: AbortSignal) =>
    requestData<ProjectReleasePage[]>('/project-release/pages', { params: { releaseId }, signal });

export async function fetchScreenRelease(projectId: string, releaseId: string, signal: AbortSignal): Promise<ScreenRelease> {
    const release = await requestData<Omit<ScreenRelease, 'pages'> & { pages?: ProjectReleasePage[] }>(
        '/project-release/detail', { params: { projectId, releaseId, view: 'screen' }, signal });
    if (release.id !== releaseId || release.projectId !== projectId) throw Error('发布版本不属于当前项目');
    // 旧后端的版本详情只包含版本信息，页面仍由独立接口返回。
    const pages = release.pages ?? await fetchProjectReleasePages(releaseId, signal);
    return { id: release.id, projectId: release.projectId, pageFolders: release.pageFolders, pages };
}

export function createW3DReleaseHost(reload: W3DReleaseHost['reload']): W3DReleaseHost {
    const actor = readToken();
    const request = async <T>(path: string, options: Parameters<typeof requestData>[1]) => {
        if (!actor || readToken() !== actor) throw Error('登录身份已变化，请重新打开版本管理');
        const result = await requestData<T>(path, { ...options, headers: { Authorization: 'Bearer ' + actor } });
        if (readToken() !== actor) throw Error('登录身份已变化，请切回原账号核对版本');
        return result;
    };
    return {
        project: (projectId, signal) => request<W3DReleaseProject>('/w3d-api/projects/' + encodeURIComponent(projectId), { baseURL: '', signal }),
        list: (projectId, signal) => request<W3DRelease[]>('/project-release/list', { params: { projectId }, signal }),
        create: (data, signal) => request<W3DRelease>('/project-release/create', { method: 'POST', data, signal }),
        publish: (data, signal) => request('/project-release/publish', { method: 'POST', data, signal }),
        restore: (data, signal) => request('/project-release/restore-draft', { method: 'POST', data, signal }),
        reload
    };
}
