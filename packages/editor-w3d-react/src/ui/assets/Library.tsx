import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Pencil, RefreshCw, Search, Trash2, Upload } from 'lucide-react';
import { Button, Dialog, DialogContent, EmptyState, IconButton, Input, Select, Spinner, ScrollableTabsList, Tabs, TabsTrigger } from '@w3d/ui';
import type { AssetHost, AssetPage, AssetRecord, AssetScope } from '@w3d/contracts';
import type { W3DRuntimeOptions } from '../../runtime/scene.js';
import { assetKey, assetSize } from './picker.js';
import { assetFormat } from './use.js';
import { assetWriteScope, useAssetCapabilities } from './capabilities.js';
import { AssetUpload } from './Upload.js';
import { ResourceThumbnail } from './Thumbnail.js';
import { assetLibraryCategories, type AssetLibraryRequest } from '../../host/interface.js';

export interface AssetLibraryProps { projectId: string; host?: AssetHost; path?: string; runtimeOptions?: W3DRuntimeOptions; onUse(asset: AssetRecord): void; allowDrag?: boolean; request?: Required<AssetLibraryRequest> & { scope: AssetScope; sequence: number } }
export function AssetLibrary(props: AssetLibraryProps) {
    return <Library key={props.projectId} {...props} />;
}
function Library({ projectId, host, path, runtimeOptions, onUse, allowDrag = true, request }: AssetLibraryProps) {
    const [category, setCategory] = useState('model'), [scope, setScope] = useState<AssetScope>('project'), [keyword, setKeyword] = useState(''), [page, setPage] = useState(1), [retry, setRetry] = useState(0);
    const [state, setState] = useState<{ key: string; host: AssetHost; result?: AssetPage; error?: string } | null>(null), [selected, setSelected] = useState<AssetRecord[]>([]);
    const [rename, setRename] = useState<AssetRecord | null>(null), [newName, setNewName] = useState(''), [deleting, setDeleting] = useState<AssetRecord[] | null>(null), [uploading, setUploading] = useState(false);
    const [busy, setBusy] = useState(false), [message, setMessage] = useState('');
    useEffect(() => { if (request) { setCategory(request.category || 'model'); setScope(request.scope as AssetScope); setKeyword(request.keyword || ''); setPage(1); setRetry(value => value + 1); } }, [request]);
    const owner = useMemo(() => ({ projectId, host, category, scope, sequence: request?.sequence }), [projectId, host, category, scope, request?.sequence]), currentOwner = useRef(owner), mounted = useRef(false), pending = useRef(false);
    currentOwner.current = owner;
    const key = JSON.stringify([category, scope, keyword, page, path, retry]), ready = state?.key === key && state.host === host, loading = Boolean(host?.list) && !ready;
    const result = ready ? state.result : undefined, error = ready ? state.error : undefined, rows = result?.data || [], total = result?.total ?? rows.length, pages = Math.max(1, result?.totalPages ?? Math.ceil(total / 20));
    const capabilities = useAssetCapabilities(host, projectId, category, scope), uploadScope = scope === 'public' ? 'public' : 'project';
    const writeScope = (asset: AssetRecord) => assetWriteScope(asset, scope, Boolean(host?.capabilities));
    const canWrite = (asset: AssetRecord) => capabilities.canWrite(writeScope(asset));
    const writableSelection = selected.filter(canWrite);
    useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
    useEffect(() => { setSelected([]); setRename(null); setDeleting(null); setUploading(false); setBusy(false); setMessage(''); pending.current = false; }, [owner]);
    useEffect(() => { setSelected([]); }, [key, host]);
    useEffect(() => {
        if (!host?.list) return;
        let active = true; const list = host.list;
        const timer = window.setTimeout(() => {
            Promise.resolve().then(() => list({ category, projectId, scope, page, pageSize: 20, keyword: keyword.trim(), path })).then(result => { if (active) setState({ key, host, result: category === 'image' ? { ...result, data: result.data.map(asset => ({ ...asset, category: 'image' })) } : result }); })
                .catch((reason: unknown) => { if (active) setState({ key, host, error: reason instanceof Error ? reason.message : '资源加载失败' }); });
        }, 160);
        return () => { active = false; window.clearTimeout(timer); };
    }, [category, projectId, host, scope, keyword, page, path, key]);
    const refresh = () => setRetry(value => value + 1);
    const use = (asset: AssetRecord) => { setMessage(''); try { onUse(asset); } catch (reason) { setMessage(reason instanceof Error ? reason.message : '使用资源失败'); } };
    const run = async (operation: (isCurrent: () => boolean) => Promise<void>) => {
        if (pending.current) return;
        pending.current = true; setBusy(true); setMessage('');
        const isCurrent = () => mounted.current && currentOwner.current === owner;
        try { await operation(isCurrent); }
        catch (reason) { if (isCurrent()) setMessage(reason instanceof Error ? reason.message : '资源操作失败'); }
        finally { if (isCurrent()) { pending.current = false; setBusy(false); } }
    };
    const confirmRename = () => run(async isCurrent => {
        if (!rename || !host?.rename || !newName.trim()) return;
        const target = writeScope(rename);
        if (!target || !capabilities.canWrite(target)) throw new Error('当前资源不可管理，请刷新权限');
        const name = newName.trim(); await host.rename({ id: rename.resourceId ?? rename.id, name, projectId, scope: target });
        if (isCurrent()) { setRename(null); setMessage('重命名成功'); refresh(); }
    });
    const confirmDelete = () => run(async isCurrent => {
        if (!deleting || !host?.remove) return;
        const completed: AssetRecord[] = [], failed: { asset: AssetRecord; error: string }[] = [];
        for (const asset of deleting) {
            if (!isCurrent()) return;
            try { const target = writeScope(asset); if (!target || !capabilities.canWrite(target)) throw new Error('当前资源不可管理，请刷新权限'); await host.remove({ id: asset.resourceId ?? asset.id, kind: asset.category === 'model' ? 'model' : 'resource', projectId, scope: target }); completed.push(asset); }
            catch (reason) { failed.push({ asset, error: reason instanceof Error ? reason.message : '删除失败' }); }
        }
        if (!isCurrent()) return;
        setDeleting(null); setSelected(failed.map(item => item.asset));
        setMessage('已删除 ' + completed.length + ' 个资源' + (failed.length ? '；失败 ' + failed.length + ' 个：' + failed.map(item => item.asset.name + '（' + item.error + '）').join('、') : ''));
        if (completed.length) { if (page > 1 && completed.length === rows.length) setPage(value => value - 1); else refresh(); }
    });
    return <div className="w3dr-asset-library">
        <div className="w3dr-asset-toolbar"><div className="w3dr-library-search"><Search size={14} /><Input aria-label="搜索管理资源" placeholder="搜索资源…" value={keyword} onChange={event => { setKeyword(event.target.value); setPage(1); }} /></div><IconButton label="刷新资源" onClick={() => { refresh(); capabilities.retry(); }}><RefreshCw size={14} /></IconButton></div>
        <Tabs className="w3dr-asset-category-tabs" value={category} onValueChange={value => { setCategory(value); setPage(1); }}><ScrollableTabsList aria-label="资源分类">{assetLibraryCategories.map(([value, label]) => <TabsTrigger key={value} value={value}>{label}</TabsTrigger>)}</ScrollableTabsList></Tabs>
        <div className="w3dr-asset-controls"><Select label="管理资源范围" value={scope} onValueChange={value => { setScope(value as AssetScope); setPage(1); }} options={[{ value: 'project', label: '当前项目' }, { value: 'public', label: '公共资源' }, { value: 'all', label: '全部资源' }]} /><Button size="sm" disabled={!host?.upload || busy || uploading || !capabilities.canWrite(uploadScope)} title={!host?.upload ? '宿主尚未提供上传能力' : capabilities.loading ? '正在读取资源权限' : !capabilities.canWrite(uploadScope) ? '没有此范围的资源写入权限' : undefined} onClick={() => setUploading(true)}><Upload size={13} />上传</Button></div>
        {scope === 'all' && <p className="w3dr-asset-note">新上传资源保存到当前项目。</p>}
        {capabilities.loading && <p className="w3dr-asset-note" role="status">正在读取资源管理权限…</p>}
        {capabilities.error && <p className="w3dr-asset-note" role="alert">{capabilities.error} <Button size="sm" onClick={capabilities.retry}>重试权限</Button></p>}
        {message && <p role="status" className="w3dr-asset-message">{message}</p>}
        <div className="w3dr-asset-list" aria-busy={loading}>
            {!host?.list ? <EmptyState title="宿主尚未提供资源库" /> : loading ? <Spinner label="加载资源库" /> : error ? <EmptyState title="资源加载失败" description={error} action={<Button onClick={refresh}>重试</Button>} /> : !rows.length ? <EmptyState title="暂无资源" description="上传资源或调整筛选条件。" /> : <div className="w3dr-asset-grid">{rows.map(asset => {
                const active = selected.some(item => assetKey(item) === assetKey(asset));
                return <div key={assetKey(asset)} className={'w3dr-asset-card' + (active ? ' is-selected' : '')} draggable={allowDrag && !busy} onDragStart={event => {
                    event.dataTransfer.effectAllowed = 'copy'; event.dataTransfer.setData('asset-id', String(asset.id)); event.dataTransfer.setData('asset-url', asset.url); event.dataTransfer.setData('asset-type', asset.category); event.dataTransfer.setData('asset-format', assetFormat(asset));
                }}><button className="w3dr-asset-select" aria-label={'选择资源 ' + asset.name} aria-pressed={active} onClick={() => setSelected(previous => active ? previous.filter(item => assetKey(item) !== assetKey(asset)) : [...previous, asset])} onDoubleClick={() => use(asset)} disabled={busy}>
                    <div className="w3dr-resource-cover"><ResourceThumbnail source={asset.thumbnail} category={asset.category} resolver={runtimeOptions?.assetUrlResolver} />{active && <span className="w3dr-asset-check"><Check size={12} /></span>}</div><strong title={asset.name}>{asset.name}</strong><span>{asset.type?.toUpperCase() || asset.category}{asset.size !== undefined && ' · ' + assetSize(asset.size)}</span>{asset.createdAt !== undefined && <span>{new Date(asset.createdAt).toLocaleDateString('zh-CN')}</span>}
                </button><div className="w3dr-asset-card-actions"><Button size="sm" disabled={busy} onClick={() => use(asset)}>使用</Button><IconButton label={'重命名资源 ' + asset.name} disabled={busy || !host?.rename || !canWrite(asset)} onClick={() => { setRename(asset); setNewName(asset.name); setMessage(''); }}><Pencil size={12} /></IconButton><IconButton label={'删除资源 ' + asset.name} disabled={busy || !host?.remove || !canWrite(asset)} onClick={() => { setDeleting([asset]); setMessage(''); }}><Trash2 size={12} /></IconButton></div></div>;
            })}</div>}
        </div><div className="w3dr-asset-pagination"><IconButton label="上一页管理资源" disabled={loading || page <= 1} onClick={() => setPage(value => value - 1)}><ChevronLeft size={14} /></IconButton><span>{page} / {pages} · 共 {total} 个</span><IconButton label="下一页管理资源" disabled={loading || page >= pages} onClick={() => setPage(value => value + 1)}><ChevronRight size={14} /></IconButton></div>
        <div className="w3dr-asset-bulk"><Button size="sm" disabled={busy || !rows.length || loading} onClick={() => setSelected(selected.length === rows.length ? [] : [...rows])}>{rows.length > 0 && selected.length === rows.length ? '取消全选' : '当前页全选'}</Button><Button size="sm" variant="danger" disabled={busy || !writableSelection.length || !host?.remove} onClick={() => setDeleting(writableSelection)}>删除可管理的已选 ({writableSelection.length})</Button></div>
        <Dialog open={rename !== null} onOpenChange={open => { if (!open && !busy) setRename(null); }}><DialogContent title="重命名资源" description="修改资源显示名称，已有场景中的资源地址保持有效。"><Input aria-label="资源新名称" maxLength={100} value={newName} disabled={busy} onChange={event => setNewName(event.target.value)} onKeyDown={event => { if (event.key === 'Enter' && newName.trim()) { event.preventDefault(); void confirmRename(); } }} /><div className="w3dr-dialog-actions"><Button disabled={busy} onClick={() => setRename(null)}>取消</Button><Button variant="primary" disabled={busy || !newName.trim()} onClick={() => { void confirmRename(); }}>{busy ? '正在保存…' : '保存名称'}</Button></div>{message && <p role="alert" className="w3dr-error">{message}</p>}</DialogContent></Dialog>
        <Dialog open={deleting !== null} onOpenChange={open => { if (!open && !busy) setDeleting(null); }}><DialogContent title="删除资源" description="删除资源文件可能影响使用这些地址的场景，资源删除无法通过场景撤销恢复。"><p>确定删除 {deleting?.length} 个资源？</p><div className="w3dr-dialog-actions"><Button disabled={busy} onClick={() => setDeleting(null)}>取消</Button><Button variant="danger" disabled={busy} onClick={() => { void confirmDelete(); }}>{busy ? '正在删除…' : '确认删除资源'}</Button></div></DialogContent></Dialog>
        {uploading && host && capabilities.canWrite(uploadScope) && <AssetUpload key={category + ':' + scope} category={category} projectId={projectId} scope={uploadScope} maxFileSize={capabilities.maxFileSize(uploadScope)} path={path} host={host} runtimeOptions={runtimeOptions} isCurrent={() => mounted.current && currentOwner.current === owner} onClose={() => setUploading(false)} onUploaded={refresh} />}
    </div>;
}
