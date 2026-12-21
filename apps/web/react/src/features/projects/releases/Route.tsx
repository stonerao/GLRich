import { useEffect, useState, useSyncExternalStore } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Badge, Button, Dialog, DialogContent, EmptyState, Spinner, Textarea } from '@w3d/ui';
import { createReleaseController, formatReleaseDate, isPublishedRelease, releaseSummary, type W3DRelease, type W3DReleaseController, type W3DReleaseHost } from '@w3d/editor-w3d-react/host';
import { ApiError, readToken } from '../../../api/client';
import { fetchProject, type Project } from '../../../api/projects';
import { createW3DReleaseHost } from '../../../api/w3d-releases';
import { ApprovalReview } from './ApprovalReview';
import './styles.css';

export function ProjectReleasesRoute() {
    const { projectId = '' } = useParams(), navigate = useNavigate();
    const [query] = useSearchParams(), approvalId = query.get('approval');
    if (projectId && approvalId) return <ApprovalReview key={projectId + '/' + approvalId} projectId={projectId} approvalId={approvalId} />;
    return projectId ? <ReleaseWorkspace key={projectId} projectId={projectId} /> : <main className="project-hub"><EmptyState title="请选择要管理版本的项目" action={<Button onClick={() => { void navigate('/glrich/items'); }}>返回项目</Button>} /></main>;
}

function ReleaseWorkspace({ projectId }: { projectId: string }) {
    const [controller, setController] = useState<W3DReleaseController | null>(null), [project, setProject] = useState<Project | null>(null), [uncertain, setUncertain] = useState(false);
    useEffect(() => {
        let active = true;
        const token = readToken(), api = createW3DReleaseHost(() => undefined);
        const guard = () => {
            if (!active) throw new DOMException('版本工作区已关闭', 'AbortError');
            if (readToken() !== token) throw Error('登录身份已变化，请重新打开版本管理');
        };
        async function mutate<T>(operation: () => Promise<T>) {
            guard();
            try { return await operation(); }
            catch (reason) {
                if (active && reason instanceof ApiError && (reason.status === 0 || reason.status >= 500)) setUncertain(true);
                throw reason;
            }
        }
        const host: W3DReleaseHost = {
            ...api,
            project: async (id, signal) => {
                guard();
                const value = await fetchProject(id, signal);
                guard();
                signal.throwIfAborted();
                if (!Number.isInteger(value.draftRevision)) throw new Error('项目版本读取失败，请刷新版本管理');
                setProject(value);
                return value;
            },
            create: (data, signal) => mutate(() => api.create(data, signal)),
            publish: (data, signal) => mutate(() => api.publish(data, signal)),
            restore: (data, signal) => mutate(() => api.restore(data, signal))
        };
        const current = createReleaseController({ projectId, host, save: async () => guard(), isDirty: () => false });
        setController(current); void current.load();
        return () => { active = false; current.dispose(); };
    }, [projectId]);
    return controller ? <ReleaseContent project={project} controller={controller} uncertain={uncertain} recovered={() => setUncertain(false)} /> : <main className="project-hub"><Spinner label="准备版本管理" /></main>;
}

