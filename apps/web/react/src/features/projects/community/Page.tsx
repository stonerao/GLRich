import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { Badge, Button, EmptyState, Input, Select, Spinner } from '@w3d/ui';
import { readToken } from '../../../api/client';
import { fetchCommunity, type CommunityDetail, type CommunityItem, type CommunityQuery } from '../../../api/project-community';
import { useAuth } from '../../../app/auth';
import { useAgentHost } from '../../agent/Provider';
import { useResource } from '../../data/useResource';
import { ProjectCover } from '../ProjectCover';
import { openProjectEditor } from '../routes';
import { communityAgentHost } from './agent';
import { communityProjectType } from './common';
import { CommunityCopyDialog, type CommunityCopySource } from './Copy';
import { readPending, type PendingCommunityCopy } from '../pendingCreation';
import { CommunityDetails } from './Detail';
import { CommunityPreview } from './Preview';
import { CommunityRemove } from './Remove';
import '../templates/styles.css';
import './styles.css';

const initialFilters = (params: URLSearchParams) => ({ keyword: params.get('keyword') || '', projectType: params.get('type') || 'all', category: params.get('category') || '', tag: params.get('tag') || '' });
const pageNumber = (value: string | null) => { const number = Number(value); return Number.isSafeInteger(number) && number > 0 ? number : 1; };

