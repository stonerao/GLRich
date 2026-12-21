import { useRef, useState, type FormEvent } from 'react';
import { Plus, Search } from 'lucide-react';
import { Button, EmptyState, Input, Select, Spinner } from '@w3d/ui';
import { readToken } from '../../api/client';
import { PageAssetProvider } from '../../api/assets/provider';
import { assetIdentityChanged, useAssetOwner } from '../../api/assets/owner';
import { listMedia, type MediaRecord, type MediaTarget, type MediaType } from '../../api/media';
import type { Project } from '../../api/projects';
import { useWorkspacePermission } from '../../app/permissions';
import { copyText } from '../../shared/clipboard';
import { useResource } from '../data/useResource';
import { mediaFileSize } from './files';
import { MediaManage, type MediaOperation } from './Manage';
import { MediaPreview, MediaThumbnail } from './Preview';
import { ProjectMediaQuota, useProjectMediaQuota } from './Quota';
import { ModelResources } from './ModelResources';
import { ResourceProjectPicker } from './ProjectPicker';
import './styles.css';
import './resource-page.css';

const builtinImageCategoryLabels: Record<string, string> = {
    'canvas-background': '画布背景',
    'panel-background': '面板背景',
    'button-background': '按钮背景',
    decoration: '装饰图片',
    border: '装饰边框'
};
const builtinImageCategories = [
    { value: 'all', label: '全部分类' },
    ...Object.entries(builtinImageCategoryLabels).map(([value, label]) => ({ value, label }))
];

