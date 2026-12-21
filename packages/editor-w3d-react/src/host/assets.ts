import type { AssetHost, AssetRecord, AssetScope } from '@w3d/contracts';
import { componentAssetPatch, componentAssetRequest, type ComponentAssetPickerParams } from '../ui/properties/assets.js';
import { fuzzyAsset, inAssetCategory } from '../ui/assets/picker.js';
import type { Config, W3DCommand, W3DProject } from '../core/index.js';
import { waitLoadedAsset, type LoadedAssetSource, type LoadedAssetState } from './loadedAssets.js';

export interface LoadedAssetSelection { source?: LoadedAssetSource; prepare?(params: ComponentAssetPickerParams): void }
export async function selectComponentAsset(project: W3DProject, componentId: string, projectId: string, input: Config, host: AssetHost, signal: AbortSignal, isCurrent: () => boolean, loaded: LoadedAssetSelection = {}) {
    if (!host.list) throw new Error('当前宿主未提供资源搜索');
    const component = project.components.find(item => item.id === componentId);
    if (!component) throw new Error('目标组件已不存在');
    if (input.projectId && input.projectId !== projectId) throw new Error('资源不属于当前项目上下文');
    const request = componentAssetRequest(project, componentId, { ...input, componentId, scope: String(input.scope || 'public'), path: input.path === undefined ? undefined : String(input.path).trim() });
    if (request.field.split('.').some(key => ['__proto__', 'prototype', 'constructor', 'id', 'name'].includes(key))) throw new Error('组件资源字段无效');
    const keyword = String(input.keyword || input.assetName || input.resourceName || '').trim(), assetId = input.assetId ?? input.resourceId;
    const name = String(input.assetName || input.resourceName || '').trim();
    const mode = String(input.assetMatch || input.matchAsset || 'first').trim();
    if (!['first', 'exact'].includes(mode)) throw new Error('无效的资源匹配方式');
    const candidates: AssetRecord[] = [], exact: AssetRecord[] = [];
    const check = () => { signal.throwIfAborted(); if (!isCurrent()) throw new Error('项目或目标组件已变化，资源选择已停止'); };
    check();
    const add = (rows: AssetRecord[], matches: AssetRecord[], exactMatches: AssetRecord[]) => {
        for (const asset of rows) {
            if (!asset.url || !inAssetCategory(asset, request.category)) continue;
            if (assetId !== undefined ? String(asset.id) !== String(assetId) && (asset.resourceId === undefined || String(asset.resourceId) !== String(assetId)) : !fuzzyAsset(asset, keyword)) continue;
            if (!matches.some(item => String(item.id) === String(asset.id))) matches.push(asset);
            if ((name || mode === 'exact' && keyword) && [asset.name, asset.fileName].some(value => value?.trim().toLowerCase() === (name || keyword).toLowerCase()) && !exactMatches.some(item => String(item.id) === String(asset.id))) exactMatches.push(asset);
        }
    };
    const choose = (matches: AssetRecord[], exactMatches: AssetRecord[]): AssetRecord | null => {
        const found = assetId !== undefined ? matches : mode === 'exact' ? exactMatches : exactMatches.length ? exactMatches : matches;
        if (found.length > 1) throw new Error('资源匹配不唯一，请指定完整名称或资源 ID：' + found.slice(0, 8).map(item => item.name).join('、'));
        return found[0] || null;
    };
    const matching = (state: LoadedAssetState | null) => Boolean(state && state.host === host && state.projectId === projectId && state.componentId === component.id && state.field === request.field && state.category.toLowerCase() === request.category.toLowerCase() && state.scope === request.scope && (state.path || '') === (request.path || '') && (!state.keyword.trim() || state.keyword.trim().toLowerCase() === keyword.toLowerCase()));
    const complete = (state: LoadedAssetState) => state.page === 1 && Boolean(state.result && (state.result.totalPages !== undefined ? state.result.totalPages <= 1 : state.result.total !== undefined ? state.result.total <= state.result.data.length : state.result.data.length < state.pageSize));
    let seen = false;
    const pickLoaded = (state: LoadedAssetState | null) => {
        if (!matching(state)) { if (seen) throw new Error('资源选择器的目标、范围或搜索条件已变化'); return null; }
        seen = true;
        if (state!.status !== 'ready' || !state!.result) return null;
        const matches: AssetRecord[] = [], exactMatches: AssetRecord[] = []; add(state!.result.data, matches, exactMatches);
        if (assetId !== undefined || complete(state!)) return choose(matches, exactMatches);
        if (exactMatches.length > 1 || !name && mode !== 'exact' && matches.length > 1) choose(matches, exactMatches);
        return null;
    };
    const fromLoaded = async (timeout: number) => {
        if (!loaded.source) return null;
        const state = loaded.source.getSnapshot();
        if (matching(state) && state?.status === 'ready' && !complete(state) && assetId === undefined) { pickLoaded(state); return null; }
        return waitLoadedAsset(loaded.source, pickLoaded, timeout, signal, check);
    };
    const prepared = (asset: AssetRecord, source: 'loaded' | 'api') => ({ command: { type: 'update_component', id: component.id, config: componentAssetPatch(component, request.field, asset) } as W3DCommand,
        asset: { id: asset.id, name: asset.name, category: asset.category, url: asset.url }, scope: request.scope, field: request.field, source });
    if (input.preferLoadedAssets === true || input.waitForLoadedAssets === true) {
        const cached = await fromLoaded(0); if (cached) return prepared(cached, 'loaded');
        if (input.waitForLoadedAssets === true && loaded.source) {
            if (!matching(loaded.source.getSnapshot())) loaded.prepare?.({ componentId: component.id, field: request.field, category: request.category, scope: request.scope, keyword, path: request.path });
            const timeout = input.loadedAssetTimeoutMs === undefined ? 3000 : Math.max(0, Math.min(Number(input.loadedAssetTimeoutMs) || 0, 10000));
            const asset = await fromLoaded(timeout); if (asset) return prepared(asset, 'loaded');
        }
    }
    const pageSize = Math.max(1, Math.min(Math.floor(Number(input.pageSize) || 50), 200));
    let page = 1;
    for (;;) {
        check();
        let result;
        try { result = await host.list({ projectId, category: request.category, scope: request.scope as AssetScope, keyword, path: request.path, page, pageSize }); }
        catch (error) { check(); const asset = await fromLoaded(500); if (asset) return prepared(asset, 'loaded'); throw error; }
        check();
        add(result.data, candidates, exact);
        if (assetId !== undefined && candidates.length === 1) break;
        const pages = result.totalPages ?? Math.ceil((result.total ?? result.data.length) / pageSize);
        if ((exact.length > 1 || mode !== 'exact' && !name && candidates.length > 1) || page >= pages) break;
        page++;
    }
    let asset = choose(candidates, exact);
    if (!asset && loaded.source) asset = await fromLoaded(500);
    if (!asset) throw new Error('没有匹配的可用资源');
    return prepared(asset, candidates.includes(asset) || exact.includes(asset) ? 'api' : 'loaded');
}
