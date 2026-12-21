import { Box3, Vector3, type Object3D } from 'three';
import type { ModelLoader } from '@w3d/components/ModelLoader';
import { asRecord, readBimBinding, resolveBimIdentity, type BimBinding, type BimElement, type BimIdentity, type BimTarget } from '../core/index.js';
import type { AlarmSnapshot } from './alarms/runtime.js';
import { bimElementMeta, bimVisualStyle, type BimVisualStyle } from './bim/meta.js';
import { createBimMaterials, type AlarmModelStyle } from './bim/materials.js';
import { alarmSeverityPriority } from './alarms/values.js';

export interface BimRuntimeEntry { key: string; id: string; name: string; source: 'component' | 'manifest'; target: BimTarget; chunkKey: string; binding: unknown; instance: ModelLoader; pickable: boolean }
export interface BimModelState { key: string; id: string; name: string; source: 'component' | 'manifest'; target: BimTarget; chunkKey: string; sourceName: string; bindingRevision: number; elementCount: number; meshNames: string[]; pickable: boolean }
export interface BimSelection extends BimIdentity { key: string; id: string; name: string; source: 'component' | 'manifest'; chunkKey: string; element: BimElement | null; explicitElementId?: string }
export interface BimRuntimeSnapshot { querying: boolean; models: BimModelState[]; selection: BimSelection | null; runtimeRevision?: number }
export interface BimRuntimeContext { getValue(name: string): unknown; getAlarms(): AlarmSnapshot }
export interface BimHit { object: Object3D; batchId?: number; faceIndex?: number | null }
interface OwnedEntry { entry: BimRuntimeEntry; rawBinding: unknown; binding: BimBinding; revision: number; highlighted: Set<string>; materials: ReturnType<typeof createBimMaterials>; isolated: boolean; off(): void }
const identityText = (value: unknown) => value ? String(value).trim() : '';
export function bimHitIdentity(hit: BimHit): BimIdentity {
    const batches = hit.object.userData.__w3dBatchedInstanceMeta as Map<number, BimIdentity> | undefined;
    const batch = hit.batchId === undefined ? undefined : batches?.get?.(hit.batchId);
    const ranges = hit.object.userData.__w3dMergedFaceRanges as Array<BimIdentity & { faceStart: number; faceEnd: number }> | undefined;
    const faceIndex = hit.faceIndex, range = faceIndex === undefined || faceIndex === null ? undefined : ranges?.find(value => faceIndex >= value.faceStart && faceIndex <= value.faceEnd);
    const metadata = asRecord(batch || range || hit.object.userData.__w3dModelTargetMeta);
    if (batch || range || hit.object.userData.__w3dModelTargetMeta) return { meshName: identityText(metadata.meshName), nodePath: identityText(metadata.nodePath), rawName: identityText(metadata.rawName) };
    const names: string[] = []; let object: Object3D | null = hit.object, meshName = '', depth = 0;
    while (object && depth < 24) { const name = identityText(object.name); if (name) { names.unshift(name); meshName ||= name; } object = object.parent; depth++; }
    return { meshName, nodePath: names.join('/'), rawName: identityText(hit.object.name) };
}
export function createBimRuntime(entries: () => BimRuntimeEntry[], context?: BimRuntimeContext) {
    const owned = new Map<string, OwnedEntry>(), listeners = new Set<() => void>();
    let snapshot: BimRuntimeSnapshot = { querying: false, models: [], selection: null }, disposed = false, bindingRevision = 0, runtimeRevision = 0;
    const publish = (next: BimRuntimeSnapshot) => { if (JSON.stringify(next) === JSON.stringify(snapshot)) return; snapshot = next; for (const listener of listeners) listener(); };
    const selectionFor = (key: string, identity: BimIdentity, explicitElementId?: string): BimSelection => {
        const item = owned.get(key); if (!item) throw new Error('模型尚未加载或已经释放');
        const { id, name, source, chunkKey } = item.entry;
        return { ...identity, key, id, name, source, chunkKey, ...(explicitElementId ? { explicitElementId } : {}), element: explicitElementId ? item.binding.elements.find(element => element.elementId === explicitElementId) || null : resolveBimIdentity(item.binding, identity) };
    };
    const meta = (item: OwnedEntry, element: BimElement) => bimElementMeta(item.binding, element, context?.getValue(element.binding.variableName), context?.getAlarms() || { rules: [], activeAlarms: [] });
    const paint = (item: OwnedEntry) => {
        const targets = new Map<string, { style: BimVisualStyle; priority: number }>();
        if (context) for (const element of item.binding.elements) { const status = meta(item, element), style = bimVisualStyle(status); if (style) for (const name of element.meshNames) if (!targets.has(name) || status.priority > targets.get(name)!.priority) targets.set(name, { style, priority: status.priority }); }
        const actions = new Map<string, AlarmModelStyle>();
        if (item.entry.source === 'component') for (const alarm of [...context?.getAlarms().activeAlarms || []].sort((a, b) => alarmSeverityPriority(b.severity) - alarmSeverityPriority(a.severity))) for (const action of alarm.actionsSnapshot || []) if (action.type === 'highlight-model' && action.componentId === item.entry.id && action.meshName && !actions.has(action.meshName)) actions.set(action.meshName, { color: action.color!, intensity: action.intensity!, blink: action.blink === true });
        item.materials.apply(new Map([...targets].map(([name, target]) => [name, target.style])), item.highlighted, actions);
    };
    const restore = (item: OwnedEntry) => {
        const meshes = item.entry.instance.getMeshListSnapshot();
        if (item.isolated && meshes.length) item.entry.instance.showAllMeshes();
        item.highlighted.clear(); item.isolated = false; paint(item);
    };
    const disposeOwned = (item: OwnedEntry) => { if (item.isolated && item.entry.instance.getMeshListSnapshot().length) item.entry.instance.showAllMeshes(); item.materials.dispose(); item.highlighted.clear(); item.off(); };
    const targets = (key: string, ids: string[]) => {
        const item = owned.get(key); if (!item || disposed) throw new Error('模型尚未加载或已经释放');
        const selected = new Set(ids), names = [...new Set(item.binding.elements.filter(element => selected.has(element.elementId)).flatMap(element => element.meshNames))].filter(name => item.entry.instance.getMeshByName(name));
        if (!names.length) throw new Error('当前目标没有可操作的 Mesh');
        return { item, names };
    };
    const sync = () => {
        if (disposed) return;
        const current = entries(), instances = new Map(current.map(entry => [entry.key, entry.instance]));
        for (const [key, item] of owned) if (instances.get(key) !== item.entry.instance) { disposeOwned(item); owned.delete(key); }
        for (const entry of current) {
            const item = owned.get(entry.key);
            if (item) { if (item.rawBinding !== entry.binding) { item.binding = readBimBinding(entry.binding); item.rawBinding = entry.binding; item.revision = ++bindingRevision; } item.entry = entry; continue; }
            const instance = entry.instance; instance.on('loadComplete', sync); instance.on('loadError', sync);
            owned.set(entry.key, { entry, rawBinding: entry.binding, binding: readBimBinding(entry.binding), revision: ++bindingRevision, highlighted: new Set(), materials: createBimMaterials(instance), isolated: false, off() { instance.off('loadComplete', sync); instance.off('loadError', sync); } });
        }
        for (const item of owned.values()) paint(item);
        const models = [...owned.values()].map(({ entry, binding, revision }): BimModelState => ({ key: entry.key, id: entry.id, name: entry.name, source: entry.source, target: entry.target, chunkKey: entry.chunkKey, pickable: entry.pickable, sourceName: binding.sourceName, bindingRevision: revision, elementCount: binding.elements.length, meshNames: entry.instance.getMeshListSnapshot().map(mesh => mesh.name).filter(Boolean) }));
        const selection = snapshot.selection && owned.has(snapshot.selection.key) ? selectionFor(snapshot.selection.key, snapshot.selection, snapshot.selection.explicitElementId) : null;
        publish({ ...snapshot, models, selection, ...(context ? { runtimeRevision } : {}) });
    };
    return {
        sync,
        refreshRuntime() { if (!disposed) { runtimeRevision++; sync(); } },
        pulse(now: number) { if (!disposed) for (const item of owned.values()) item.materials.pulse(now); },
        suspendModel(key: string) { owned.get(key)?.materials.dispose(); },
        getSnapshot: () => snapshot,
        getBinding: (key: string) => owned.get(key)?.binding || null,
        getElementMeta(key: string, id: string) { const item = owned.get(key), element = item?.binding.elements.find(element => element.elementId === id); return item && element ? meta(item, element) : null; },
        getMaterialStats() { const stats = [...owned.values()].map(item => item.materials.stats()); return { meshes: stats.reduce((sum, item) => sum + item.meshes, 0), materials: stats.reduce((sum, item) => sum + item.materials, 0) }; },
        subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
        select(key: string, identity: BimIdentity) { if (disposed) throw new Error('BIM 场景已释放'); const selection = selectionFor(key, identity); publish({ ...snapshot, selection }); return selection; },
        selectComponent(id: string | null) { if (disposed) return; const item = [...owned.values()].find(item => item.entry.source === 'component' && item.entry.id === id); publish({ ...snapshot, selection: item ? selectionFor(item.entry.key, { meshName: '', nodePath: '' }) : null }); },
        selectElement(key: string, elementId: string) {
            const element = owned.get(key)?.binding.elements.find(item => item.elementId === elementId);
            if (!element || disposed) throw new Error('BIM 构件已移除');
            const selection = selectionFor(key, { meshName: element.meshNames[0] || '', nodePath: element.nodePath }, elementId); publish({ ...snapshot, selection }); return selection;
        },
        highlightElements(key: string, ids: string[]) { const { item, names } = targets(key, ids); for (const name of names) item.highlighted.add(name); paint(item); return names.length; },
        isolateElements(key: string, ids: string[]) { const { item, names } = targets(key, ids); item.entry.instance.isolateMesh(names); item.isolated = true; return names.length; },
        restoreElements(key: string) { const item = owned.get(key); if (item) restore(item); },
        elementBounds(key: string, ids: string[]) { const { item, names } = targets(key, ids), box = new Box3(); for (const name of names) box.expandByObject(item.entry.instance.getMeshByName(name)!); if (box.isEmpty()) throw new Error('当前目标没有可定位的 Mesh'); return { center: box.getCenter(new Vector3()).toArray(), size: box.getSize(new Vector3()).toArray() }; },
        startQuery() { if (!disposed) publish({ ...snapshot, querying: true }); },
        stopQuery() { publish({ ...snapshot, querying: false }); },
        pick(hit: BimHit): BimSelection | null {
            if (disposed || !snapshot.querying) return null;
            let object: Object3D | null = hit.object;
            while (object) { if (!object.visible || object.userData.__editorIgnoreRaycast) return null; object = object.parent; }
            for (const { entry } of owned.values()) {
                if (!entry.pickable) continue;
                object = hit.object;
                while (object) {
                    if (object === entry.instance.componentScene) { const selection = selectionFor(entry.key, bimHitIdentity(hit)); publish({ ...snapshot, selection }); return selection; }
                    object = object.parent;
                }
            }
            return null;
        },
        dispose() { disposed = true; for (const item of owned.values()) disposeOwned(item); owned.clear(); publish({ querying: false, models: [], selection: null }); listeners.clear(); }
    };
}
