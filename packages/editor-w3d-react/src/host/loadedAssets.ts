import type { AssetHost, AssetPage, AssetScope } from '@w3d/contracts';

export interface LoadedAssetState {
    projectId: string; host: AssetHost; componentId?: string; field: string; category: string; scope: AssetScope; keyword: string; path?: string;
    page: number; pageSize: number; status: 'loading' | 'ready' | 'error'; result?: AssetPage; error?: string;
}
export interface LoadedAssetSource { getSnapshot(): LoadedAssetState | null; subscribe(listener: () => void): () => void }
export function createLoadedAssetStore() {
    let state: LoadedAssetState | null = null, owner: object | null = null, disposed = false;
    const listeners = new Set<() => void>(), publish = () => { for (const listener of listeners) listener(); };
    return {
        getSnapshot: () => state,
        subscribe(listener: () => void) { if (!disposed) listeners.add(listener); return () => { listeners.delete(listener); }; },
        update(token: object, value: LoadedAssetState) { if (!disposed) { owner = token; state = value; publish(); } },
        clear(token: object) { if (owner === token) { owner = null; state = null; publish(); } },
        reset() { owner = null; state = null; publish(); },
        dispose() { disposed = true; owner = null; state = null; publish(); listeners.clear(); }
    };
}
export type LoadedAssetStore = ReturnType<typeof createLoadedAssetStore>;

/** 订阅实际选择器；合并 layout effect 的清理/重挂通知，避免 StrictMode 的瞬时空状态误判关闭。 */
export function waitLoadedAsset<T>(source: LoadedAssetSource, pick: (state: LoadedAssetState | null) => T | null, timeoutMs: number, signal: AbortSignal, check: () => void): Promise<T | null> {
    return new Promise((resolve, reject) => {
        let settled = false, queued = false;
        let timer: ReturnType<typeof setTimeout> | undefined, unsubscribe = () => {};
        const finish = (value: T | null, error?: unknown) => { if (settled) return; settled = true; if (timer !== undefined) clearTimeout(timer); unsubscribe(); signal.removeEventListener('abort', abort); if (error !== undefined) reject(error); else resolve(value); };
        const inspect = () => { queued = false; if (settled) return; try { signal.throwIfAborted(); check(); const value = pick(source.getSnapshot()); if (value !== null) finish(value); } catch (error) { finish(null, error); } };
        const abort = () => finish(null, signal.reason);
        unsubscribe = source.subscribe(() => { if (!queued) { queued = true; queueMicrotask(inspect); } });
        signal.addEventListener('abort', abort, { once: true });
        inspect();
        if (!settled) { if (timeoutMs > 0) timer = setTimeout(() => { try { signal.throwIfAborted(); check(); finish(null); } catch (error) { finish(null, error); } }, timeoutMs); else finish(null); }
    });
}
