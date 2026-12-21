import { AssetUrlResolver } from '@w3d/engine/asset-url-resolver';
interface ApiEnvelope<T> { success?: boolean; data?: T; message?: string }

export interface AssetIdentity { shareCode?: string; shareToken?: string; pageUid?: string; contextKey?: string; releaseId?: string; readOnlySnapshot?: boolean; modelCacheAccount?: string }
// 同名字体按资源 ID 隔离，显示名称与工程里的 fontFamily 保持原样。
export const assetFontFamily = (id: string) => JSON.stringify('w3d-resource-font-' + id);
function isolateFontFamily(rules: CSSRuleList, family: string): number {
    let count = 0;
    for (const rule of Array.from(rules)) {
        if (rule.type === CSSRule.FONT_FACE_RULE) { (rule as CSSFontFaceRule).style.setProperty('font-family', family); count++; }
        else if ('cssRules' in rule) count += isolateFontFamily((rule as CSSGroupingRule).cssRules, family);
    }
    return count;
}
interface AccessGrant { url: string; expiresAt: string | number; reference?: { kind: string; sha256?: string } }
interface FontEntry { users: number; ready: Promise<void>; dispose: () => void }

export function createPageAssetScope({ identity = {}, apiBaseUrl = '', fontCssMap = {}, getToken }: {
    identity?: AssetIdentity; apiBaseUrl?: string; fontCssMap?: Record<string, string>; getToken: () => string;
}) {
    const baseUrl = window.location.href, origin = window.location.origin;
    const native = apiBaseUrl ? new URL(apiBaseUrl, baseUrl) : null, nativeBase = native?.href.replace(/\/+$/, '') || '';
    const nativePrefix = native?.pathname.replace(/\/+$/, '') || '';
    const servicePrefix = nativePrefix.endsWith('/api') ? nativePrefix.slice(0, -4) : nativePrefix;
    const endpoint = (path: string) => native && servicePrefix && path.startsWith(servicePrefix + '/') ? native.origin + path : (native ? native.origin + servicePrefix : '') + path;
    const initialToken = identity.shareCode ? '' : getToken();
    const modelCacheAccount = initialToken && !native ? identity.modelCacheAccount : undefined;
    const headers = () => {
        const value = new Headers();
        if (identity.shareCode) { if (identity.shareToken) value.set('X-Share-Token', identity.shareToken); }
        else {
            if (getToken() !== initialToken) { resolver.dispose(); throw Error('资源访问身份已变化，请重新加载页面'); }
            if (initialToken) value.set('Authorization', 'Bearer ' + initialToken);
        }
        return value;
    };
    const managed = (url: string) => {
        let parsed: URL;
        try { parsed = new URL(url, baseUrl); } catch { return null; }
        if (native && parsed.origin === native.origin && servicePrefix && parsed.pathname.startsWith(servicePrefix + '/')) parsed.pathname = parsed.pathname.slice(servicePrefix.length);
        else if (parsed.origin !== origin && (!native || parsed.origin !== native.origin)) return null;
        return /^\/(?:models\/[^/]+\/|w3d-api\/resources\/|assets\/[^/]+\/[^/]+s\/|media\/(?:resource|font)\/)/.test(parsed.pathname) ? parsed : null;
    };
    const resolver = new AssetUrlResolver({ baseUrl, modelCacheAccount, contextKey: identity.contextKey || (identity.shareCode ? 'share:' + identity.shareCode : 'user'),
        isManaged: (url: string) => Boolean(managed(url)),
        validateContext: () => { if (!identity.shareCode && getToken() !== initialToken) { resolver.dispose(); throw Error('资源访问身份已变化，请重新加载页面'); } },
        resolveAccess: async (url: string, { signal }: { signal: AbortSignal }) => {
            const parsed = managed(url);
            if (!parsed) throw Error('不是当前平台资源地址');
            const params = new URLSearchParams(), model = /^\/models\/([^/]+)\/(?:versions\/([^/]+)\/)?(.+)$/.exec(parsed.pathname);
            let path = '/w3d-api/resources/resolve-access';
            if (model) { path = '/models/' + model[1] + '/access'; params.set('filename', decodeURIComponent(model[3])); if (model[2]) params.set('version', decodeURIComponent(model[2])); }
            else params.set('url', parsed.pathname);
            if (identity.shareCode) params.set('shareCode', identity.shareCode);
            const response = await fetch(endpoint(path) + '?' + params, { headers: headers(), signal, cache: 'no-store' });
            const body = await response.json() as ApiEnvelope<AccessGrant>;
            if (!response.ok || body.success === false) throw Error(body.message || '资源授权失败 (' + response.status + ')');
            const grant = (body.data || body) as AccessGrant;
            const accessUrl = new URL(nativeBase && grant.url.startsWith('/') ? endpoint(grant.url) : grant.url, baseUrl);
            for (const [key, value] of parsed.searchParams) if (!['accessToken', 'shareCode', 'shareToken', 'token'].includes(key)) accessUrl.searchParams.append(key, value);
            const hash = grant.reference?.sha256;
            return { ...grant, url: accessUrl.href, modelHash: model && grant.reference?.kind === 'model' && hash && /^[a-f0-9]{64}$/i.test(hash) ? hash : undefined };
        }
    });
    const fonts = new Map<string, FontEntry>();
    const acquireFont = (id: string, revision = 0) => {
        const key = JSON.stringify([id, revision]);
        let entry = fonts.get(key);
        if (!entry) {
            const child = resolver.fork(), style = document.createElement('style'); style.dataset.assetFont = id;
            child.controller.signal.addEventListener('abort', () => style.remove(), { once: true });
            const next: FontEntry = { users: 0, ready: Promise.resolve(), dispose: () => { style.remove(); child.dispose(); } };
            next.ready = (async () => {
                let css = fontCssMap[id];
                if (!css) {
                    const params = new URLSearchParams(); if (identity.shareCode) params.set('shareCode', identity.shareCode);
                    const response = await fetch(endpoint('/w3d-api/resources/fonts/' + encodeURIComponent(id) + '/css') + '?' + params, { headers: headers(), signal: child.controller.signal, cache: 'no-store' });
                    const body = await response.json() as ApiEnvelope<{ css: string }>;
                    if (!response.ok || body.success === false) throw Error(body.message || '字体授权失败');
                    css = ((body.data || body) as { css: string }).css;
                    const replacements = new Map<string, string>();
                    await Promise.all([...css.matchAll(/url\(\s*(['"]?)(.*?)\1\s*\)/g)].map(async match => { replacements.set(match[0], `url('${await child.objectUrl(match[2])}')`); }));
                    css = css.replace(/url\(\s*(['"]?)(.*?)\1\s*\)/g, value => replacements.get(value) || value);
                }
                child.assertActive(); style.textContent = css; document.head.append(style);
                if (!style.sheet || !isolateFontFamily(style.sheet.cssRules, assetFontFamily(id))) throw Error('字体资源没有可用的字型声明');
                const loaded = await document.fonts.load('16px ' + assetFontFamily(id));
                child.assertActive();
                if (!loaded.length) throw Error('字体文件未能加载');
            })().catch(reason => { next.dispose(); throw reason; });
            entry = next; fonts.set(key, entry);
        }
        entry.users++; const owned = entry; let released = false;
        return { ready: owned.ready, release: () => { if (released) return; released = true; owned.users--; if (!owned.users) { owned.dispose(); if (fonts.get(key) === owned) fonts.delete(key); } } };
    };
    return { resolver, modelCacheEnabled: Boolean(modelCacheAccount), acquireFont, dispose: () => { for (const entry of fonts.values()) entry.dispose(); fonts.clear(); resolver.dispose(); } };
}
export type PageAssetScope = ReturnType<typeof createPageAssetScope>;
