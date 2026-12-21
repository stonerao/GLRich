import { asRecord, type W3DProject } from '../../../core/index.js';
import { governanceState } from '../settings.js';
import { manifestSource, normalizeManifest, resolveManifestUrl, type GovernanceManifest } from './data.js';
import { loadManifest, type ManifestLoadResult } from './load.js';

export interface ManifestSourceState { status: 'idle' | 'loading' | 'loaded' | 'error'; resolvedUrl: string; cacheStatus: string; versionTag: string; fromCache: boolean; fallbackReason: string; error: string; chunks: number; resources: number }
const idle = (): ManifestSourceState => ({ status: 'idle', resolvedUrl: '', cacheStatus: 'idle', versionTag: '', fromCache: false, fallbackReason: '', error: '', chunks: 0, resources: 0 });
export function createManifestSourceRuntime(host: { project(): W3DProject }, fetchManifest = loadManifest) {
    const listeners = new Set<() => void>();
    let state = idle(), observed = false, lastRaw: unknown, lastKey = '', effective: GovernanceManifest | undefined, disposed = false;
    let pending: { controller: AbortController; done: Promise<void> } | undefined;
    const publish = (next: ManifestSourceState) => { state = next; for (const listener of listeners) listener(); };
    const accept = (result: ManifestLoadResult) => { effective = result.manifest; publish({ status: 'loaded', resolvedUrl: result.resolvedUrl, cacheStatus: result.cacheStatus, versionTag: result.manifest.source.versionTag, fromCache: result.fromCache, fallbackReason: result.fallbackReason, error: '', chunks: result.manifest.chunks.length, resources: result.manifest.chunks.reduce((sum, chunk) => sum + chunk.resources.length, 0) }); };
    return {
        sync(): Promise<void> {
            if (disposed) return Promise.resolve();
            const project = host.project(), raw = governanceState(project).manifest, source = manifestSource(asRecord(raw).source), apiBaseUrl = String(project.apiBaseUrl || ''), resolvedUrl = resolveManifestUrl(source, apiBaseUrl);
            const key = JSON.stringify([source.mode, resolvedUrl, source.autoReload, source.cacheEnabled, source.preferCacheOnError]);
            if (observed && raw === lastRaw && key === lastKey) return pending?.done || Promise.resolve();
            const changedSource = observed && key !== lastKey;
            pending?.controller.abort(); pending = undefined; effective = undefined;
            const first = !observed; observed = true; lastRaw = raw; lastKey = key;
            // 同址作者清单更新优先；自动结果仅投影到此场景，不进入作者历史或只读文档。
            if (source.mode !== 'url' || !source.url || (!changedSource && normalizeManifest(raw).chunks.length > 0 && (!first || !source.autoReload))) { publish(idle()); return Promise.resolve(); }
            const operation = { controller: new AbortController(), done: Promise.resolve() }; pending = operation;
            publish({ ...idle(), status: 'loading', resolvedUrl });
            operation.done = (async () => {
                try {
                    const result = await fetchManifest(source, apiBaseUrl, { signal: operation.controller.signal });
                    if (!disposed && pending === operation && !operation.controller.signal.aborted) accept(result);
                } catch (reason) {
                    if (!disposed && pending === operation && !operation.controller.signal.aborted) publish({ ...idle(), status: 'error', resolvedUrl, error: reason instanceof Error ? reason.message : '清单自动加载失败' });
                } finally { if (pending === operation) pending = undefined; }
            })();
            return operation.done;
        },
        project(): W3DProject {
            const project = host.project();
            return effective && governanceState(project).manifest === lastRaw ? { ...project, ui: { ...asRecord(project.ui), largeSceneGovernance: { ...governanceState(project), manifest: effective } } } : project;
        },
        getSnapshot: () => state,
        subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
        dispose() { disposed = true; pending?.controller.abort(); pending = undefined; effective = undefined; publish(idle()); listeners.clear(); }
    };
}
