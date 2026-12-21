import { asRecord } from '../../../core/index.js';
import { manifestSource, normalizeManifest, resolveManifestUrl, type GovernanceManifest } from './data.js';

export interface ManifestLoadResult { resolvedUrl: string; manifest: GovernanceManifest; fromCache: boolean; cacheStatus: string; fallbackReason: string }
export const manifestCacheKey = (url: string) => 'w3d_large_scene_manifest_cache:' + url.trim();
const storage = () => { try { return typeof localStorage === 'undefined' ? null : localStorage; } catch { return null; } };
function cachedManifest(url: string) { try { return asRecord(JSON.parse(storage()?.getItem(manifestCacheKey(url)) || 'null')); } catch { return {}; } }
function cacheManifest(url: string, manifest: GovernanceManifest) { try { storage()?.setItem(manifestCacheKey(url), JSON.stringify({ cachedAt: new Date().toISOString(), manifest })); } catch { /* 缓存不可写时，保留本次网络结果。 */ } }
export async function loadManifest(value: unknown, apiBaseUrl = '', { forceRefresh = false, signal }: { forceRefresh?: boolean; signal?: AbortSignal } = {}): Promise<ManifestLoadResult> {
    const source = manifestSource(value);
    if (source.mode !== 'url' || !source.url) throw new Error('请先配置 manifest URL');
    const resolvedUrl = resolveManifestUrl(source, apiBaseUrl), cached = source.cacheEnabled ? cachedManifest(resolvedUrl) : {}, validators = manifestSource(asRecord(cached.manifest).source), headers: Record<string, string> = { Accept: 'application/json' };
    if (!forceRefresh && cached.manifest && validators.etag) headers['If-None-Match'] = validators.etag;
    if (!forceRefresh && cached.manifest && validators.lastModified) headers['If-Modified-Since'] = validators.lastModified;
    try {
        const response = await fetch(resolvedUrl, { method: 'GET', headers, signal });
        signal?.throwIfAborted();
        if (response.status === 304 && cached.manifest) return { resolvedUrl, manifest: normalizeManifest({ ...asRecord(cached.manifest), source: { ...validators, ...source, versionTag: validators.versionTag, cacheStatus: forceRefresh ? 'forced-network' : 'revalidated', cachedAt: cached.cachedAt || validators.cachedAt, etag: response.headers.get('etag') || validators.etag, lastModified: response.headers.get('last-modified') || validators.lastModified } }), fromCache: true, cacheStatus: forceRefresh ? 'forced-network' : 'revalidated', fallbackReason: '' };
        if (!response.ok) throw new Error(`请求失败: ${response.status}`);
        const payload = asRecord(await response.json()); signal?.throwIfAborted();
        const manifest = normalizeManifest({ ...payload, source: { ...source, versionTag: String(payload.versionTag || payload.revision || response.headers.get('x-manifest-version') || validators.versionTag).trim(), etag: response.headers.get('etag')?.trim() || validators.etag, lastModified: response.headers.get('last-modified')?.trim() || validators.lastModified, cachedAt: new Date().toISOString(), cacheStatus: forceRefresh ? 'forced-network' : 'network' } });
        if (source.cacheEnabled) cacheManifest(resolvedUrl, manifest);
        return { resolvedUrl, manifest, fromCache: false, cacheStatus: manifest.source.cacheStatus, fallbackReason: '' };
    } catch (reason) {
        signal?.throwIfAborted();
        if (source.preferCacheOnError && cached.manifest) return { resolvedUrl, manifest: normalizeManifest({ ...asRecord(cached.manifest), source: { ...validators, ...source, versionTag: validators.versionTag, etag: validators.etag, lastModified: validators.lastModified, cacheStatus: 'fallback', cachedAt: cached.cachedAt || validators.cachedAt } }), fromCache: true, cacheStatus: 'fallback', fallbackReason: reason instanceof Error ? reason.message : '请求失败' };
        throw reason;
    }
}
