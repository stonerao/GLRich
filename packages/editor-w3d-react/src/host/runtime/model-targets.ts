import type { CliRuntimeModelTargetItem, CliRuntimeModelTargetQuery, CliRuntimeModelTargetResult } from '@w3d/contracts/schemas';
import { asRecord } from '../../core/index.js';
import type { W3DRuntime } from '../../runtime/scene.js';
import { requirePreviewScene } from './camera.js';

function selector(value: unknown, limit: number) {
    return typeof value === 'string' && value.length > 0 && value.length <= limit ? value : null;
}

export function readPreviewModelTargets(runtime: W3DRuntime, query: CliRuntimeModelTargetQuery): CliRuntimeModelTargetResult {
    const scene = requirePreviewScene(runtime);
    const candidates = scene.componentManager.getAll().filter(instance => asRecord(instance.config).id === query.componentId);
    const model = candidates.length === 1 ? asRecord(candidates[0]) : {};
    const { getMeshListSnapshot, getModelTargetMeta } = model;
    if (typeof getMeshListSnapshot !== 'function' || typeof getModelTargetMeta !== 'function' ||
        !model.model || model.isLoading || model.loadError) return { ok: false };

    const snapshot: unknown = Reflect.apply(getMeshListSnapshot, model, []);
    if (!Array.isArray(snapshot)) return { ok: false };
    const targets: CliRuntimeModelTargetItem[] = [];
    const nameCounts = new Map<string, number>(), pathCounts = new Map<string, number>();
    for (const object of snapshot) {
        const meta = asRecord(Reflect.apply(getModelTargetMeta, model, [object]));
        const meshName = selector(typeof meta.meshName === 'string' ? meta.meshName.trim() : meta.meshName, 512);
        const nodePath = selector(meta.nodePath, 1024);
        if (!meshName && !nodePath) continue;
        if (meshName) nameCounts.set(meshName, (nameCounts.get(meshName) || 0) + 1);
        if (nodePath) pathCounts.set(nodePath, (pathCounts.get(nodePath) || 0) + 1);
        targets.push({
            name: typeof meta.rawName === 'string' ? meta.rawName.slice(0, 512) : '',
            meshName, nodePath, pathStable: Boolean(nodePath && meta.pathStable === true),
            nameMatches: 0, pathMatches: 0,
        });
    }
    if (snapshot.length && !targets.length) return { ok: false };
    const keyword = query.match?.toLowerCase();
    const matches = keyword ? targets.filter(item =>
        [item.name, item.meshName, item.nodePath].some(value => value?.toLowerCase().includes(keyword))) : targets;
    const items = matches.slice(query.offset, query.offset + query.limit).map(item => ({
        ...item, nameMatches: item.meshName ? nameCounts.get(item.meshName)! : 0,
        pathMatches: item.nodePath ? pathCounts.get(item.nodePath)! : 0,
    }));
    return { ok: true, total: matches.length, items };
}
