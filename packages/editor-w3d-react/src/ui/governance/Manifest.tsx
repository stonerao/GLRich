import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Button, Checkbox, FieldRow, Input, Select, Textarea } from '@w3d/ui';
import { asRecord, type Config, type W3DSession } from '../../core/index.js';
import { governanceState } from '../../runtime/governance/settings.js';
import { manifestExample, manifestSource, normalizeManifest, resolveManifestUrl, stringifyManifest } from '../../runtime/governance/manifest/data.js';
import { loadManifest, type ManifestLoadResult } from '../../runtime/governance/manifest/load.js';
import type { W3DRuntime } from '../../runtime/scene.js';

interface PendingLoad { controller: AbortController; baseline: unknown }
export function GovernanceManifest({ session, runtime }: { session: W3DSession; runtime: W3DRuntime | null }) {
    const sourceRuntime = runtime?.getManifestSource(), subscribe = useCallback((listener: () => void) => sourceRuntime?.subscribe(listener) || (() => {}), [sourceRuntime]), sourceState = useSyncExternalStore(subscribe, () => sourceRuntime?.getSnapshot());
    const snapshot = useSyncExternalStore(session.subscribe, session.getSnapshot), raw = governanceState(snapshot.document).manifest, manifest = normalizeManifest(raw), source = manifest.source;
    const [draft, setDraft] = useState(() => stringifyManifest(raw)), [baseline, setBaseline] = useState(raw), [error, setError] = useState(''), [notice, setNotice] = useState(''), [loading, setLoading] = useState(false), [result, setResult] = useState<ManifestLoadResult | null>(null);
    const pending = useRef<PendingLoad | null>(null), mounted = useRef(false);
    useEffect(() => { mounted.current = true; return () => { mounted.current = false; pending.current?.controller.abort(); pending.current = null; }; }, []);
    useEffect(() => { if (pending.current && pending.current.baseline !== raw) { pending.current.controller.abort(); pending.current = null; setLoading(false); setNotice('清单已改变，旧拉取已取消'); } }, [raw]);
    const current = () => governanceState(session.getSnapshot().document).manifest;
    const replace = (value: Config) => { session.execute({ type: 'update_governance_manifest', manifest: value }); const next = current(); setBaseline(next); setDraft(stringifyManifest(next)); };
    const run = (action: () => void) => { try { action(); setError(''); } catch (reason) { setError(reason instanceof Error ? reason.message : '清单操作失败'); } };
    const changeSource = (patch: Config) => run(() => { const value = normalizeManifest(current()), nextSource = manifestSource({ ...value.source, ...patch }), apiBaseUrl = String(session.getSnapshot().document.apiBaseUrl || ''); if (resolveManifestUrl(value.source, apiBaseUrl) !== resolveManifestUrl(nextSource, apiBaseUrl)) Object.assign(nextSource, { versionTag: '', etag: '', lastModified: '', cachedAt: '', cacheStatus: 'idle' }); replace({ ...value, source: nextSource }); setResult(null); });
    const fetchSource = async (forceRefresh: boolean) => {
        const operation = { controller: new AbortController(), baseline: current() }; pending.current = operation; setLoading(true); setError(''); setNotice('');
        try {
            const project = session.getSnapshot().document, response = await loadManifest(asRecord(operation.baseline).source, String(project.apiBaseUrl || ''), { forceRefresh, signal: operation.controller.signal });
            if (!mounted.current || pending.current !== operation) return;
            if (current() !== operation.baseline) throw new Error('清单已被其他操作修改，未覆盖当前清单');
            replace(response.manifest); setResult(response); setNotice(response.cacheStatus === 'fallback' ? '网络请求失败，已使用本地缓存清单' : response.fromCache ? '清单缓存已重新验证' : '远端清单已更新');
        } catch (reason) { if (mounted.current && pending.current === operation) setError(reason instanceof Error ? reason.message : '清单拉取失败'); }
        finally { if (pending.current === operation) { pending.current = null; if (mounted.current) setLoading(false); } }
    };
    return <details className="w3dr-governance-settings"><summary>资源分片清单 · {manifest.chunks.length} 块 / {manifest.chunks.reduce((sum, chunk) => sum + chunk.resources.length, 0)} 个资源</summary>
        <p className="w3dr-property-message">清单分片按距离调度；驻留预算限制预取，不阻止当前需要显示的分片。</p>
        <p className="w3dr-property-message">URL 清单缺少内嵌内容时会在场景打开时加载；开启重新加载后，打开时刷新已有清单。自动结果仅用于当前场景，拉取清单可保存到项目。</p>
        {sourceState?.status === 'loading' && <p role="status" className="w3dr-property-message">正在自动加载清单 · {sourceState.resolvedUrl}</p>}
        {sourceState?.status === 'error' && <p role="alert" className="w3dr-error">清单自动加载失败：{sourceState.error}。可检查地址后重新拉取。</p>}
        {sourceState?.status === 'loaded' && <p role="status" className="w3dr-property-message">运行时清单 · {sourceState.chunks} 块 / {sourceState.resources} 个资源 · {sourceState.versionTag || '未标记版本'} · {sourceState.cacheStatus}{sourceState.fallbackReason ? ` · 缓存回退：${sourceState.fallbackReason}` : ''}</p>}
        {error && <p role="alert" className="w3dr-error">{error}</p>}{notice && <p role="status" className="w3dr-property-message">{notice}</p>}
        <div className="w3dr-governance-grid"><FieldRow label="清单来源"><Select label="清单来源" aria-label="清单来源" value={source.mode} options={[{ label: '内嵌 JSON', value: 'inline' }, { label: '远端 URL', value: 'url' }]} onValueChange={value => changeSource({ mode: value })} /></FieldRow><FieldRow label="清单 URL"><Input aria-label="清单 URL" value={source.url} onChange={event => changeSource({ url: event.target.value })} /></FieldRow>
            {([['autoReload', '打开场景时重新加载'], ['cacheEnabled', '启用本地缓存'], ['preferCacheOnError', '失败时回退缓存'], ['useProjectApiBase', '相对地址走项目 API Base']] as const).map(([key, label]) => <FieldRow key={key} label={label}><Checkbox aria-label={label} checked={source[key]} onCheckedChange={value => changeSource({ [key]: value === true })} /></FieldRow>)}
        </div><div className="w3dr-governance-actions"><Button size="sm" disabled={loading || source.mode !== 'url'} onClick={() => { void fetchSource(false); }}>拉取清单</Button><Button size="sm" disabled={loading || source.mode !== 'url'} onClick={() => { void fetchSource(true); }}>强制刷新清单</Button>{loading && <Button size="sm" onClick={() => { pending.current?.controller.abort(); pending.current = null; setLoading(false); setNotice('已取消拉取'); }}>取消拉取</Button>}</div>
        <dl className="w3dr-manifest-result"><div><dt>版本</dt><dd>{source.versionTag || '未标记'}</dd></div><div><dt>缓存状态</dt><dd>{result?.cacheStatus || source.cacheStatus}</dd></div>{source.etag && <div><dt>ETag</dt><dd>{source.etag}</dd></div>}{source.lastModified && <div><dt>Last-Modified</dt><dd>{source.lastModified}</dd></div>}{result?.resolvedUrl && <div><dt>实际地址</dt><dd>{result.resolvedUrl}</dd></div>}{result?.fallbackReason && <div><dt>回退原因</dt><dd>{result.fallbackReason}</dd></div>}</dl>
        <Textarea aria-label="内嵌 Manifest JSON" rows={8} value={draft} onChange={event => setDraft(event.target.value)} />
        <div className="w3dr-governance-actions"><Button size="sm" onClick={() => { const value = current(); setDraft(stringifyManifest(value)); setBaseline(value); setError(''); }}>回填当前清单</Button><Button size="sm" onClick={() => { setDraft(manifestExample); setNotice('示例仅为清单格式，请替换为实际模型资源地址后导入'); }}>填入清单示例</Button><Button size="sm" onClick={() => run(() => { if (current() !== baseline) throw new Error('资源清单已被其他操作修改，请回填当前清单后再编辑'); const value: unknown = JSON.parse(draft); if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('资源清单必须是 JSON 对象'); replace(normalizeManifest(value)); setNotice('内嵌清单已保存'); setResult(null); })}>保存内嵌清单</Button><Button size="sm" onClick={() => run(() => { replace(normalizeManifest({})); setResult(null); setNotice('资源分片清单已清空，本地缓存仍保留'); })}>清空清单</Button></div>
    </details>;
}
