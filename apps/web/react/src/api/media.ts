import { requestData } from './client';

export interface MediaRecord {
    id: string;
    resourceName: string;
    originalName: string;
    fileType: string;
    url: string;
    thumbnailUrl?: string;
    projectId: string;
    scope?: 'public' | 'project';
    resourceType: 'IMAGE' | 'VIDEO';
    builtinCategory?: string;
    fileSize: number;
    tags?: string;
    description?: string;
    mediaMeta?: { width?: number; height?: number; duration?: number; [key: string]: unknown };
    useCount: number;
    createTime: string;
    updateTime: string;
}
export type MediaType = MediaRecord['resourceType'];
export interface MediaTarget {
    scope: 'public' | 'project';
    projectId?: string;
}
export interface MediaQuota {
    canWrite: boolean;
    usedBytes: number;
    reservedBytes: number;
    remainingBytes: number;
    limitBytes: number;
    byType: Array<{ type: string; bytes: number }>;
    uploadLimits: { image: number; video: number };
}
export const loadMediaQuota = (projectId: string, signal: AbortSignal) =>
    requestData<MediaQuota>('/media/resource/library', { params: { projectId }, signal });

export interface MediaPage {
    records: MediaRecord[];
    current: number;
    size: number;
    total: number;
    pages: number;
}
export function listMedia(
    params: {
        projectId?: string;
        scope: 'public' | 'project';
        resourceType: 'IMAGE' | 'VIDEO';
        builtinCategory?: string;
        keyword?: string;
        page: number;
        size: number;
    },
    signal: AbortSignal
) {
    return requestData<MediaPage>('/media/resource/list', { params, signal });
}
export function uploadMedia(
    file: File,
    target: MediaTarget & { resourceType: MediaType; tags: string; description: string }
) {
    const data = new FormData();
    data.append('file', file);
    data.append('scope', target.scope);
    if (target.projectId) data.append('projectId', target.projectId);
    data.append('resourceType', target.resourceType);
    data.append('tags', target.tags);
    data.append('description', target.description);
    return requestData<MediaRecord>('/media/resource/upload', { method: 'POST', data, timeout: 0 });
}
export const renameMedia = (resource: MediaRecord, resourceName: string) =>
    requestData<MediaRecord>('/media/resource/rename/' + encodeURIComponent(resource.id), {
        method: 'POST',
        params: { projectId: resource.projectId, scope: resource.scope },
        data: { resourceName }
    });
export const deleteMedia = (resource: MediaRecord) =>
    requestData<void>('/media/resource/delete/' + encodeURIComponent(resource.id), {
        method: 'POST',
        params: { projectId: resource.projectId, scope: resource.scope }
    });
