import { requestData } from './client';
import type { ProjectShareDTO, ProjectShareVO, ShareRouteNavConfig } from './types/share';
import type { W3DRelease } from '@w3d/editor-w3d-react';
import type { ShareLinkVO } from './types/shareLink';

export type ManagedProjectShare = ProjectShareVO & { canManage: boolean; createdBy: string; sourceProjectDeleted?: boolean };
export type { ShareRouteNavConfig };
export type { ShareLinkVO };
export const fetchProjectShares = (projectId: string, signal?: AbortSignal) =>
    requestData<ManagedProjectShare[]>('/project-share-v2/list', { params: projectId ? { projectId } : {}, signal });
export const fetchShareReleases = (projectId: string, signal?: AbortSignal) =>
    requestData<W3DRelease[]>('/project-release/list', { params: { projectId }, signal });
export const createProjectShare = (data: ProjectShareDTO) =>
    requestData<ManagedProjectShare>('/project-share-v2/create', { method: 'POST', data });
export const updateProjectShare = (data: ProjectShareDTO) =>
    requestData<ManagedProjectShare>('/project-share-v2/update', { method: 'POST', data });
export const deleteProjectShare = (id: string) => requestData('/project-share-v2/delete', { method: 'POST', params: { id } });
export const setProjectShareStatus = (id: string, status: number) =>
    requestData('/project-share-v2/status', { method: 'POST', params: { id, status } });

export interface ShareLinkInput {
    shareId: string;
    linkType: 'PROJECT' | 'PAGE';
    targetPageUid?: string;
    code?: string;
    expireTime: number | null;
    maxVisitCount: number | null;
}
export const fetchShareLinks = (shareId: string, signal?: AbortSignal) =>
    requestData<ShareLinkVO[]>('/project-share-link/list', { params: { shareId }, signal });
export const createShareLink = (data: ShareLinkInput) => requestData<ShareLinkVO>('/project-share-link/create', { method: 'POST', data });
export const updateShareLink = (data: Omit<ShareLinkInput, 'shareId' | 'code'> & { id: string }) =>
    requestData('/project-share-link/update', { method: 'POST', data });
export const deleteShareLink = (id: string) => requestData('/project-share-link/delete', { method: 'POST', params: { id } });
export const setShareLinkStatus = (id: string, status: number) =>
    requestData('/project-share-link/status', { method: 'POST', params: { id, status } });
