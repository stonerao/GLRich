import { lazy, Suspense, useEffect, useRef, useState, type FormEvent } from 'react';
import { Box, Plus, Search } from 'lucide-react';
import { Button, EmptyState, Input, Select, Spinner } from '@w3d/ui';
import { useAssetUrl, usePageAssetScope } from '../../api/assets/provider';
import { listModelResources, modelCapabilities, type ModelResource } from '../../api/model-resources';
import type { MediaTarget } from '../../api/media';
import { copyText } from '../../shared/clipboard';
import { useResource } from '../data/useResource';
import { mediaFileSize } from './files';
import { ModelManage, type ModelOperation } from './ModelManage';

const BakeDialog = lazy(() => import('./bake/BakeDialog').then(module => ({ default: module.BakeDialog })));
const BlenderControl = import.meta.env.MODE === 'desktop' ? undefined :
    lazy(() => import('./blender/Control').then(module => ({ default: module.BlenderControl })));
const ModelingDialog = lazy(() => import('./ai-modeling/ModelingDialog').then(module => ({ default: module.ModelingDialog })));
const absoluteUrl = (source: string) => new URL(source, window.location.origin + '/').href;

function ModelThumbnail({ resource }: { resource: ModelResource }) {
    const source = resource.thumbnails?.[0], thumbnail = useAssetUrl(source ? absoluteUrl(source) : ''), [failed, setFailed] = useState('');
    return thumbnail.url && thumbnail.url !== failed ? <img src={thumbnail.url} alt="" loading="lazy" onError={() => setFailed(thumbnail.url)} /> : <Box size={32} aria-label="模型" />;
}

