import type { AssetHost, AssetRecord } from '@w3d/contracts';
import { readToken, requestData, requestEnvelope } from './client';
import { assetIdentityChanged } from './assets/owner';

interface ModelRecord {
    id: string; name: string; modelFiles?: string[]; files?: string[]; url?: string;
    thumbnails?: string[]; fileSize?: number; fileType?: string; fileDetails?: { fileType?: string };
    projectId?: string; scope?: string; createdAt?: string;
}
interface ResourceRecord {
    id: string | number; resourceName?: string; originalFileName?: string; fileUrl?: string;
    fileSize?: number; thumbnailUrl?: string; thumbnail?: string; projectId?: string; scope?: string; createdAt?: string;
}
const extension = (value: string) => value.split('?')[0].split('#')[0].split('.').pop()?.toLowerCase() || '';
export function createW3DAssetHost(projectId: string): AssetHost {
    const kinds = new Map<string, 'model' | 'resource'>();
    const actor = readToken();
    const key = (id: string | number) => typeof id + ':' + String(id);
    const assertProject = (requested: string) => { if (requested !== projectId) throw new Error('资源请求不属于当前项目'); if (readToken() !== actor) throw new Error(assetIdentityChanged); };
    const binary = async (file: { type: string; arrayBuffer(): Promise<ArrayBuffer> }) => file instanceof Blob ? file : new Blob([await file.arrayBuffer()], { type: file.type });
    return {
        async list(query) {
            assertProject(query.projectId);
            if (query.category === 'model') {
                const result = await requestEnvelope<ModelRecord[]>('/w3d-api/models', { baseURL: '',
                    params: { projectId, scope: query.scope, page: query.page, pageSize: query.pageSize, keyword: query.keyword || undefined, path: query.path || undefined } });
                assertProject(query.projectId);
                const data: AssetRecord[] = (result.data || []).map(item => {
                    kinds.set(key(item.id), 'model');
                    const url = item.modelFiles?.[0] || item.files?.[0] || item.url || '';
                    return { id: item.id, name: item.name, fileName: item.name, url, category: 'model',
                        type: String(item.fileDetails?.fileType || item.fileType || extension(url)).toLowerCase(),
                        thumbnail: item.thumbnails?.[0], size: item.fileSize === undefined ? undefined : Number(item.fileSize), createdAt: item.createdAt ? new Date(item.createdAt).getTime() : undefined,
                        metadata: { projectId: item.projectId, scope: item.scope, fileDetails: item.fileDetails } };
                });
                return { data, total: typeof result.total === 'number' ? result.total : data.length,
                    page: typeof result.page === 'number' ? result.page : query.page,
                    totalPages: typeof result.totalPages === 'number' ? result.totalPages : 1 };
            }
            const category = query.category === 'image' ? 'texture' : query.category;
            if (!['texture', 'hdr', 'geojson', 'splat'].includes(category)) throw new Error('不支持的资源分类：' + category);
            const records = await requestData<ResourceRecord[]>('/w3d-api/resources/project/' + encodeURIComponent(projectId), {
                baseURL: '', params: { resourceType: category, scope: query.scope }
            });
            assertProject(query.projectId);
            const keyword = (query.keyword || '').trim().toLowerCase();
            const matches = records.filter(item => !keyword || ((item.resourceName || '') + ' ' + (item.originalFileName || '')).toLowerCase().includes(keyword));
            const data = matches.slice((query.page - 1) * query.pageSize, query.page * query.pageSize).map((item): AssetRecord => ({
                id: item.id, resourceId: item.id, name: item.resourceName || item.originalFileName || String(item.id),
                fileName: item.originalFileName, url: item.fileUrl || '', category, type: extension(item.originalFileName || item.fileUrl || ''), size: item.fileSize === undefined ? undefined : Number(item.fileSize), createdAt: item.createdAt ? new Date(item.createdAt).getTime() : undefined,
                thumbnail: item.thumbnailUrl || item.thumbnail || (category === 'texture' ? item.fileUrl : undefined), metadata: { projectId: item.projectId, scope: item.scope }
            }));
            data.forEach(item => kinds.set(key(item.id), 'resource'));
            return { data, total: matches.length, page: query.page, totalPages: Math.ceil(matches.length / query.pageSize) };
        },
        async capabilities(query) {
            assertProject(query.projectId);
            const category = query.category === 'model' ? 'models' : 'resources';
            const result = await requestData<{ canWrite: boolean; maxFileSize?: number }>('/w3d-api/' + category + '/capabilities', {
                baseURL: '', params: { projectId, scope: query.scope }
            });
            assertProject(query.projectId);
            return result;
        },
        async upload(input) {
            assertProject(input.projectId);
            const model = input.category === 'model', form = new FormData();
            form.append('projectId', projectId); form.append('scope', input.scope === 'public' ? 'public' : 'project');
            form.append(model ? 'name' : 'resourceName', input.name);
            form.append('file', await binary(input.file), input.file.name);
            if (input.thumbnail) form.append('thumbnail', await binary(input.thumbnail), 'thumbnail.jpg');
            assertProject(input.projectId);
            if (model) { form.append('path', input.path || '3D资源/用户上传'); if (input.modelInfo) form.append('fileDetails', JSON.stringify(input.modelInfo)); }
            else form.append('resourceType', input.category === 'image' ? 'texture' : input.category);
            const result = await requestData('/w3d-api/' + (model ? 'models' : 'resources') + '/upload', { baseURL: '', method: 'POST', data: form, timeout: 0 });
            assertProject(input.projectId);
            return result;
        },
        async remove(input) {
            assertProject(input.projectId);
            const result = await requestData('/w3d-api/' + (input.kind === 'model' ? 'models' : 'resources') + '/' + encodeURIComponent(input.id), {
                baseURL: '', method: 'DELETE', params: { projectId, scope: input.scope }
            });
            assertProject(input.projectId);
            kinds.delete(key(input.id)); return result;
        },
        async rename(input) {
            assertProject(input.projectId); const kind = kinds.get(key(input.id));
            if (!kind) throw new Error('请先加载资源列表再重命名');
            const result = await requestData('/w3d-api/' + (kind === 'model' ? 'models' : 'resources') + '/' + encodeURIComponent(input.id) + '/rename', {
                baseURL: '', method: 'PATCH', params: { projectId, scope: input.scope }, data: kind === 'model' ? { name: input.name } : { resourceName: input.name }
            });
            assertProject(input.projectId);
            return result;
        }
    };
}
