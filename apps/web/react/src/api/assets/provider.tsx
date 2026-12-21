import { createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useState, type ReactNode } from 'react';
import { standaloneExportPayload } from '../../runtime/export-payload';
import { assetFontFamily, createPageAssetScope, type AssetIdentity, type PageAssetScope } from './access';

// 授权和下载共用一个并发名额，给同源的页面目录、编辑锁请求留出连接。
function createAssetQueue() {
    const waiting: Array<() => void> = [];
    let active = 0;
    return async (load: () => Promise<string>) => {
        if (active < 4) active++;
        else await new Promise<void>(resume => waiting.push(resume));
        try {
            return await load();
        } finally {
            const next = waiting.shift();
            if (next) next();
            else active--;
        }
    };
}

type CanvasAssets = PageAssetScope & { enqueue: ReturnType<typeof createAssetQueue> };
const AssetContext = createContext<CanvasAssets | null>(null);
export const usePageAssetScope = () => useContext(AssetContext);
export function PageAssetProvider({ children, identity }: { children: ReactNode; identity?: AssetIdentity }) {
    const id = useId(), shareCode = identity?.shareCode, shareToken = identity?.shareToken, contextKey = identity?.contextKey || id, modelCacheAccount = identity?.modelCacheAccount;
    const payload = standaloneExportPayload(), apiBaseUrl = payload?.apiBaseUrl, fontCssMap = payload?.fontCssMap;
    const [scope, setScope] = useState<CanvasAssets | null>(null);
    useLayoutEffect(() => {
        const next = createPageAssetScope({ identity: { shareCode, shareToken, contextKey, modelCacheAccount }, apiBaseUrl, fontCssMap });
        setScope({ ...next, enqueue: createAssetQueue() });
        return () => next.dispose();
    }, [shareCode, shareToken, contextKey, modelCacheAccount, apiBaseUrl, fontCssMap]);
    return <AssetContext value={scope}>{children}</AssetContext>;
}

export function useAssetUrls(sources: string[], mode: 'object' | 'access' = 'object', revision = 0) {
    const scope = useContext(AssetContext), key = JSON.stringify([sources, mode, revision]);
    const [state, setState] = useState<{ key: string; scope: PageAssetScope; urls: string[]; error: string } | null>(null);
    const initial = useMemo(() => sources.map(url => scope && (!url || !scope.resolver.isManaged(url)) ? url : ''), [scope, key]);
    useEffect(() => {
        // 来源切换后旧的 blob URL 已由上次清理释放，即使随后又切回同一地址也不能复用。
        setState(null);
        if (!scope || scope.resolver.controller.signal.aborted || !sources.some((url, i) => url && !initial[i])) return;
        const child = scope.resolver.fork();
        queueMicrotask(() => {
            if (child.controller.signal.aborted) return;
            void Promise.allSettled(sources.map((url, i) => !url || initial[i] ? url : scope.enqueue(() =>
                mode === 'object' ? child.objectUrl(url) : child.resolve(url))))
                .then(results => {
                    if (child.controller.signal.aborted) return;
                    const failed = results.find((result): result is PromiseRejectedResult => result.status === 'rejected');
                    setState({ key, scope, urls: results.map((result, i) => result.status === 'fulfilled' ? result.value : initial[i]), error: failed ? failed.reason instanceof Error ? failed.reason.message : '资源加载失败' : '' });
                });
        });
        return () => child.dispose();
    }, [scope, key, mode, initial]);
    return state?.scope === scope && state.key === key ? state : { urls: initial, error: '' };
}
export function useAssetUrl(source: string, mode: 'object' | 'access' = 'object', revision = 0) {
    const { urls, error } = useAssetUrls([source], mode, revision);
    return { url: urls[0] || '', error };
}
export function useAssetRetryUrl(source: string) {
    const scope = useContext(AssetContext);
    const refresh = useCallback(async (signal: AbortSignal) => {
        signal.throwIfAborted();
        if (!scope) throw Error('资源访问作用域已失效');
        const child = scope.resolver.fork(), abort = () => child.dispose();
        signal.addEventListener('abort', abort, { once: true });
        try { return await child.resolve(source, { force: true }); }
        finally { signal.removeEventListener('abort', abort); child.dispose(); }
    }, [scope, source]);
    return scope && source && scope.resolver.isManaged(source) ? refresh : undefined;
}
export function useAssetFontState(id: string, revision = 0) {
    const scope = useContext(AssetContext), key = JSON.stringify([id, revision]), [state, setState] = useState<{ scope: PageAssetScope; key: string; error: string; ready: boolean } | null>(null);
    useEffect(() => {
        if (!id || !scope || scope.resolver.controller.signal.aborted) return;
        setState({ scope, key, error: '', ready: false });
        let active = true; const font = scope.acquireFont(id, revision);
        void font.ready.then(() => { if (active && !scope.resolver.controller.signal.aborted) setState({ scope, key, error: '', ready: true }); }, reason => { if (active && !scope.resolver.controller.signal.aborted) setState({ scope, key, error: reason instanceof Error ? reason.message : '字体加载失败', ready: false }); });
        return () => { active = false; font.release(); };
    }, [scope, id, revision, key]);
    return { ready: !id || Boolean(state?.scope === scope && state?.key === key && state.ready), error: state?.scope === scope && state?.key === key ? state.error : '', family: id ? assetFontFamily(id) : '' };
}
export const useAssetFont = (id: string) => useAssetFontState(id).error;