function ReleaseContent({ project, controller, uncertain, recovered }: { project: Project | null; controller: W3DReleaseController; uncertain: boolean; recovered(): void }) {
    const navigate = useNavigate(), state = useSyncExternalStore(controller.subscribe, controller.getSnapshot);
    const [remark, setRemark] = useState(''), [confirmation, setConfirmation] = useState<{ kind: 'publish_release' | 'restore_release'; release: W3DRelease; expectedRevision?: number } | null>(null);
    const summary = releaseSummary(state, false), canManage = ['OWNER', 'EDIT'].includes(project?.currentUserPermission || '');
    const disabled = state.busy || state.loading || !state.project || !canManage || uncertain;
    const refresh = async () => { await controller.load(); if (!controller.getSnapshot().error) recovered(); };
    const create = async (publishNow: boolean) => { const value = remark; if (await controller.execute({ type: 'create_release', versionRemark: value, publishNow })) setRemark(previous => previous === value ? '' : previous); };
    const confirm = () => {
        if (!confirmation) return;
        const { kind, release, expectedRevision } = confirmation;
        setConfirmation(null);
        void controller.execute({ type: kind, releaseId: release.id, expectedRevision });
    };
    return <main className="workspace-list-page project-releases" aria-label="版本管理" aria-busy={state.busy || state.loading}>
        <header className="workspace-list-toolbar"><span className="muted">{project?.projectName}</span><div className="workspace-list-actions"><Button disabled={state.busy} onClick={() => { void navigate('/glrich/items'); }}>返回项目</Button><Button disabled={state.busy || project?.currentUserPermission !== 'OWNER'} onClick={() => { if (project) void navigate('/glrich/shares/' + encodeURIComponent(project.id)); }}>分享管理</Button><Button disabled={state.busy || state.loading} onClick={() => { void refresh(); }}>刷新</Button></div></header>
        <dl className="project-release-summary"><div><dt>当前线上版本</dt><dd>{state.project ? summary.current : '—'}</dd></div><div><dt>最新版本</dt><dd>{state.project ? summary.latest : '—'}</dd></div><div><dt>草稿状态</dt><dd>{state.project ? summary.draft : '—'}</dd></div><div><dt>最近发布时间</dt><dd>{state.project ? summary.publishedAt : '—'}</dd></div></dl>
        <section className="project-release-create" aria-label="创建发布版本"><div><h2>创建新版本</h2><p className="muted">创建版本使用已保存的工程草稿。请先在编辑器保存本次修改。</p></div><Textarea aria-label="版本说明" rows={3} disabled={disabled} value={remark} onChange={event => setRemark(event.target.value)} placeholder="填写本次更新内容" /><div className="dialog-actions"><Button disabled={disabled} onClick={() => { void create(false); }}>创建版本</Button><Button variant="primary" disabled={disabled} onClick={() => { void create(true); }}>创建并发布</Button></div></section>
        {project && !canManage && <p role="status" className="muted">当前项目为只读权限。</p>}
        {state.error && <p role="alert" className="form-error">{state.error}</p>}
        {state.notice && <p role="status">{state.notice}</p>}
        {uncertain && <p role="status" className="form-error">操作结果尚未确认，请刷新版本列表核对后再执行下一步。</p>}
        <section aria-label="版本列表"><div className="section-heading"><h2>版本列表 <span className="count">{state.releases.length}</span></h2>{state.busy && <Spinner label="正在处理版本操作" />}</div>{state.loading ? <div className="list-loading"><Spinner showLabel label="读取版本记录" /></div> : !state.releases.length ? <EmptyState title={state.error ? '版本信息暂不可用' : '暂无版本记录'} /> : <div className="project-table-wrap"><table className="project-table"><thead><tr><th>版本</th><th>版本说明</th><th>状态</th><th>创建时间</th><th>操作</th></tr></thead><tbody>{state.releases.map(release => <tr key={release.id}>
            <td><strong>{release.versionName}</strong></td><td className="project-release-remark">{release.versionRemark || '—'}</td><td><Badge tone={isPublishedRelease(release) ? 'success' : 'neutral'}>{isPublishedRelease(release) ? '当前线上' : '历史版本'}</Badge></td><td>{formatReleaseDate(release.createdAt)}</td><td><div className="project-filters">{project && <Button size="sm" disabled={state.busy || state.loading} onClick={() => {
                const query = new URLSearchParams({ releaseId: release.id }), route = project.projectType === '3d' ? 'w3d-preview' : 'chart/preview';
                void navigate('/glrich/' + route + '/' + encodeURIComponent(project.id) + '?' + query);
            }}>预览</Button>}<Button size="sm" disabled={disabled || isPublishedRelease(release)} onClick={() => setConfirmation({ kind: 'publish_release', release })}>设为线上</Button><Button size="sm" disabled={disabled} onClick={() => setConfirmation({ kind: 'restore_release', release, expectedRevision: state.project?.draftRevision })}>恢复草稿</Button></div></td>
        </tr>)}</tbody></table></div>}</section>
        <Dialog open={Boolean(confirmation)} onOpenChange={open => { if (!open) setConfirmation(null); }}><DialogContent title={confirmation?.kind === 'restore_release' ? '恢复草稿' : '设为线上版本'} description={confirmation?.kind === 'restore_release' ? `确认将 ${confirmation.release.versionName} 恢复为当前草稿吗？这会覆盖当前草稿内容。` : `确认将 ${confirmation?.release.versionName || ''} 设为当前线上版本吗？`}><div className="dialog-actions"><Button onClick={() => setConfirmation(null)}>取消</Button><Button variant="primary" disabled={disabled} onClick={confirm}>{confirmation?.kind === 'restore_release' ? '确认恢复' : '确认发布'}</Button></div></DialogContent></Dialog>
    </main>;
}
