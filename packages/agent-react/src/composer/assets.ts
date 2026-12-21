import { useEffect, useState } from 'react';
import { useResource } from './useResource';
import { matchesReference, type ComposerReference } from './references';

export type AssetParams = Record<string, string | number | undefined>;
export type ReferenceAssetRequest = <T>(path: string, params: AssetParams, signal: AbortSignal) => Promise<T>;

interface ModelResource { id: string; name: string; scope: string; fileDetails?: { originalFileName?: string } }
interface ResourceFile {
    id: string;
    resourceName: string;
    originalFileName?: string;
    resourceType: string;
    scope: 'project' | 'public';
}

const fileTypes = new Map(Object.entries({ image: '图片', video: '视频', audio: '音频', font: '字体', texture: '纹理', hdr: 'HDR', geojson: 'GeoJSON', splat: '高斯泼溅' }));

function assetReference(id: string, label: string, scope: string, type: string, file?: string): ComposerReference {
    const source = scope === 'public' ? '公共资源' : '项目资源';
    return { key: `${type}:${id}`, label, detail: [type, source, file !== label ? file : undefined].filter(Boolean).join(' · '),
        text: `资源「${label}」（${source} · ${type}，资源 ID ${id}）` };
}

export function useResourceReferences(projectId: string | undefined, keyword: string, enabled: boolean, request: ReferenceAssetRequest) {
    const scope = projectId ? 'all' : 'public';
    const files = useResource('reference-files:' + (projectId || ''), async signal => {
        const rows = await request<ResourceFile[]>('/w3d-api/resources/project/' + encodeURIComponent(projectId || '__public__'), { scope }, signal);
        return rows.map(row => assetReference(row.id, row.resourceName || row.originalFileName || row.id,
            row.scope, fileTypes.get(row.resourceType.toLowerCase()) || row.resourceType, row.originalFileName));
    }, enabled, request);

    const key = JSON.stringify([projectId, keyword]);
    const [previous, setPrevious] = useState<{ key: string; page: number; items: ComposerReference[] }>();
    useEffect(() => { setPrevious(undefined); }, [key, enabled, request]);
    const loaded = previous?.key === key ? previous : undefined;
    const page = (loaded?.page ?? 0) + 1;
    const models = useResource(key + ':' + page, async signal => {
        if (keyword && page === 1) {
            await new Promise<void>(resolve => window.setTimeout(resolve, 160));
            signal.throwIfAborted();
        }
        const result = await request<{ data: ModelResource[]; totalPages: number }>('/w3d-api/models', {
            projectId, scope, page, pageSize: 20, keyword: keyword || undefined
        }, signal);
        return { items: result.data.map(model => assetReference(model.id, model.name, model.scope, '三维模型', model.fileDetails?.originalFileName)),
            hasMore: page < result.totalPages };
    }, enabled, request);

    const modelItems = [...(loaded?.items ?? []), ...(models.data?.items ?? [])];
    const actions = [
        ...(files.error ? [{ key: 'retry-files', label: '重试加载资源文件', run: files.reload }] : []),
        ...(models.error ? [{ key: 'retry-models', label: '重试加载模型', run: models.reload }] : []),
        ...(models.data?.hasMore ? [{ key: 'more-models', label: '加载更多模型', run: () => setPrevious({ key, page, items: modelItems }) }] : [])
    ];
    return { items: [...(files.data?.filter(row => matchesReference(row, keyword)) ?? []), ...modelItems], actions,
        loading: files.loading || models.loading };
}
