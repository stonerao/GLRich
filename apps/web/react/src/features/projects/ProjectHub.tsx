import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ChevronLeft, ChevronRight, FolderOpen, Plus, Search, Upload } from 'lucide-react';
import { Badge, Button, Checkbox, EmptyState, IconButton, Input, Select, Spinner } from '@w3d/ui';
import { copyProject, fetchProjects, type PageResult, type Project } from '../../api/projects';
import { downloadProject } from '../../api/project-transfer';
import { ApiError, readToken } from '../../api/client';
import { useWorkspacePermission } from '../../app/permissions';
import { useAuth } from '../../app/auth';
import { ProjectDeleteDialog, ProjectDialog, ProjectMenu, type ProjectDialogState } from './ProjectActions';
import { useAgentHost } from '../agent/Provider';
import { projectAgentHost } from '../agent/hosts/project';
import { TemplateProjectDialog } from './templates/CreateDialog';
import { TemplatePublishDialog } from './templates/PublishDialog';
import { ProjectCollaborators } from './collaborators/Manager';
import { ProjectImport } from './ProjectImport';
import { CommunityPublish } from './community/Publish';
import { projectMutationUncertain } from './mutation';
import { clearPending, readPending, savePending, type PendingCopy } from './pendingCreation';
import { openProjectEditor, projectEditorUrl } from './routes';
import { desktopPackagingAvailable, desktopTabs } from '../../desktop/tabs';
import type { MouseEvent } from 'react';

const PackageDialog = import.meta.env?.MODE === 'desktop' ? lazy(() => import('./packaging/Dialog')) : null;
const canEdit = (project: Project) => project.currentUserPermission === 'OWNER' || project.currentUserPermission === 'EDIT';
const hasOnlineVersion = (project: Project) => Boolean(project.currentPublishedVersionNo || project.currentPublishedReleaseId);
const projectPreviewUrl = (project: Project) => {
    const id = encodeURIComponent(project.id);
    if (project.projectType !== '3d') return '/glrich/chart/preview/' + id;
    return '/glrich/w3d-preview/' + id + (canEdit(project) && hasOnlineVersion(project) ? '' : '?mode=draft');
};
const permissionLabels = { OWNER: '所有者', EDIT: '可编辑', VIEW: '只读', ADMIN: '管理员可见' };
function openProjectLink(event: MouseEvent<HTMLAnchorElement>, title: string) {
    const desktop = desktopTabs();
    if (!desktop || event.button > 1) return;
    event.preventDefault();
    desktop.open(event.currentTarget.href, title);
}
const statusOptions = [{ value: 'all', label: '全部状态' }, { value: '0', label: '草稿' }, { value: '1', label: '已发布' }, { value: '2', label: '已归档' }];
const sizeOptions = [10, 12, 20, 30, 40].map(size => ({ value: String(size), label: `${size} 项 / 页` }));
const formatDate = (value?: string) => {
    if (!value) return '—';
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? value : date.toLocaleString('zh-CN', { hour12: false });
};
function ProjectStatusBadge({ project }: { project: Project }) {
    if (project.status === 2) return <Badge className="project-archived-badge">已归档</Badge>;
    if (hasOnlineVersion(project) || project.status === 1) {
        return project.hasUnpublishedChanges ? <Badge tone="warning">有未发布修改</Badge> : <Badge tone="success">已发布</Badge>;
    }
    return <Badge>草稿</Badge>;
}