export function CommunityPage() {
    const auth = useAuth(), navigate = useNavigate(), location = useLocation(), [params, setParams] = useSearchParams();
    const actorId = auth.user?.id ?? '';
    const token = useRef(readToken()), active = useRef(false), [filters, setFilters] = useState(() => initialFilters(params));
    const [savedCopy] = useState(() => {
        try { return { pending: actorId ? readPending(actorId, 'community-copy') : null, error: '' }; }
        catch (reason) { return { pending: null, error: reason instanceof Error ? reason.message : '无法读取待确认的复制请求' }; }
    });
    const [pendingCopy, setPendingCopy] = useState<PendingCommunityCopy | null>(savedCopy.pending), [pendingError, setPendingError] = useState(savedCopy.error);
    const [revision, refresh] = useState(0), detail = params.get('workId') || '', [preview, setPreview] = useState<{ id: string; snapshot?: CommunityDetail } | null>(null);
    const [copy, setCopy] = useState<CommunityCopySource | null>(null), [remove, setRemove] = useState<CommunityItem | null>(null);
    const page = pageNumber(params.get('page')), size = [12, 24, 36].includes(Number(params.get('size'))) ? Number(params.get('size')) : 12;
    const query: CommunityQuery = { pageNum: page, pageSize: size, keyword: params.get('keyword') || undefined, projectType: params.get('type') || undefined, category: params.get('category') || undefined, tag: params.get('tag') || undefined };
    const list = useResource(JSON.stringify([auth.user?.id, query, revision]), async signal => {
        if (token.current !== readToken()) throw Error('登录身份已变化，请重新打开社区中心');
        const value = await fetchCommunity(query, signal);
        if (token.current !== readToken()) throw Error('登录身份已变化，请重新打开社区中心');
        return value;
    });
    useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
    useEffect(() => {
        const changed = (event: StorageEvent) => {
            if (event.storageArea !== localStorage || token.current !== readToken() || !actorId) return;
            try { setPendingCopy(readPending(actorId, 'community-copy')); setPendingError(''); }
            catch (reason) { setPendingError(reason instanceof Error ? reason.message : '无法读取待确认的复制请求'); }
        };
        window.addEventListener('storage', changed); return () => window.removeEventListener('storage', changed);
    }, [actorId]);
    useEffect(() => {
        setFilters({ keyword: query.keyword || '', projectType: query.projectType || 'all', category: query.category || '', tag: query.tag || '' });
    }, [query.keyword, query.projectType, query.category, query.tag]);
    const update = (patch: Record<string, string | undefined>) => setParams(before => { const next = new URLSearchParams(before); for (const [key, value] of Object.entries(patch)) { if (value) next.set(key, value); else next.delete(key); } return next; }, { replace: true });
    const setDetail = (id: string) => { if (detail !== id) update({ workId: id || undefined }); };
    useEffect(() => { if (!list.loading && list.data && page > Math.max(1, list.data.pages)) update({ page: String(Math.max(1, list.data.pages)) }); }, [list.loading, list.data, page]);
    const search = (value: typeof filters) => setParams({ ...(size !== 12 && { size: String(size) }), ...(value.keyword.trim() && { keyword: value.keyword.trim() }), ...(value.projectType !== 'all' && { type: value.projectType }), ...(value.category.trim() && { category: value.category.trim() }), ...(value.tag.trim() && { tag: value.tag.trim() }) });
    const agentSearch = (keyword: string) => { const next = { ...filters, keyword }; setFilters(next); search(next); };
    const openPreview = (item: CommunityItem | CommunityDetail, snapshot?: CommunityDetail) => { setDetail(''); setPreview({ id: item.id, snapshot }); };
    const openCopy = (item: CommunityCopySource) => { setDetail(''); setPreview(null); setCopy(item); };
    const openRemove = (item: CommunityItem) => { setDetail(''); setPreview(null); setRemove(item); };
    useAgentHost(communityAgentHost({ route: location.pathname + location.search, search: agentSearch, refresh: () => refresh(value => value + 1), preview: item => openPreview(item), copy: openCopy,
        visit: async path => { await navigate(path); }, active: () => active.current && token.current === readToken() }));
    const submit = (event: FormEvent) => { event.preventDefault(); search(filters); };
    return <main className="workspace-list-page template-market community-page" aria-label="社区中心">
        {pendingError && <p role="alert" className="form-error">{pendingError}</p>}
        {pendingCopy && token.current === readToken() && <div role="status"><p>「{pendingCopy.sourceTitle}」有待确认的复制请求。作品下架后，已完成的复制仍可确认。</p>
            <Button size="sm" onClick={() => openCopy({ id: pendingCopy.communityId, title: pendingCopy.sourceTitle, description: pendingCopy.description })}>继续确认复制</Button></div>}
        <div className="workspace-list-toolbar"><form className="template-market-toolbar workspace-list-filters" aria-label="社区作品筛选" onSubmit={submit}>
            <Input aria-label="搜索社区作品" placeholder="搜索名称、描述或作者…" value={filters.keyword} onChange={event => setFilters(value => ({ ...value, keyword: event.target.value }))} />
            <Select label="社区作品类型" value={filters.projectType} onValueChange={value => setFilters(current => ({ ...current, projectType: value }))} options={[{ value: 'all', label: '全部类型' }, { value: '2d', label: '二维可视化' }, { value: '3d', label: '三维场景' }]} />
            <Input aria-label="社区作品分类" placeholder="分类" value={filters.category} onChange={event => setFilters(value => ({ ...value, category: event.target.value }))} />
            <Input aria-label="社区作品标签" placeholder="标签" value={filters.tag} onChange={event => setFilters(value => ({ ...value, tag: event.target.value }))} />
            <Button onClick={() => { setFilters(initialFilters(new URLSearchParams())); setParams({}); }}>重置</Button><Button type="submit" variant="primary">查询</Button>
        </form><div className="workspace-list-actions"><Button onClick={list.reload}>刷新</Button></div></div>
        {list.loading ? <div className="list-loading"><Spinner showLabel label="读取社区作品" /></div> : list.error ? <EmptyState title="社区作品读取失败" description={list.error} action={<Button onClick={list.reload}>重试</Button>} /> : !list.data?.records.length ? <EmptyState title="没有匹配的社区作品" description="调整筛选条件，或从已发布项目提交作品。" /> : <section className="template-market-grid" aria-label="社区作品列表">{list.data.records.map(item => <article className="project-card template-market-card" key={item.id}>
            <ProjectCover project={{ projectName: item.title, projectType: item.projectType === '3d' ? '3d' : '2d', coverImage: item.coverImage || undefined }} />
            <div className="template-market-body"><div className="template-market-badges"><Badge>{communityProjectType(item.projectType)}</Badge><Badge>{item.category || '未分类'}</Badge></div><h3>{item.title}</h3><p className="muted">{item.description || '暂无作品描述'}</p><small className="muted">{item.creatorName || '未知作者'} · 浏览 {item.viewCount || 0} · 复制 {item.copyCount || 0}</small>
                {Boolean(item.tags?.length) && <div className="community-tags">{item.tags?.map((tag, index) => <Badge key={tag + index}>{tag}</Badge>)}</div>}
                <div className="template-market-actions"><Button size="sm" onClick={() => setDetail(item.id)}>详情</Button><Button size="sm" onClick={() => openPreview(item)}>预览</Button><Button size="sm" variant="primary" onClick={() => openCopy(item)}>复制到我的项目</Button>{item.canManage && <Button size="sm" variant="ghost" onClick={() => openRemove(item)}>下架</Button>}</div>
            </div></article>)}</section>}
        <footer className="workspace-list-pagination"><span>共 {list.data?.total ?? 0} 个作品</span><div><Select label="社区每页条数" value={String(size)} onValueChange={value => update({ size: value, page: undefined })} options={[12, 24, 36].map(value => ({ value: String(value), label: value + ' 条 / 页' }))} /><Button size="sm" disabled={list.loading || page <= 1} onClick={() => update({ page: String(page - 1) })}>上一页</Button><span>{page} / {Math.max(1, list.data?.pages || 1)}</span><Button size="sm" disabled={list.loading || page >= (list.data?.pages || 1)} onClick={() => update({ page: String(page + 1) })}>下一页</Button></div></footer>
        {detail && !preview && !copy && !remove && <CommunityDetails key={detail} id={detail} close={() => setDetail('')} preview={item => openPreview(item, item)} copy={openCopy} remove={openRemove} />}
        {preview && <CommunityPreview key={preview.id} {...preview} close={() => setPreview(null)} copy={openCopy} />}
        {copy && <CommunityCopyDialog key={copy.id} item={copy} actorId={actorId} pendingChanged={setPendingCopy} close={() => setCopy(null)} created={async result => { await openProjectEditor(navigate, { id: result.projectId, projectType: result.projectType }); }} showProjects={() => { setCopy(null); void navigate('/glrich/items'); }} />}
        {remove && <CommunityRemove key={remove.id} item={remove} close={() => setRemove(null)} changed={() => refresh(value => value + 1)} />}
    </main>;
}
