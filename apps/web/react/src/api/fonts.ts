import { requestData } from './client';
import type { PageResult } from './projects';
export interface FontResource {
    id: string;
    fontName: string;
    fontFamily: string;
    fontWeight: string;
    fontStyle: string;
    fontCategory?: string;
    previewText?: string;
    urls?: Record<string, string>;
    cssUrl?: string;
    originalName?: string;
    tags?: string;
    description?: string;
    uploaderName?: string;
    createTime?: string;
    isPublic: number;
    isSystem: number;
    updateTime?: string;
    useCount?: number;
}
export const fetchFonts = (
    params: { keyword?: string; category?: string; current: number; size: number },
    signal?: AbortSignal
) => requestData<PageResult<FontResource>>('/media/font/list', { params, signal });
export const fetchFont = (id: string, signal?: AbortSignal) =>
    requestData<FontResource>('/media/font/' + encodeURIComponent(id), { signal });
export function uploadFont(file: File) {
    const data = new FormData();
    data.append('file', file);
    return requestData<FontResource>('/media/font/upload', { method: 'POST', data });
}
export const deleteFont = (id: string) =>
    requestData<void>('/media/font/delete/' + encodeURIComponent(id), { method: 'POST' });
