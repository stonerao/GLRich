import { asRecord, type W3DProject } from '../../../core/index.js';
import { governanceDimensions, governanceSettings, governanceState } from '../settings.js';
import { ModelMeasurements } from '../measurements.js';
import { componentStreamKey, manifestStreamChunks, type StreamChunk, type StreamResource } from './projection.js';
import { addResidentStats, chunkTarget, emptyResidentStats, fitsResidentBudget, type ResidentStats } from './plan.js';

export interface StreamResourceDetails { vertices: number; meshCount: number; activeMeshCount: number; boundsMaxDim: number; center: number[]; visible: boolean }
export interface StreamResourceState { key: string; id: string; source: 'manifest' | 'component'; name: string; organization: StreamResource['organization']; details: StreamResourceDetails; distance: number | null; center: number[]; state: 'unloaded' | 'loading' | 'loaded' | 'unloading' | 'error'; error: string; stats: ResidentStats }
export interface ManifestChunkState { key: string; distance: number | null; targetActive: boolean; targetResident: boolean; prefetched: boolean; pinned: boolean; manuallyActivated: boolean; selected: boolean; referenced: boolean; budgetBlocked: boolean; loadedCount: number; loadingCount: number; totalCount: number; resources: StreamResourceState[] }
interface OwnedResource<T> { id: string; resource: StreamResource; signature: string; state: StreamResourceState['state']; error: string; stats: ResidentStats; details?: StreamResourceDetails; handle?: T }
interface ChunkOperation<T> { controller: AbortController; entries: OwnedResource<T>[] }
export interface ManifestStreamHost<T> {
    project(): W3DProject;
    chunks?(measurements: ModelMeasurements): StreamChunk[];
    camera(): number[] | null;
    load(id: string, resource: StreamResource, signal: AbortSignal): Promise<T>;
    adopt?(resource: StreamResource): T | undefined;
    ready?(handle: T): boolean;
    update?(handle: T, resource: StreamResource): void;
    transfer?(handle: T): boolean;
    release(handle: T): void | Promise<void>;
    visible(handle: T, value: boolean): void;
    stats(handle: T, measurements: ModelMeasurements): ResidentStats;
    describe?(handle: T, measurements: ModelMeasurements): StreamResourceDetails;
    changed?(measurements: ModelMeasurements): void;
    onError?(message: string): void;
}
export function createManifestStreaming<T>(host: ManifestStreamHost<T>) {
    const entries = new Map<string, OwnedResource<T>>(), running = new Map<string, ChunkOperation<T>>(), listeners = new Set<() => void>(), manual = new Set<string>(), previousActive = new Map<string, boolean>();
    const visibility = new Map<string, boolean>();
    const retiring = new Map<string, { stats: ResidentStats; work: Promise<void> }>();
    const operations = new Set<Promise<void>>();
    let disposal: Promise<void> | undefined;
    const signature = (resource: StreamResource) => {
        if (resource.component) return JSON.stringify([resource.runtimeId, resource.component.name, resource.component.type, resource.component.config.url]);
        const { bimBinding: _bimBinding, ...configuration } = resource;
        return JSON.stringify(configuration);
    };
    let snapshot: Record<string, ManifestChunkState> = {}, disposed = false, started = false, timer: ReturnType<typeof setInterval> | undefined, delay = 0;
    const componentResources = new Map<string, StreamResourceState>();
    let published = '{}';
    const publish = (next: Record<string, ManifestChunkState>, measurements: ModelMeasurements) => {
        const signature = JSON.stringify(next);
        if (signature === published) return false;
        published = signature;
        snapshot = next;
        componentResources.clear();
        for (const chunk of Object.values(next)) for (const resource of chunk.resources) {
            if (resource.source === 'component') componentResources.set(resource.id, resource);
        }
        for (const listener of listeners) listener();
        host.changed?.(measurements);
        return true;
    };
    const releaseFailed = (entry: OwnedResource<T>, reason: unknown) => {
        const message = reason instanceof Error ? reason.message : '分片释放失败';
        const current = entries.get(entry.id);
        if (current) { current.state = 'error'; current.error = message; }
        host.onError?.(`${entry.resource.name} 释放失败：${message}`);
    };
    const release = (entry: OwnedResource<T>, measurements = new ModelMeasurements()) => {
        if (entry.handle === undefined) {
            if (entry.state !== 'error' && !retiring.has(entry.id)) entry.state = 'unloaded';
            return;
        }
        const handle = entry.handle;
        entry.stats = host.stats(handle, measurements); entry.details = host.describe?.(handle, measurements);
        entry.handle = undefined;
        try {
            const result = host.release(handle);
            if (!result || typeof result.then !== 'function') { if (entry.state !== 'error') entry.state = 'unloaded'; return; }
            entry.state = 'unloading';
            const work = result.then(() => {
                const current = entries.get(entry.id);
                if (current?.state === 'unloading') current.state = 'unloaded';
            }, reason => releaseFailed(entry, reason)).finally(() => { retiring.delete(entry.id); refresh(); });
            retiring.set(entry.id, { stats: { ...entry.stats }, work });
        } catch (reason) {
            releaseFailed(entry, reason);
        }
    };
    const refresh = (measurements = new ModelMeasurements()) => {
        if (!started || disposed) return false;
        const project = host.project(), state = governanceState(project), settings = governanceSettings(state.settings), chunks = host.chunks?.(measurements) || manifestStreamChunks(project), camera = host.camera(), groups = asRecord(state.groupActivation), pinned = Array.isArray(state.pinnedChunks) ? state.pinnedChunks : [], wanted = new Map<string, StreamResource>();
        for (const chunk of chunks) for (const resource of chunk.resources) wanted.set(resource.runtimeKey, resource);
        for (const [id, entry] of entries) if (!wanted.has(id) || signature(wanted.get(id)!) !== entry.signature) {
            if (!wanted.has(id) && entry.resource.component) { entry.handle ??= host.adopt?.(entry.resource); if (entry.handle !== undefined && host.transfer?.(entry.handle)) entry.handle = undefined; }
            for (const job of running.values()) if (job.entries.includes(entry)) job.controller.abort(); release(entry, measurements); entries.delete(id); visibility.delete(id);
        }
        for (const [id, resource] of wanted) {
            const existing = entries.get(id);
            if (existing) { existing.resource = resource; if (existing.handle !== undefined) host.update?.(existing.handle, resource); continue; }
            const handle = retiring.has(id) ? undefined : host.adopt?.(resource);
            entries.set(id, { id, resource, signature: signature(resource), handle, state: retiring.has(id) ? 'unloading' : handle !== undefined && (host.ready?.(handle) ?? true) ? 'loaded' : 'unloaded', error: '', stats: handle !== undefined ? host.stats(handle, measurements) : { triangles: resource.stats.triangles, resources: 1, geometries: resource.stats.geometries, textures: resource.stats.textures } });
        }
        for (const key of previousActive.keys()) if (!chunks.some(chunk => chunk.key === key)) { previousActive.delete(key); manual.delete(key); running.get(key)?.controller.abort(); }
        const plans = chunks.map(chunk => {
            const distance = camera ? Math.hypot(...chunk.center.map((value, index) => value - camera[index])) : null, target = chunkTarget(chunk, distance, settings, previousActive.get(chunk.key), pinned.includes(chunk.key), manual.has(chunk.key), chunk.selected || chunk.referenced), members = chunk.resources.map(resource => entries.get(resource.runtimeKey)!).filter(Boolean);
            previousActive.set(chunk.key, target.active);
            if (!target.resident) { running.get(chunk.key)?.controller.abort(); for (const entry of members) release(entry, measurements); }
            for (const entry of members) { visibility.set(entry.id, target.active && entry.state === 'loaded'); if (entry.handle !== undefined) host.visible(entry.handle, target.active && entry.state === 'loaded' && !governanceDimensions.some(dimension => entry.resource.organization[dimension] && asRecord(groups[dimension])[entry.resource.organization[dimension]] === false)); }
            return { chunk, distance, target, members, pinned: pinned.includes(chunk.key), manual: manual.has(chunk.key), blocked: false };
        });
        const usage = emptyResidentStats();
        for (const entry of entries.values()) if (entry.handle !== undefined) { entry.stats = host.stats(entry.handle, measurements); entry.details = host.describe?.(entry.handle, measurements); addResidentStats(usage, entry.stats); }
        for (const pending of retiring.values()) addResidentStats(usage, pending.stats);
        for (const job of running.values()) for (const entry of job.entries) if (entry.handle === undefined && entry.state !== 'error' && !retiring.has(entry.id)) addResidentStats(usage, entry.stats);
        let slots = Math.max(0, settings.chunkStreaming.maxConcurrentLoads - running.size);
        for (const plan of [...plans].sort((a, b) => a.target.priority - b.target.priority || a.chunk.key.localeCompare(b.chunk.key, 'zh-CN'))) {
            const unloaded = plan.members.filter(entry => entry.state === 'unloaded' && !retiring.has(entry.id));
            if (plan.chunk.referenced) unloaded.sort((a, b) => Number(b.resource.componentType === 'ModelLoader') - Number(a.resource.componentType === 'ModelLoader'));
            if (!plan.target.resident || !unloaded.length || running.has(plan.chunk.key) || slots <= 0) continue;
            const stats = emptyResidentStats(); for (const entry of unloaded) addResidentStats(stats, entry.stats);
            if (!plan.target.active && !fitsResidentBudget(settings, usage, stats)) { plan.blocked = true; continue; }
            const operation = { controller: new AbortController(), entries: unloaded }; running.set(plan.chunk.key, operation); slots--; addResidentStats(usage, stats);
            const work = (async () => {
                for (const entry of unloaded) {
                    if (disposed || operation.controller.signal.aborted) break;
                    entry.state = 'loading'; queueMicrotask(refresh);
                    try {
                        const handle = await host.load(entry.resource.runtimeId, entry.resource, operation.controller.signal);
                        if (disposed || operation.controller.signal.aborted || entries.get(entry.id) !== entry) { await host.release(handle); continue; }
                        entry.handle = handle; entry.stats = host.stats(handle, new ModelMeasurements()); entry.state = 'loaded'; entry.error = '';
                    } catch (reason) { if (entries.get(entry.id) === entry) { entry.state = operation.controller.signal.aborted ? 'unloaded' : 'error'; entry.error = operation.controller.signal.aborted ? '' : reason instanceof Error ? reason.message : '分片加载失败'; } }
                }
            })().finally(() => { operations.delete(work); if (running.get(plan.chunk.key) === operation) running.delete(plan.chunk.key); refresh(); });
            operations.add(work);
        }
        const next: Record<string, ManifestChunkState> = {};
        for (const plan of plans) next[plan.chunk.key] = { key: plan.chunk.key, distance: plan.distance, targetActive: plan.target.active, targetResident: plan.target.resident, prefetched: plan.target.resident && !plan.target.active, pinned: plan.pinned, manuallyActivated: plan.manual, selected: plan.chunk.selected, referenced: plan.chunk.referenced, budgetBlocked: plan.blocked, loadedCount: plan.members.filter(entry => entry.state === 'loaded').length, loadingCount: plan.members.filter(entry => entry.state === 'loading').length, totalCount: plan.members.length, resources: plan.members.map(entry => ({ key: entry.id, id: entry.resource.runtimeId, source: entry.resource.component ? 'component' : 'manifest', name: entry.resource.name, distance: camera ? Math.hypot(...(entry.details?.center || entry.resource.center).map((value, index) => value - camera[index])) : null, organization: { ...entry.resource.organization }, details: { vertices: entry.resource.stats.vertices, meshCount: entry.resource.stats.meshCount, boundsMaxDim: entry.resource.stats.boundsMaxDim, center: [...entry.resource.center], ...entry.details, visible: entry.state === 'loaded' && entry.details?.visible === true, activeMeshCount: entry.state === 'loaded' ? entry.details?.activeMeshCount || 0 : 0 }, center: [...entry.resource.center], state: entry.state, error: entry.error, stats: { ...entry.stats } })) };
        const changed = publish(next, measurements);
        const nextDelay = Math.max(400, settings.autoRefreshMs);
        if (timer && (!plans.length || nextDelay !== delay)) { clearInterval(timer); timer = undefined; }
        if (!timer && plans.length) { delay = nextDelay; timer = setInterval(refresh, delay); }
        return changed;
    };
    const waitFor = (signal: AbortSignal, predicate: (chunk: ManifestChunkState) => boolean): Promise<void> => {
        return new Promise((resolve, reject) => {
            const done = (reason?: unknown) => { listeners.delete(check); signal.removeEventListener('abort', cancel); if (reason) reject(reason); else resolve(); }, cancel = () => done(signal.reason || new DOMException('分片等待已取消', 'AbortError'));
            const check = () => { if (disposed) { done(new DOMException('场景已释放', 'AbortError')); return; } const active = Object.values(snapshot).filter(predicate), failed = active.flatMap(chunk => chunk.resources).find(resource => resource.state === 'error'); if (failed) done(new Error(failed.error)); else if (active.every(chunk => chunk.loadedCount === chunk.totalCount)) done(); };
            listeners.add(check); signal.addEventListener('abort', cancel, { once: true }); if (signal.aborted) cancel(); else check();
        });
    };
    return {
        getSnapshot: () => snapshot,
        manages: (id: string) => entries.has(componentStreamKey(id)),
        isVisible: (id: string) => visibility.get(componentStreamKey(id)) ?? true,
        getResource: (id: string) => componentResources.get(id),
        subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
        sync() { started = true; refresh(); }, refresh,
        refreshCamera(measurements: ModelMeasurements) { return Boolean(timer) && refresh(measurements); },
        pause() { started = false; if (timer) clearInterval(timer); timer = undefined; },
        setManualActive(key: string, value: boolean) { if (value) manual.add(key); else manual.delete(key); refresh(); },
        retry(key: string) { for (const entry of entries.values()) if (snapshot[key]?.resources.some(resource => resource.key === entry.id) && entry.state === 'error') { entry.state = 'unloaded'; entry.error = ''; } refresh(); },
        waitForActive: (signal: AbortSignal) => waitFor(signal, chunk => chunk.targetActive),
        waitForReferences: (signal: AbortSignal) => waitFor(signal, chunk => chunk.referenced),
        dispose() {
            if (disposal) return disposal;
            disposed = true;
            if (timer) clearInterval(timer);
            timer = undefined;
            for (const operation of running.values()) operation.controller.abort();
            for (const entry of entries.values()) release(entry);
            entries.clear(); running.clear(); visibility.clear(); manual.clear(); previousActive.clear(); componentResources.clear(); snapshot = {}; published = '{}';
            for (const listener of listeners) listener();
            listeners.clear();
            disposal = Promise.allSettled([...operations, ...[...retiring.values()].map(entry => entry.work)]).then(() => undefined);
            return disposal;
        }
    };
}