export function ModelResources({ target, guard, openLibrary, notify }: {
    target: MediaTarget;
    guard(): void;
    openLibrary(scope: MediaTarget['scope']): void;
    notify(message: string): void;
}) {
    const assets = usePageAssetScope(), mounted = useRef(false);
    const pendingDownloads = useRef(new Set<() => void>());
    const [query, setQuery] = useState(''), [keyword, setKeyword] = useState(''), [page, setPage] = useState(1), [size, setSize] = useState(12);
    const [operation, setOperation] = useState<ModelOperation | null>(null);
    const [baking, setBaking] = useState(false), [modeling, setModeling] = useState<{ principal: string; targetName: string } | null>(null);
    const lastSavedModel = useRef('');
    const key = JSON.stringify([target.scope, target.projectId]);
    const result = useResource(JSON.stringify([key, keyword, page, size]), async signal => {
        guard(); const value = await listModelResources(target, keyword, page, size, signal); guard(); return value;
    });
    const capabilities = useResource(key, async signal => { guard(); const value = await modelCapabilities(target, signal); guard(); return value; });
    useEffect(() => { mounted.current = true; return () => { mounted.current = false; pendingDownloads.current.forEach(cancel => cancel()); pendingDownloads.current.clear(); }; }, []);
    const canWrite = capabilities.data?.canWrite === true, pages = Math.max(1, result.data?.pages || Math.ceil((result.data?.total || 0) / size));
    const targetName = capabilities.data?.projectName || (target.scope === 'public' ? '公共模型库' : '当前项目模型库');
    const search = (event: FormEvent) => { event.preventDefault(); setPage(1); setKeyword(query.trim()); result.reload(); };
    const resetSearch = () => { setQuery(''); setKeyword(''); setPage(1); result.reload(); };
    const changed = (removed?: string) => {
        if (operation?.kind === 'upload') resetSearch();
        else if (removed && result.data?.records.length === 1 && page > 1) setPage(value => value - 1);
        else result.reload();
    };
    const baked = (scope: MediaTarget['scope']) => {
        if (scope === target.scope) resetSearch();
        else openLibrary(scope);
        notify(scope === 'public' ? '模型已保存到公共模型库' : '模型已保存到当前项目模型库');
    };
    const modelingSaved = (id: string) => {
        if (lastSavedModel.current === id) return;
        lastSavedModel.current = id;
        resetSearch();
        notify('AI 模型已保存到当前模型库');
    };
    const resourceUrl = (resource: ModelResource) => resource.modelFiles?.[0] || '';
    const copy = async (resource: ModelResource) => {
        try { guard(); await copyText(absoluteUrl(resourceUrl(resource))); guard(); if (mounted.current) notify('模型链接已复制'); }
        catch (reason) { if (mounted.current) notify(reason instanceof Error ? reason.message : '复制失败'); }
    };
    const download = async (resource: ModelResource) => {
        let cancel = () => {};
        try {
            guard(); if (!assets) throw Error('资源访问正在准备，请稍后重试');
            const resolver = assets.resolver.fork(); cancel = () => resolver.dispose(); pendingDownloads.current.add(cancel);
            const source = absoluteUrl(resourceUrl(resource)), url = resolver.isManaged(source) ? await resolver.resolve(source) : source;
            if (!mounted.current) return; guard();
            const link = document.createElement('a'); link.href = url; link.download = resource.fileDetails?.originalFileName || resource.name; link.click();
        } catch (reason) { if (mounted.current) notify(reason instanceof Error ? reason.message : '模型下载失败'); }
        finally { pendingDownloads.current.delete(cancel); cancel(); }
    };
    return <section aria-label="模型资源">
        <form className="resource-page__filters workspace-list-toolbar" onSubmit={search}>
            <Input aria-label="搜索模型" placeholder="搜索模型名称" value={query} onChange={event => setQuery(event.target.value)} />
            <Button type="submit"><Search size={15} />搜索</Button>
            <Button onClick={resetSearch}>重置</Button>
            <div className="workspace-list-actions">{canWrite && <Button variant="primary" onClick={() => setOperation({ kind: 'upload', target, maxFileSize: capabilities.data!.maxFileSize })}><Plus size={16} />上传模型</Button>}
            {canWrite && <Button disabled={!capabilities.data?.principalId} onClick={() => setModeling({ principal: capabilities.data!.principalId, targetName })}>AI 建模</Button>}
            {BlenderControl && <Suspense fallback={null}><BlenderControl target={target} guard={guard} enabled={canWrite} targetName={targetName} imported={resetSearch} /></Suspense>}
            <Button onClick={() => setBaking(true)}>模型烘焙</Button></div>
        </form>
        {capabilities.loading && <p role="status" className="muted">正在读取模型管理权限…</p>}
        {capabilities.error && <p role="alert" className="form-error">{capabilities.error} <Button size="sm" onClick={capabilities.reload}>重试权限</Button></p>}
        {!capabilities.loading && !capabilities.error && !canWrite && <p className="muted">当前模型库为只读权限，可下载和复制链接。</p>}
        {result.error ? <EmptyState title="模型读取失败" description={result.error} action={<Button onClick={result.reload}>重试</Button>} /> :
            result.loading ? <div className="resource-page__loading"><Spinner showLabel label="读取模型" /></div> :
            !result.data?.records.length ? <EmptyState title="没有匹配的模型" description="调整筛选条件，或上传模型文件。" /> :
            <div className="resource-page__grid">{result.data.records.map(resource => <article key={resource.id} className="resource-page-card" data-resource-id={resource.id}>
                <div className="resource-page-card__preview"><ModelThumbnail resource={resource} /></div>
                <div className="resource-page-card__info"><strong title={resource.name}>{resource.name}</strong><span>{resource.fileDetails?.originalFileName || resource.fileType?.toUpperCase() || '模型'} · {mediaFileSize(Number(resource.fileSize) || 0)}</span></div>
                <div className="resource-page-card__actions"><Button size="sm" variant="ghost" disabled={!resourceUrl(resource)} aria-label={'下载模型 ' + resource.name} onClick={() => { void download(resource); }}>下载</Button>
                    <Button size="sm" variant="ghost" disabled={!resourceUrl(resource)} aria-label={'复制模型链接 ' + resource.name} onClick={() => { void copy(resource); }}>复制链接</Button>
                    {canWrite && <><Button size="sm" variant="ghost" aria-label={'重命名模型 ' + resource.name} onClick={() => setOperation({ kind: 'rename', resource, target })}>重命名</Button>
                        <Button size="sm" variant="ghost" aria-label={'删除模型 ' + resource.name} onClick={() => setOperation({ kind: 'delete', resource, target })}>删除</Button></>}</div>
            </article>)}</div>}
        <footer className="workspace-list-pagination"><span>共 {result.data?.total || 0} 个模型</span><div>
            <Select label="每页模型数" value={String(size)} disabled={result.loading} options={[12, 24, 36, 48].map(value => ({ value: String(value), label: value + ' / 页' }))} onValueChange={value => { setSize(Number(value)); setPage(1); }} />
            <Button size="sm" disabled={result.loading || page <= 1} onClick={() => setPage(value => value - 1)}>上一页模型</Button><span>{page} / {pages}</span>
            <Button size="sm" disabled={result.loading || page >= pages} onClick={() => setPage(value => value + 1)}>下一页模型</Button>
        </div></footer>
        {operation && <ModelManage operation={operation} close={() => setOperation(null)} changed={changed} guard={guard} />}
        {baking && <Suspense fallback={<p role="status">正在加载模型烘焙…</p>}><BakeDialog target={target} guard={guard} close={() => setBaking(false)} imported={baked} /></Suspense>}
        {modeling && <Suspense fallback={<p role="status">正在加载 AI 建模…</p>}><ModelingDialog target={target} {...modeling} guard={guard} close={() => setModeling(null)} imported={modelingSaved} /></Suspense>}
    </section>;
}