export function ProjectHub() {
    const location = useLocation(), navigate = useNavigate(), permission = useWorkspacePermission(), actor = permission.actor;
    const actorId = useAuth().user?.id ?? '';
    const identityChanged = permission.identityChanged || !actor || readToken() !== actor;
    const [savedCopy] = useState(() => {
        try { return { pending: actorId ? readPending(actorId, 'copy') : null, error: '' }; }
        catch (reason) { return { pending: null, error: reason instanceof Error ? reason.message : '无法读取待确认的复制请求' }; }
    });
    const [query, setQuery] = useState('');
    const [owner, setOwner] = useState('');
    const [type, setType] = useState('all');
    const [statusFilter, setStatusFilter] = useState('all');
    const [permissionFilter, setPermissionFilter] = useState('all');
    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(12);
    const [revision, refresh] = useState(0);
    const [data, setData] = useState<PageResult<Project>>({ records: [], total: 0, current: 1, size: 12, pages: 0 });
    const [loadedKey, setLoadedKey] = useState('');
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [actionError, setActionError] = useState(savedCopy.error);
    const [actionNotice, setActionNotice] = useState('');
    const [dialog, setDialog] = useState<ProjectDialogState | null>(null);
    const [packaging, setPackaging] = useState<{ project: Project; actor: string; returnFocus: HTMLButtonElement | null } | null>(null);
    const [selection, setSelection] = useState<string[]>([]);
    const [deletion, setDeletion] = useState<{ actor: string; projects: Project[] } | null>(null);
    const [templateDialog, setTemplateDialog] = useState(false);
    const [publishingTemplate, setPublishingTemplate] = useState<Project | null>(null);
    const [publishingCommunity, setPublishingCommunity] = useState<Project | null>(null);
    const [collaborators, setCollaborators] = useState<Project | null>(null);
    const [importing, setImporting] = useState(false), [exporting, setExporting] = useState(false), [copying, setCopying] = useState(false);
    const [pendingCopy, setPendingCopy] = useState<PendingCopy | null>(savedCopy.pending);
    const exportInFlight = useRef(false), copyInFlight = useRef(false), mounted = useRef(false);
    const listKey = JSON.stringify([actor, query, owner, type, statusFilter, permissionFilter, page, pageSize, revision]);
    const currentList = useRef(listKey);
    const previousSearch = useRef({ query, owner });
    currentList.current = listKey;
    const listReady = loadedKey === listKey && !loading && !error;
    const filtered = Boolean(query.trim() || owner.trim() || type !== 'all' || statusFilter !== 'all' || permissionFilter !== 'all');
    const eligible = listReady ? data.records.filter(project => project.currentUserPermission === 'OWNER') : [];
    const selected = eligible.filter(project => selection.includes(project.id));
    const pages = Math.max(data.pages, 1);
    useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
    useAgentHost(projectAgentHost({ route: location.pathname + location.search, search: value => { setQuery(value); setPage(1); }, refresh: () => refresh(value => value + 1), visit: async path => { await navigate(path); }, template: setPublishingTemplate, community: setPublishingCommunity, active: () => mounted.current && Boolean(actor) && readToken() === actor, importProject: () => setImporting(true) }));
    useEffect(() => {
        if (identityChanged) return;
        const controller = new AbortController();
        const searchChanged = query !== previousSearch.current.query || owner !== previousSearch.current.owner;
        previousSearch.current = { query, owner };
        const current = () => !controller.signal.aborted && readToken() === actor && currentList.current === listKey;
        setSelection([]);
        setLoading(true);
        setError('');
        const timer = window.setTimeout(() => {
            if (!current()) return;
            fetchProjects({
                pageNum: page, pageSize, projectName: query.trim() || undefined, ownerKeyword: owner.trim() || undefined,
                projectType: type === 'all' ? undefined : type,
                status: statusFilter === 'all' ? undefined : Number(statusFilter),
                permission: permissionFilter === 'all' ? undefined : permissionFilter as Project['currentUserPermission']
            }, controller.signal)
                .then(value => {
                    if (!current()) return;
                    if (!value || !Array.isArray(value.records) || !Number.isFinite(value.total) || !Number.isFinite(value.pages)) throw Error('项目列表返回内容不完整');
                    if (page > Math.max(value.pages, 1)) { setPage(Math.max(value.pages, 1)); return; }
                    setData(value);
                    setLoadedKey(listKey);
                }).catch(reason => {
                    if (current()) setError(reason instanceof ApiError && reason.status === 0
                        ? '无法连接项目服务，请检查网络后重试。'
                        : reason instanceof Error ? reason.message : '加载项目失败');
                })
                .finally(() => { if (current()) setLoading(false); });
        }, searchChanged ? 180 : 0);
        return () => { controller.abort(); window.clearTimeout(timer); };
    }, [query, owner, type, page, pageSize, statusFilter, permissionFilter, listKey, actor, identityChanged]);
    const reviewProjects = () => {
        setQuery(''); setOwner(''); setType('all'); setStatusFilter('all'); setPermissionFilter('all');
        setPage(1); refresh(value => value + 1);
    };
    const chooseDeletion = (projects: Project[]) => {
        if (!listReady || !projects.length || identityChanged || readToken() !== actor) return;
        setActionNotice('');
        setDeletion({ actor, projects });
    };
    const copied = async (project: Pick<Project, 'id' | 'projectName'>) => {
        if (copyInFlight.current) return;
        if (!actor || !actorId || readToken() !== actor) { setActionError('登录身份已变化，请切回原账号后重新操作'); return; }
        copyInFlight.current = true; setCopying(true);
        setActionError('');
        const unknown = () => setActionError('复制结果尚未确认，可继续确认同一次请求。');
        let sent = false;
        try {
            const request = pendingCopy ?? savePending({ kind: 'copy', actorId, requestId: crypto.randomUUID(), sourceId: project.id, sourceName: project.projectName });
            setPendingCopy(request);
            if (request.sourceId !== project.id) { setActionError('请先确认上一次复制请求。'); return; }
            sent = true;
            const id = await copyProject(request.sourceId, request.requestId);
            if (!mounted.current) return;
            if (readToken() !== actor || typeof id !== 'string' || !id.trim()) { unknown(); return; }
            clearPending(request); setPendingCopy(null);
            refresh(value => value + 1);
        } catch (reason) {
            if (!mounted.current) return;
            if (!sent) setActionError(reason instanceof Error ? reason.message : '无法保存待确认记录');
            else if (readToken() !== actor || projectMutationUncertain(reason)) unknown();
            else setActionError(reason instanceof Error ? reason.message : '复制失败');
        } finally { copyInFlight.current = false; if (mounted.current) setCopying(false); }
    };
    const discardCopy = () => {
        if (!pendingCopy) return;
        try { clearPending(pendingCopy); setPendingCopy(null); setActionError(''); }
        catch (reason) { setActionError(reason instanceof Error ? reason.message : '无法清除待确认记录'); }
    };
    const exported = async (project: Project) => {
        if (exportInFlight.current) return;
        if (!actor || readToken() !== actor) { setActionError('登录身份已变化，请切回原账号后重新操作'); return; }
        exportInFlight.current = true; setExporting(true); setActionError(''); setActionNotice('');
        try { await downloadProject(project.id); }
        catch (reason) { if (mounted.current) setActionError(reason instanceof Error ? reason.message : '导出项目失败'); }
        finally { exportInFlight.current = false; if (mounted.current) setExporting(false); }
    };
    const actions = (project: Project) => <ProjectMenu project={project}
        onRename={returnFocus => setDialog({ mode: 'rename', project, returnFocus })} onDelete={() => chooseDeletion([project])}
        onCopy={() => { void copied(project); }} copying={copying} onExport={() => { void exported(project); }} exporting={exporting}
        onPackage={desktopPackagingAvailable() ? returnFocus => setPackaging({ project, actor, returnFocus }) : undefined}
        onTemplate={() => setPublishingTemplate(project)} onCommunity={() => setPublishingCommunity(project)} onReleases={() => { void navigate('/glrich/releases/' + encodeURIComponent(project.id)); }} onShares={() => { void navigate('/glrich/shares/' + encodeURIComponent(project.id)); }} onCollaborators={() => setCollaborators(project)} />;
    return <main className="project-hub workspace-list-page" aria-label="项目中枢">
        {identityChanged ? <EmptyState title="登录状态已变化" description="请切回原账号或刷新工作台后继续。" /> : <>
        {actionError && <p className="form-error" role="alert">{actionError}</p>}
        {actionNotice && <p role="status">{actionNotice}</p>}
        {pendingCopy && <div role="status"><p>「{pendingCopy.sourceName}」有一条待确认的复制请求；清除记录前请先核对项目列表。</p>
            <Button size="sm" disabled={copying} onClick={() => { void copied({ id: pendingCopy.sourceId, projectName: pendingCopy.sourceName }); }}>继续确认复制</Button>
            <Button size="sm" disabled={copying} onClick={discardCopy}>清除待确认记录</Button></div>}
        {copying && <p role="status">正在复制项目…</p>}
        {exporting && <p role="status">正在导出项目…</p>}
        <section aria-label="全部项目">
            <div className="workspace-list-toolbar">
                <div className="workspace-list-filters project-list-filters" role="group" aria-label="项目筛选">
                    <div className="search-field"><Search size={15} /><Input aria-label="搜索项目" placeholder="搜索项目名称" value={query}
                        onChange={event => { setQuery(event.target.value); setPage(1); }} /></div>
                    <Input aria-label="搜索创建人" placeholder="按创建人搜索" value={owner} onChange={event => { setOwner(event.target.value); setPage(1); }} />
                    <Select label="项目类型" value={type} onValueChange={value => { setType(value); setPage(1); }}
                        options={[{ value: 'all', label: '全部类型' }, { value: '2d', label: '二维可视化' }, { value: '3d', label: '三维场景' }]} />
                    <Select label="项目状态" value={statusFilter} options={statusOptions} onValueChange={value => { setStatusFilter(value); setPage(1); }} />
                    <Select label="项目权限" value={permissionFilter} options={[{ value: 'all', label: '全部权限' }, ...Object.entries(permissionLabels).map(([value, label]) => ({ value, label }))]} onValueChange={value => { setPermissionFilter(value); setPage(1); }} />
                    <Button disabled={!filtered} onClick={reviewProjects}>重置</Button>
                </div>
                <div className="workspace-list-actions" role="group" aria-label="项目创建与导入">
                    <Button onClick={() => setImporting(true)}><Upload size={16} />导入项目</Button>
                    <Button onClick={() => setTemplateDialog(true)}>从模板创建</Button>
                    <Button variant="primary" onClick={() => setDialog({ mode: 'create' })}><Plus size={16} />创建项目</Button>
                </div>
            </div>
            {selected.length > 0 && <div className="project-selection"><p role="status">已选择 {selected.length} 个项目</p><div className="project-filters">
                <Button size="sm" onClick={() => setSelection([])}>取消选择</Button>
                <Button size="sm" variant="danger" onClick={() => chooseDeletion(selected)}>删除所选</Button>
            </div></div>}
            <div className="project-table-wrap" role="region" aria-label="项目列表" tabIndex={0} aria-busy={!listReady && !error}>
                {error ? <EmptyState title="项目加载失败" description={error}
                    action={<Button onClick={() => refresh(value => value + 1)}>重试</Button>} /> :
                    !listReady ? <div className="list-loading"><Spinner showLabel label="加载项目" /></div> :
                        !data.records.length ? <EmptyState title={filtered ? '没有匹配的项目' : '创建你的第一个项目'}
                            description={filtered ? '调整筛选条件后再试。' : '从一个可视化页面或三维场景开始。'}
                            action={!filtered && <Button onClick={() => setDialog({ mode: 'create' })}><Plus size={15} />创建项目</Button>} /> :
                            <table className="project-table project-list-table"><thead><tr>
                                <th><Checkbox aria-label="选择本页所有可删除项目" disabled={!eligible.length}
                                    checked={selected.length > 0 && (selected.length === eligible.length ? true : 'indeterminate')}
                                    onCheckedChange={checked => setSelection(checked === true ? eligible.map(project => project.id) : [])} /></th>
                                <th className="project-list-name">项目名称</th><th>类型</th><th>状态</th><th>页面</th><th className="project-list-owner">创建人</th><th>权限</th>
                                <th>草稿更新时间</th><th>线上版本</th><th>发布时间</th><th>操作</th>
                            </tr></thead><tbody>{data.records.map(project => <tr key={project.id}>
                                    <td><Checkbox aria-label={'选择' + project.projectName} disabled={project.currentUserPermission !== 'OWNER'} checked={selection.includes(project.id)}
                                        onCheckedChange={checked => setSelection(ids => checked === true ? [...ids, project.id] : ids.filter(id => id !== project.id))} /></td>
                                    <td><Link to={canEdit(project) ? projectEditorUrl(project) : projectPreviewUrl(project)} target={canEdit(project) ? '_blank' : undefined} rel={canEdit(project) ? 'noreferrer' : undefined} className="project-name"
                                        onClick={event => openProjectLink(event, project.projectName)} onAuxClick={event => openProjectLink(event, project.projectName)}><FolderOpen size={17} /><span>{project.projectName}</span></Link></td>
                                    <td><Badge data-project-type={project.projectType ?? '2d'}>{project.projectType === '3d' ? '3D 场景' : '2D 页面'}</Badge></td>
                                    <td><ProjectStatusBadge project={project} /></td>
                                    <td>{project.pageCount ?? 0}</td><td className="project-list-owner">{project.ownerName || project.ownerUsername || '—'}</td>
                                    <td>{project.currentUserPermission ? permissionLabels[project.currentUserPermission] : '—'}</td>
                                    <td className="project-list-time">{formatDate(project.draftUpdatedAt || project.updateTime)}</td><td>{project.currentPublishedVersionNo ? 'v' + project.currentPublishedVersionNo : '—'}</td>
                                    <td className="project-list-time">{formatDate(project.publishTime)}</td>
                                    <td><div className="project-row-actions">
                                        {project.projectType === '3d' || project.pageCount > 0 ? <Button asChild size="sm" variant="ghost"><Link to={projectPreviewUrl(project)} target="_blank" rel="noreferrer"
                                            onClick={event => openProjectLink(event, project.projectName + ' · 预览')} onAuxClick={event => openProjectLink(event, project.projectName + ' · 预览')} aria-label={project.projectName + '的预览'}>预览</Link></Button> :
                                            <Button size="sm" variant="ghost" disabled title="项目中没有页面">预览</Button>}
                                        {canEdit(project) && <><Button asChild size="sm" variant="ghost"><Link to={projectEditorUrl(project)} target="_blank" rel="noreferrer"
                                            onClick={event => openProjectLink(event, project.projectName)} onAuxClick={event => openProjectLink(event, project.projectName)} aria-label="编辑（在新标签页打开）">编辑</Link></Button>
                                            <Button asChild size="sm" variant="ghost"><Link to={'/glrich/releases/' + encodeURIComponent(project.id)}>发布</Link></Button></>}
                                        {actions(project)}
                                    </div></td>
                                </tr>)}</tbody></table>}
            </div>
            {listReady && <footer className="workspace-list-pagination"><span>共 {data.total} 个项目</span><div>
                <Select label="每页项目数" value={String(pageSize)} options={sizeOptions} onValueChange={value => { setPageSize(Number(value)); setPage(1); }} />
                <IconButton label="上一页" disabled={page <= 1} onClick={() => setPage(value => value - 1)}><ChevronLeft size={15} /></IconButton>
                <span>{page} / {pages}</span><IconButton label="下一页" disabled={page >= pages} onClick={() => setPage(value => value + 1)}><ChevronRight size={15} /></IconButton>
                {pages > 1 && <form onSubmit={event => {
                    event.preventDefault();
                    const next = Number(new FormData(event.currentTarget).get('page'));
                    if (Number.isInteger(next) && next >= 1 && next <= pages) setPage(next);
                }}><Input key={page} name="page" type="number" min={1} max={pages} defaultValue={page} required aria-label="跳转页码" /><Button size="sm" type="submit">跳转</Button></form>}
            </div></footer>}
        </section>
        </>}
        {PackageDialog && packaging && !identityChanged && packaging.actor === actor && <Suspense fallback={<Spinner label="加载打包配置" />}>
            <PackageDialog {...packaging} close={() => setPackaging(null)} />
        </Suspense>}
        {deletion && !identityChanged && deletion.actor === actor && <ProjectDeleteDialog projects={deletion.projects} actor={deletion.actor}
            close={() => setDeletion(null)} finished={deleted => {
                setActionNotice(deleted > 0 ? `已删除 ${deleted} 个项目` : '');
                setSelection([]); refresh(value => value + 1);
            }} />}
        {dialog && <ProjectDialog key={dialog.mode + ('project' in dialog ? dialog.project.id : '')} state={dialog}
            actor={actor} actorId={actorId} identityChanged={identityChanged} close={() => setDialog(null)} onComplete={created => {
                refresh(value => value + 1);
                if (created) void openProjectEditor(navigate, created);
            }} onReview={reviewProjects} />}
        {templateDialog && <TemplateProjectDialog close={() => setTemplateDialog(false)} created={async result => { refresh(value => value + 1); await openProjectEditor(navigate, { id: result.projectId, projectType: result.projectType === '3d' ? '3d' : '2d' }); }} />}
        {publishingTemplate && <TemplatePublishDialog key={publishingTemplate.id} project={publishingTemplate} close={() => setPublishingTemplate(null)} view={(name, id) => {
            setPublishingTemplate(null);
            const query = new URLSearchParams(id ? { source: 'USER', templateId: id } : { source: 'USER', keyword: name });
            void navigate('/glrich/template-market?' + query);
        }} />}
        {publishingCommunity && <CommunityPublish key={publishingCommunity.id} project={publishingCommunity} close={() => setPublishingCommunity(null)} view={(name, id) => {
            setPublishingCommunity(null);
            const query = new URLSearchParams(id ? { workId: id } : { keyword: name });
            void navigate('/glrich/community-center?' + query);
        }} />}
        {collaborators && <ProjectCollaborators key={collaborators.id} project={collaborators} close={() => setCollaborators(null)} changed={() => refresh(value => value + 1)} />}
        {importing && <ProjectImport actor={actor} actorId={actorId} identityChanged={identityChanged} close={() => setImporting(false)} imported={reviewProjects} review={reviewProjects} />}
    </main>;
}
