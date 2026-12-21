import { record, type DataRecord } from '@w3d/screen-core';
import { dedupeLayerVisibilityItems, normalizeLayerVisibilitySync, normalizeSceneComponentInfo, shouldShowForDisplayLayer, type W3DLayerVisibilityItem } from './layer-visibility';

interface SceneTarget { id: string; stableIds: Set<string>; type: string; keys: Set<string> }

const text = (value: unknown) => typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '';

function sceneTarget(value: unknown): SceneTarget {
    const component = record(value), config = record(component.config), info = normalizeSceneComponentInfo(component);
    const rawId = text(component.id), savedId = /^\d+$/.test(rawId) ? '' : rawId;
    return {
        id: info?.componentId || '',
        stableIds: new Set([savedId, component.componentId, component.configId, config.id].map(text).filter(Boolean)),
        type: text(component.componentType || component.type || config.type || component.className),
        keys: new Set([savedId, component.componentId, component.name, component.componentName, component.configId, component.configName, config.id, config.name].map(text).filter(Boolean))
    };
}

function layerVisibility(targets: SceneTarget[], items: W3DLayerVisibilityItem[], displayLayer: unknown, allowTypeFallback: boolean) {
    const visible = targets.map(() => true), targetCounts = new Map<string, number>(), itemCounts = new Map<string, number>();
    for (const target of targets) if (target.type) targetCounts.set(target.type, (targetCounts.get(target.type) || 0) + 1);
    for (const item of items) if (item.componentType) itemCounts.set(item.componentType, (itemCounts.get(item.componentType) || 0) + 1);
    for (const item of items) {
        let matched = targets.flatMap((target, index) => target.keys.has(item.componentId) || Boolean(item.componentName && target.keys.has(item.componentName)) ? [index] : []);
        if (matched.length && item.componentType) {
            const typed = matched.filter(index => targets[index].type === item.componentType);
            if (typed.length) matched = typed;
        } else if (!matched.length && allowTypeFallback && item.componentType && targetCounts.get(item.componentType) === 1 && itemCounts.get(item.componentType) === 1) {
            matched = targets.flatMap((target, index) => target.type === item.componentType ? [index] : []);
        }
        for (const index of matched) visible[index] = shouldShowForDisplayLayer(item.layer, displayLayer);
    }
    return visible;
}

function mergeSceneTargets(saved: SceneTarget[], runtime: SceneTarget[]) {
    const targets = saved.map(target => ({ ...target, keys: new Set(target.keys), stableIds: new Set(target.stableIds) })), paired = new Set<number>();
    let unknown = false;
    for (const target of runtime) {
        const available = saved.flatMap((_, index) => paired.has(index) ? [] : [index]);
        const exact = available.filter(index => [...target.stableIds].some(id => saved[index].stableIds.has(id)));
        const named = exact.length ? exact : available.filter(index => {
            const candidate = saved[index];
            if (target.stableIds.size && candidate.stableIds.size) return false;
            if (target.type && candidate.type && target.type !== candidate.type) return false;
            return [...target.keys].some(key => candidate.keys.has(key));
        });
        if (named.length === 1) {
            const index = named[0], current = targets[index]; paired.add(index);
            targets[index] = { ...current, type: target.type || current.type, keys: new Set([...current.keys, ...target.keys]), stableIds: new Set([...current.stableIds, ...target.stableIds]) };
            if (!targets[index].type) unknown = true;
        } else {
            targets.push(target); if (!target.type) unknown = true;
        }
    }
    return { targets, unknown };
}

export function projectSceneLayerVisibility(project: DataRecord, value: unknown, displayLayer: unknown, runtimeCatalog: readonly unknown[] | null = []) {
    const sync = normalizeLayerVisibilitySync(value), components = Array.isArray(project.components) ? project.components : [], items = dedupeLayerVisibilityItems(sync.items);
    const { targets, unknown } = mergeSceneTargets(components.map(sceneTarget), (runtimeCatalog || []).map(sceneTarget));
    const visible = sync.enabled ? layerVisibility(targets, items, displayLayer, runtimeCatalog !== null && !unknown) : targets.map(() => true);
    const byId = new Map<string, boolean | null>();
    targets.forEach((target, index) => {
        for (const id of new Set([target.id, ...target.stableIds])) {
            if (!id) continue;
            if (!byId.has(id)) byId.set(id, visible[index]);
            else if (byId.get(id) !== visible[index]) byId.set(id, null);
        }
    });
    const filter = (component: DataRecord) => {
        if (component.previewVisible === false) return false;
        if (!sync.enabled || !items.length) return true;
        const target = sceneTarget(component);
        if (target.id && byId.has(target.id)) return byId.get(target.id) !== false;
        // 运行时新增组件可以按明确标识匹配；未知组件集合无法证明类型唯一。
        return layerVisibility([...targets, target], items, displayLayer, false).at(-1) !== false;
    };
    if (!sync.enabled || !Array.isArray(project.components)) return { project, filter };
    return { project: { ...project, components: components.map((raw, index) => visible[index] ? record(raw) : { ...record(raw), visible: false, previewVisible: false }) }, filter };
}

export function projectSceneLayers(project: DataRecord, value: unknown, displayLayer: unknown): DataRecord {
    return projectSceneLayerVisibility(project, value, displayLayer).project;
}
