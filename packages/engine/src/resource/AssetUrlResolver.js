import { readModelBlob } from './readModelBytes.js';

let nextIdentity = 0;

/** 每个场景独立持有；授权地址只驻留内存，工程始终保存 stable URL。 */
export class AssetUrlResolver {
    /**
     * @param {{resolveAccess?: (url: string, options: {signal: AbortSignal}) => Promise<{url: string, expiresAt: string | number, modelHash?: string}>, isManaged?: (url: string) => boolean, validateContext?: () => void, contextKey?: string, baseUrl?: string, modelCacheAccount?: string}} options
     */
    constructor({ resolveAccess, isManaged, validateContext, contextKey = '', baseUrl, modelCacheAccount = '' } = {}) {
        this.resolveAccess = resolveAccess;
        this.isManaged = isManaged || (() => false);
        this.validateContext = validateContext;
        this.baseUrl = baseUrl || globalThis.location?.href || 'http://glrich-runtime.local/';
        this.modelCacheAccount = modelCacheAccount;
        this.contextKey = `${++nextIdentity}:${contextKey}`;
        this.controller = new AbortController();
        this.grants = new Map();
        this.pending = new Map();
        this.objectUrls = new Set();
        this.children = new Set();
        this.ready = Promise.resolve();
    }

    fork() {
        this.assertActive();
        const child = new AssetUrlResolver({ resolveAccess: this.resolveAccess, isManaged: this.isManaged, validateContext: this.validateContext,
            contextKey: this.contextKey, baseUrl: this.baseUrl, modelCacheAccount: this.modelCacheAccount });
        this.children.add(child);
        child.controller.signal.addEventListener('abort', () => this.children.delete(child), { once: true });
        return child;
    }

    assertActive() {
        this.validateContext?.();
        this.controller.signal.throwIfAborted();
    }

    cacheKey(url) {
        return `${this.contextKey}:${url}`;
    }

    dependencyUrl(uri, parent) {
        // 相对依赖基于永久入口路径解析；入口自己的 query 保留，绝不传播它的授权参数。
        return new URL(uri, new URL(parent, this.baseUrl)).href;
    }

    async resolve(url, { force = false } = {}) {
        this.assertActive();
        if (!this.isManaged(url)) return url;
        const cached = this.grants.get(url);
        if (!force && cached && cached.expiresAt > Date.now() + 30000) return cached.url;
        if (!force && this.pending.has(url)) return this.pending.get(url);
        const task = (async () => {
            const grant = await this.resolveAccess(url, { signal: this.controller.signal });
            this.assertActive();
            const expiresAt = typeof grant.expiresAt === 'number' ? grant.expiresAt : Date.parse(grant.expiresAt);
            if (!grant.url || !Number.isFinite(expiresAt) || expiresAt <= Date.now()) throw new Error('资源授权已过期');
            this.grants.set(url, { url: grant.url, expiresAt, modelHash: grant.modelHash });
            return grant.url;
        })();
        this.pending.set(url, task);
        try { return await task; }
        finally { if (this.pending.get(url) === task) this.pending.delete(url); }
    }

    async modelCacheEntry(url, signal) {
        if (!this.modelCacheAccount) return null;
        const base = new URL(this.baseUrl), source = new URL(url, base);
        if (source.origin !== base.origin || !/^https?:$/.test(source.protocol)) return null;
        if (this.isManaged(url)) {
            // 每次读取持久缓存前重新授权，签名地址和登录令牌不进入 IndexedDB。
            await this.resolve(url, { force: true });
            const hash = this.grants.get(url)?.modelHash;
            return hash ? { key: JSON.stringify(['model', this.modelCacheAccount, source.pathname, hash]), etag: `"${hash}"`, publicAsset: false } : null;
        }
        if (source.search || source.username || source.password) return null;
        const response = await this.fetch(url, { method: 'HEAD', credentials: 'omit', cache: 'no-store', signal }).catch(() => null);
        this.assertActive();
        const etag = response?.headers.get('etag');
        if (!etag || /\b(?:no-store|private)\b/i.test(response.headers.get('cache-control') || '')) return null;
        return { key: JSON.stringify(['static-model', source.pathname, etag]), etag, publicAsset: true };
    }

    /** @param {string} url @param {RequestInit} options */
    async fetch(url, options = {}) {
        this.assertActive();
        const signal = options.signal
            ? globalThis.AbortSignal.any([options.signal, this.controller.signal])
            : this.controller.signal;
        let accessUrl = await this.resolve(url);
        let response = await fetch(accessUrl, { ...options, signal });
        if (this.isManaged(url) && [401, 403].includes(response.status)) {
            await response.body?.cancel();
            accessUrl = await this.resolve(url, { force: true });
            response = await fetch(accessUrl, { ...options, signal });
        }
        this.assertActive();
        if (!response.ok) throw new Error(`资源加载失败 (${response.status})`);
        return response;
    }

    /** @param {string} url @param {RequestInit} options @param {Function} [onProgress] */
    async objectUrl(url, options = {}, onProgress) {
        const response = await this.fetch(url, options);
        const blob = onProgress ? await readModelBlob(response, onProgress, options.signal) : await response.blob();
        this.assertActive();
        const objectUrl = URL.createObjectURL(blob);
        this.objectUrls.add(objectUrl);
        return objectUrl;
    }

    release(url) {
        if (this.objectUrls.delete(url)) URL.revokeObjectURL(url);
    }

    dispose() {
        this.controller.abort();
        for (const child of this.children) child.dispose();
        this.children.clear();
        this.grants.clear();
        this.pending.clear();
        for (const url of this.objectUrls) URL.revokeObjectURL(url);
        this.objectUrls.clear();
    }
}