function ResourceManagementPage({ actor }: { actor: string }) {
    const identity = useAssetOwner();
    const [scope, setScope] = useState<MediaTarget['scope']>('public'), [project, setProject] = useState<Project | null>(null);
    const [type, setType] = useState<MediaType | 'MODEL'>('IMAGE'), [query, setQuery] = useState(''), [keyword, setKeyword] = useState('');
    const [category, setCategory] = useState('all');
    const [page, setPage] = useState(1), [size, setSize] = useState(12), [projectPicker, setProjectPicker] = useState(false);
    const [operation, setOperation] = useState<{ value: MediaOperation; owner: string } | null>(null);
    const [preview, setPreview] = useState<MediaRecord | null>(null), [notice, setNotice] = useState('');
    const owner = JSON.stringify({ scope, projectId: scope === 'project' ? project?.id : undefined, type });
    const current = useRef(owner); current.current = owner;
    const guard = () => {
        identity.check();
        if (readToken() !== actor) throw Error(assetIdentityChanged);
    };
    const showBuiltinCategories = scope === 'public' && type === 'IMAGE';
    const params = {
        scope,
        projectId: scope === 'project' ? project?.id : undefined,
        resourceType: type === 'MODEL' ? 'IMAGE' as const : type,
        builtinCategory: showBuiltinCategories && category !== 'all' ? category : undefined,
        keyword,
        page,
        size
    };
    const result = useResource(JSON.stringify(params), async signal => {
        guard();
        const value = await listMedia(params, signal);
        guard();
        return value;
    }, type !== 'MODEL' && identity.valid && readToken() === actor && (scope === 'public' || Boolean(project)));
    const quota = useProjectMediaQuota(scope === 'project' && identity.valid && readToken() === actor ? project?.id : undefined, guard);
    if (!identity.valid || readToken() !== actor) return <main className="resource-page workspace-list-page"><EmptyState title="登录身份已变化" description={assetIdentityChanged} /></main>;
    const search = (event: FormEvent) => { event.preventDefault(); setPage(1); setKeyword(query.trim()); result.reload(); };
    const resetSearch = () => { setQuery(''); setKeyword(''); setCategory('all'); setPage(1); result.reload(); };
    const changeContext = () => { setPage(1); setCategory('all'); setNotice(''); setPreview(null); setOperation(null); };
    const changed = (_resources: MediaRecord[], removed?: string) => {
        quota.reload();
        if (operation?.value.kind === 'upload') resetSearch();
        else if (removed && result.data?.records.length === 1 && page > 1) setPage(value => value - 1);
        else result.reload();
    };
    const writable = scope === 'project' && Boolean(quota.data?.canWrite);
    const pages = Math.max(1, result.data?.pages || Math.ceil((result.data?.total || 0) / size));
    const open = (value: MediaOperation) => setOperation({ value, owner });
    return <PageAssetProvider><main className="resource-page workspace-list-page" aria-label="资源管理">
        <div className="workspace-list-toolbar"><form className="resource-page__filters workspace-list-filters" onSubmit={search}>
            <Select label="资源范围" value={scope} options={[{ value: 'public', label: '公共资源' }, { value: 'project', label: '项目资源' }]} onValueChange={value => {
                if (value === 'project' && !project) { setProjectPicker(true); return; }
                setScope(value as MediaTarget['scope']); changeContext();
            }} />
            {scope === 'project' && <Button onClick={() => setProjectPicker(true)}>{project?.projectName || '选择项目'} · 更换</Button>}
            <Select label="资源类型" value={type} options={[{ value: 'IMAGE', label: '图片' }, { value: 'VIDEO', label: '视频' }, { value: 'MODEL', label: '模型' }]} onValueChange={value => { setType(value as MediaType | 'MODEL'); changeContext(); }} />
            {showBuiltinCategories && <Select label="内置图片分类" value={category} options={builtinImageCategories} onValueChange={value => {
                setCategory(value); setPage(1); setNotice(''); setPreview(null);
            }} />}
            {type !== 'MODEL' && <>
            <Input aria-label="搜索资源" placeholder="搜索名称、标签或描述" value={query} onChange={event => setQuery(event.target.value)} />
            <Button type="submit"><Search size={15} />搜索</Button>
            <Button onClick={resetSearch}>重置</Button>
            </>}
        </form><div className="workspace-list-actions">{type !== 'MODEL' && writable && <Button variant="primary" onClick={() => open({ kind: 'upload', target: { scope, projectId: scope === 'project' ? project?.id : undefined }, resourceType: type })}><Plus size={16} />上传{type === 'IMAGE' ? '图片' : '视频'}</Button>}</div></div>
        {scope === 'project' && <ProjectMediaQuota quota={quota} />}
        {notice && <p role="status">{notice}</p>}
        {type === 'MODEL' ? <ModelResources key={owner} target={{ scope, projectId: scope === 'project' ? project?.id : undefined }}
            guard={() => { guard(); if (current.current !== owner) throw Error('资源所属项目或类型已变化，请重新操作'); }}
            openLibrary={value => { changeContext(); setScope(value); }} notify={value => { setNotice(value); quota.reload(); }} /> : <>
        {scope === 'public' && <p className="muted">开源版未预装公共素材。选择「项目资源」即可管理项目中的图片和视频。</p>}
        {result.error ? <EmptyState title="资源读取失败" description={result.error} action={<Button onClick={result.reload}>重试</Button>} /> :
            result.loading ? <div className="resource-page__loading"><Spinner showLabel label="读取资源" /></div> :
            !result.data?.records.length ? <EmptyState title="没有匹配的资源" description={writable ? '调整筛选条件，或上传资源文件。' : '调整筛选条件后重试。'} /> :
            <div className="resource-page__grid">{result.data.records.map(resource => <article key={resource.id} className="resource-page-card" data-resource-id={resource.id}>
                <button type="button" className="resource-page-card__preview" aria-label={'预览资源 ' + resource.resourceName} onClick={() => setPreview(resource)}><MediaThumbnail resource={resource} /></button>
                <div className="resource-page-card__info"><strong title={resource.resourceName}>{resource.resourceName || resource.originalName}</strong><span>{[
                    builtinImageCategoryLabels[resource.builtinCategory ?? ''],
                    mediaFileSize(resource.fileSize),
                    resource.mediaMeta?.width && resource.mediaMeta?.height ? `${resource.mediaMeta.width}×${resource.mediaMeta.height}` : undefined
                ].filter(Boolean).join(' · ')}</span></div>
                <div className="resource-page-card__actions"><Button size="sm" variant="ghost" aria-label={'复制资源链接 ' + resource.resourceName} onClick={() => { void (async () => {
                    try { guard(); await copyText(resource.url); guard(); setNotice('资源链接已复制'); }
                    catch (reason) { setNotice(reason instanceof Error ? reason.message : '复制失败，请重试'); }
                })(); }}>复制链接</Button>{writable && <><Button size="sm" variant="ghost" aria-label={'重命名资源 ' + resource.resourceName} onClick={() => open({ kind: 'rename', resource })}>重命名</Button>
                    <Button size="sm" variant="ghost" aria-label={'删除资源 ' + resource.resourceName} onClick={() => open({ kind: 'delete', resource })}>删除</Button></>}</div>
            </article>)}</div>}
        <footer className="workspace-list-pagination"><span>共 {result.data?.total || 0} 个资源</span><div>
            <Select label="每页资源数" value={String(size)} disabled={result.loading} options={[12, 24, 36, 48].map(value => ({ value: String(value), label: value + ' / 页' }))} onValueChange={value => { setSize(Number(value)); setPage(1); }} />
            <Button size="sm" disabled={result.loading || page <= 1} onClick={() => setPage(value => value - 1)}>上一页资源</Button><span>{page} / {pages}</span>
            <Button size="sm" disabled={result.loading || page >= pages} onClick={() => setPage(value => value + 1)}>下一页资源</Button>
        </div></footer>
        {operation && <MediaManage operation={operation.value} multiple remainingBytes={quota.data?.remainingBytes} changed={changed} close={() => setOperation(null)} guard={() => { guard(); if (current.current !== operation.owner) throw Error('资源所属项目或类型已变化，请重新操作'); }} />}
        {preview && <MediaPreview resource={preview} close={() => setPreview(null)} />}
        </>}
        {projectPicker && <ResourceProjectPicker guard={guard} close={() => setProjectPicker(false)} choose={value => { setProject(value); setScope('project'); setProjectPicker(false); changeContext(); }} />}
    </main></PageAssetProvider>;
}

export function ResourceManagementRoute() {
    const permission = useWorkspacePermission();
    if (permission.loading) return <div className="resource-page__loading"><Spinner showLabel label="读取资源管理权限" /></div>;
    if (permission.error) return <EmptyState title={permission.identityChanged ? '登录状态已变化' : '资源管理权限读取失败'} description={permission.error} action={permission.identityChanged ? undefined : <Button onClick={permission.retry}>重试</Button>} />;
    if (!permission.allows('project:list')) return <EmptyState title="没有资源管理权限" description="请联系管理员开通项目列表权限。" />;
    return <ResourceManagementPage actor={permission.actor} />;
}
