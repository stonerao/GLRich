import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Search, X } from 'lucide-react';
import { Button, Dialog, DialogContent, EmptyState, IconButton, Input, Select, Spinner } from '@w3d/ui';
import type { AssetHost, AssetPage, AssetRecord, AssetScope } from '@w3d/contracts';
import { assetKey, assetSize, fuzzyAsset, inAssetCategory, matchesCurrentAsset } from './assets/picker.js';
import { ResourceThumbnail } from './assets/Thumbnail.js';
import type { LoadedAssetStore } from '../host/loadedAssets.js';

export interface AssetPickerRequest { componentId?: string; field: string; category: string; label: string; scope?: AssetScope; keyword?: string; path?: string; currentValue?: string; multiple?: boolean; sequence?: number }
interface PickerProps {
    request: AssetPickerRequest | null; projectId: string; host?: AssetHost; assetUrlResolver?: unknown;
    loadedAssets?: LoadedAssetStore;
    onClose: () => void; onConfirm: (asset: AssetRecord) => void | Promise<void>; onConfirmMany?: (assets: AssetRecord[]) => void | Promise<void>;
}
export function ResourcePicker(props: PickerProps) {
    const { request, projectId } = props;
    return <Dialog open={request !== null} onOpenChange={open => { if (!open) props.onClose(); }}><DialogContent className="w3dr-resource-dialog" title={'选择' + (request?.label || '资源')} description="搜索并选择资源，确认后写入当前目标。">
        {request && <PickerBody key={JSON.stringify([projectId, request])} {...props} request={request} />}
    </DialogContent></Dialog>;
}
function PickerBody({ request, projectId, host, assetUrlResolver, loadedAssets, onClose, onConfirm, onConfirmMany }: PickerProps & { request: AssetPickerRequest }) {
    const [scope, setScope] = useState<AssetScope>(request.scope || 'project'), [keyword, setKeyword] = useState(request.keyword || '');
    const [page, setPage] = useState(1), [pageSize, setPageSize] = useState(20), [retry, setRetry] = useState(0);
    const [state, setState] = useState<{ key: string; host: AssetHost; result?: AssetPage; error?: string } | null>(null), [selected, setSelected] = useState<AssetRecord[]>([]);
    const [confirming, setConfirming] = useState(false), [chooseError, setChooseError] = useState(''), mounted = useRef(false), owner = useRef(host), generation = useRef(0);
    owner.current = host;
    const category = request.category.trim().toLowerCase(), key = JSON.stringify([scope, keyword, page, pageSize, category, request.path, retry]), ready = state?.key === key && state.host === host, loading = Boolean(host?.list) && !ready;
    const result = ready ? state.result : undefined, error = ready ? state.error : undefined, rows = (result?.data || []).filter(asset => inAssetCategory(asset, request.category) && fuzzyAsset(asset, keyword));
    const matches = rows.filter(asset => matchesCurrentAsset(asset, request.currentValue || '')), current = !request.multiple && !selected.length && matches.length === 1 ? matches[0] : null;
    const chosen = selected.length ? selected : current ? [current] : [], total = result?.total ?? result?.data.length ?? 0, pages = Math.max(1, result?.totalPages ?? Math.ceil(total / pageSize));
    const loadedOwner = useMemo(() => ({}), [projectId, host, request]);
    useLayoutEffect(() => () => loadedAssets?.clear(loadedOwner), [loadedAssets, loadedOwner]);
    useLayoutEffect(() => {
        if (host) loadedAssets?.update(loadedOwner, { projectId, host, componentId: request.componentId, field: request.field, category, scope, keyword: keyword.trim(), path: request.path, page, pageSize, status: loading ? 'loading' : error ? 'error' : 'ready', result, error });
    }, [loadedAssets, loadedOwner, projectId, host, request.componentId, request.field, request.path, category, scope, keyword, page, pageSize, loading, result, error]);
    useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
    useEffect(() => { generation.current++; setSelected([]); setChooseError(''); setConfirming(false); }, [host]);
    useEffect(() => {
        if (!host?.list) return;
        const list = host.list;
        let active = true; setChooseError('');
        const timer = window.setTimeout(() => {
            Promise.resolve().then(() => list({ category, projectId, scope, keyword: keyword.trim(), path: request.path, page, pageSize })).then(result => { if (active) setState({ key, host, result }); })
                .catch((reason: unknown) => { if (active) setState({ key, host, error: reason instanceof Error ? reason.message : '加载资源失败' }); });
        }, 180);
        return () => { active = false; window.clearTimeout(timer); };
    }, [request, projectId, host, scope, keyword, page, pageSize, key, category]);
    const choose = async () => {
        if (!chosen.length || loading || error || confirming) return;
        const ticket = generation.current, isCurrent = () => mounted.current && owner.current === host && ticket === generation.current;
        setConfirming(true); setChooseError('');
        try { if (request.multiple) { if (!onConfirmMany) throw new Error('宿主尚未提供多选处理'); await onConfirmMany([...chosen]); } else await onConfirm(chosen[0]); if (isCurrent()) onClose(); }
        catch (reason) { if (isCurrent()) setChooseError(reason instanceof Error ? reason.message : '选择资源失败'); }
        finally { if (isCurrent()) setConfirming(false); }
    };
    const toggle = (asset: AssetRecord) => { setChooseError(''); setSelected(previous => request.multiple ? previous.some(item => assetKey(item) === assetKey(asset)) ? previous.filter(item => assetKey(item) !== assetKey(asset)) : [...previous, asset] : [asset]); };
    return <>
        <div className="w3dr-resource-filters"><Select label="资源范围" value={scope} disabled={confirming} onValueChange={value => { setScope(value as AssetScope); setPage(1); }} options={[{ value: 'project', label: '当前项目' }, { value: 'public', label: '公共资源' }, { value: 'all', label: '全部资源' }]} />
            <div className="w3dr-library-search"><Search size={15} /><Input aria-label="搜索资源" placeholder="搜索资源名称…" value={keyword} disabled={confirming} onChange={event => { setKeyword(event.target.value); setPage(1); }} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); setPage(1); setRetry(value => value + 1); } }} />{keyword && <IconButton label="清空资源搜索" disabled={confirming} onClick={() => { setKeyword(''); setPage(1); }}><X size={13} /></IconButton>}</div><Button disabled={confirming} onClick={() => { setPage(1); setRetry(value => value + 1); }}>搜索</Button></div>
        {request.multiple && <div className="w3dr-resource-bulk"><span>当前页 {rows.length} 条，已选 {selected.length} 条</span><Button size="sm" disabled={loading || confirming || !rows.length} onClick={() => setSelected(previous => { const keys = new Set(previous.map(assetKey)); return [...previous, ...rows.filter(asset => !keys.has(assetKey(asset)))]; })}>当前页全选</Button><Button size="sm" disabled={confirming || !selected.length} onClick={() => setSelected([])}>清空选择</Button></div>}
        {!host?.list ? <EmptyState title="宿主尚未提供资源库" description="可关闭后使用已有资源地址。" /> : loading ? <div className="w3dr-resource-loading"><Spinner label="加载资源" /></div> : error ? <EmptyState title="资源加载失败" description={error} action={<Button onClick={() => setRetry(value => value + 1)}>重试</Button>} /> : !rows.length ? <EmptyState title="没有匹配的资源" description="可调整资源范围或搜索词。" /> : <div className="w3dr-resources" role="listbox" aria-label="可选资源" aria-multiselectable={request.multiple || undefined}>{rows.map(asset => {
            const active = chosen.some(item => assetKey(item) === assetKey(asset));
            return <button key={assetKey(asset)} className={'w3dr-resource' + (active ? ' is-selected' : '')} role="option" aria-selected={active} disabled={confirming} onClick={() => toggle(asset)}><div className="w3dr-resource-cover"><ResourceThumbnail source={asset.thumbnail} category={category} resolver={assetUrlResolver} /></div><strong title={asset.name}>{asset.name}</strong><span>{asset.type?.toUpperCase() || asset.category}{asset.size !== undefined ? ' · ' + assetSize(asset.size) : ''}</span>{asset.createdAt !== undefined && <span>{new Date(asset.createdAt).toLocaleString('zh-CN', { hour12: false })}</span>}</button>;
        })}</div>}
        {chooseError && <p role="alert" className="w3dr-error">{chooseError}</p>}{!request.multiple && !selected.length && matches.length > 1 && <p role="status">当前资源匹配多个条目，请手动选择。</p>}
        <footer className="w3dr-resource-footer"><span>{request.multiple ? '已选 ' + selected.length + ' 个资源' : chosen.length ? '已选：' + chosen[0].name : '共 ' + total + ' 个资源'}</span><Select label="资源每页条数" value={String(pageSize)} disabled={confirming} options={[20, 40, 60, 100, 200].map(size => ({ value: String(size), label: '每页 ' + size + ' 条' }))} onValueChange={value => { setPageSize(Number(value)); setPage(1); }} /><div><IconButton label="上一页资源" disabled={loading || confirming || page <= 1} onClick={() => setPage(value => value - 1)}><ChevronLeft size={14} /></IconButton><span>{page} / {pages}</span><IconButton label="下一页资源" disabled={loading || confirming || page >= pages} onClick={() => setPage(value => value + 1)}><ChevronRight size={14} /></IconButton></div><Button onClick={onClose}>取消</Button><Button variant="primary" disabled={!chosen.length || loading || confirming || Boolean(error) || !host?.list} onClick={() => { void choose(); }}>{confirming ? '正在确认…' : request.multiple ? '确认选择 (' + chosen.length + ')' : '确认选择'}</Button></footer>
    </>;
}
