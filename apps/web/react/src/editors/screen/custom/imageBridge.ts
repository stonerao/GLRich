import { useLayoutEffect, type RefObject } from 'react';
import type { PageAssetScope } from '../../../api/assets/access';
import { standaloneExportPayload } from '../../../runtime/export-payload';

function packagedImage(url: string): boolean {
    if (!standaloneExportPayload()) return false;
    try {
        const candidate = new URL(url, window.location.href);
        const roots = [new URL('./resources/', window.location.href), new URL('/resources/', window.location.origin)];
        return roots.some(root => {
            if (candidate.origin !== root.origin || !candidate.pathname.startsWith(root.pathname)) return false;
            const name = decodeURIComponent(candidate.pathname.slice(root.pathname.length));
            return /^[a-z0-9]+-[^/\\]+$/i.test(name);
        });
    } catch { return false; }
}

function imageDataUrl(blob: Blob, signal: AbortSignal): Promise<string> {
    return new Promise((resolve, reject) => {
        const reader = new FileReader(), abort = () => reader.abort();
        const cleanup = () => signal.removeEventListener('abort', abort);
        reader.onload = () => { cleanup(); typeof reader.result === 'string' ? resolve(reader.result) : reject(Error('图片读取失败')); };
        reader.onerror = () => { cleanup(); reject(reader.error || Error('图片读取失败')); };
        reader.onabort = () => { cleanup(); reject(Error('图片读取已取消')); };
        if (signal.aborted) { reject(Error('图片读取已取消')); return; }
        signal.addEventListener('abort', abort, { once: true });
        reader.readAsDataURL(blob);
    });
}

export function useCustomImageBridge(iframe: RefObject<HTMLIFrameElement | null>, channel: string | undefined, scope: PageAssetScope | null) {
    useLayoutEffect(() => {
        if (!channel) return;
        let active = true, scopeError = '当前页面没有可用的图片资源作用域';
        let resolver: ReturnType<PageAssetScope['resolver']['fork']> | null = null;
        try { if (scope) resolver = scope.resolver.fork(); }
        catch (reason) { scopeError = reason instanceof Error ? reason.message : scopeError; }
        const receive = (event: MessageEvent) => {
            const target = iframe.current?.contentWindow, data = event.data;
            if (!target || event.source !== target || data?.channel !== channel || data?.type !== 'glrich-custom-image-request' || typeof data.requestId !== 'string' || typeof data.url !== 'string') return;
            const send = (payload: { dataUrl?: string; error?: string }) => {
                if (active && iframe.current?.contentWindow === target) target.postMessage({ type: 'glrich-custom-image-result', channel, requestId: data.requestId, ...payload }, '*');
            };
            void (async () => {
                if (!resolver) throw Error(scopeError);
                if (!resolver.isManaged(data.url) && !packagedImage(data.url)) throw Error('请选择当前平台内的图片资源');
                const response = await resolver.fetch(data.url), blob = await response.blob();
                if (!blob.type.startsWith('image/')) throw Error('所选资源不是图片');
                const dataUrl = await imageDataUrl(blob, resolver.controller.signal);
                resolver.assertActive();
                send({ dataUrl });
            })().catch(reason => send({ error: reason instanceof Error ? reason.message : '图片加载失败' }));
        };
        window.addEventListener('message', receive);
        return () => { active = false; window.removeEventListener('message', receive); resolver?.dispose(); };
    }, [iframe, channel, scope]);
}
