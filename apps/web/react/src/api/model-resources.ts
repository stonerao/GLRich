import { requestData, requestEnvelope } from './client';
import type { MediaTarget } from './media';

export interface ModelResource {
    id: string;
    name: string;
    scope: 'public' | 'project';
    projectId: string;
    modelFiles?: string[];
    thumbnails?: string[];
    fileSize?: number;
    fileType?: string;
    fileDetails?: { originalFileName?: string; [key: string]: unknown };
}
export interface ModelCapabilities {
    canWrite: boolean;
    maxFileSize: number;
    maxThumbnailSize: number;
    principalId: string;
    scope: 'public' | 'project';
    projectId: string;
    projectName: string;
}
export interface ModelResourcePage { records: ModelResource[]; total: number; pages: number }
export interface ModelUploadResult { status: 'missing' | 'processing' | 'error' | 'complete' | 'retryable'; model: ModelResource | null }

export async function listModelResources(target: MediaTarget, keyword: string, page: number, size: number, signal: AbortSignal): Promise<ModelResourcePage> {
    const result = await requestEnvelope<ModelResource[]>('/w3d-api/models', {
        baseURL: '', params: { ...target, keyword: keyword || undefined, page, pageSize: size }, signal
    });
    return { records: result.data || [], total: Number(result.total) || 0, pages: Number(result.totalPages) || 0 };
}
export const modelCapabilities = (target: MediaTarget, signal: AbortSignal) =>
    requestData<ModelCapabilities>('/w3d-api/models/capabilities', { baseURL: '', params: target, signal });
export const modelUploadResult = (id: string, signal: AbortSignal) =>
    requestData<ModelUploadResult>('/w3d-api/models/uploads/' + encodeURIComponent(id), { baseURL: '', signal });
export function uploadModelResource(target: MediaTarget, file: File, name: string, clientUploadId?: string, options: {
    path?: string; metadata?: Record<string, unknown>; thumbnail?: Blob | null; signal?: AbortSignal;
} = {}) {
    const data = new FormData();
    data.append('scope', target.scope);
    if (target.projectId) data.append('projectId', target.projectId);
    data.append('name', name);
    data.append('path', options.path || '3D资源/用户上传');
    data.append('file', file);
    if (clientUploadId) data.append('clientUploadId', clientUploadId);
    if (options.metadata) data.append('fileDetails', JSON.stringify(options.metadata));
    if (options.thumbnail) data.append('thumbnail', options.thumbnail, options.thumbnail.type === 'image/png' ? 'thumbnail.png' : 'thumbnail.jpg');
    return requestData<ModelResource>('/w3d-api/models/upload', { baseURL: '', method: 'POST', data, timeout: 0, signal: options.signal });
}
export const renameModelResource = (target: MediaTarget, id: string, name: string) =>
    requestData<ModelResource>('/w3d-api/models/' + encodeURIComponent(id) + '/rename', { baseURL: '', method: 'PATCH', params: target, data: { name } });
export const deleteModelResource = (target: MediaTarget, id: string) =>
    requestData<void>('/w3d-api/models/' + encodeURIComponent(id), { baseURL: '', method: 'DELETE', params: target });
