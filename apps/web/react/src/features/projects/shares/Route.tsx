import { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Badge, Button, Dialog, DialogContent, EmptyState, Spinner } from '@w3d/ui';
import { useAuth } from '../../../app/auth';
import { fetchProject } from '../../../api/projects';
import {
    deleteProjectShare,
    fetchProjectShares,
    fetchShareReleases,
    setProjectShareStatus,
    type ManagedProjectShare
} from '../../../api/shares';
import { useResource } from '../../data/useResource';
import { ApprovalReview } from '../releases/ApprovalReview';
import { ShareForm } from './Form';
import { ShareLinks } from './Links';
import { ShareDemoLinks } from './demo/PairLinks';
import { projectShareUrl, shareDate, shareDisplayState, shareIsExpired } from './format';
import { useShareMutation } from './useMutation';
import './styles.css';

export function ProjectSharesRoute() {
    const { projectId = '' } = useParams(),
        auth = useAuth();
    const [params] = useSearchParams(), approvalId = params.get('approval');
    if (projectId && approvalId) return <ApprovalReview key={projectId + ':' + approvalId + ':' + auth.user?.id}
        projectId={projectId} approvalId={approvalId} mode="share" />;
    return <ShareWorkspace key={projectId + ':' + auth.user?.id} projectId={projectId} />;
}

function ShareWorkspace({ projectId }: { projectId: string }) {
    const navigate = useNavigate(), [params, setParams] = useSearchParams(), selected = params.get('shareId') || '',
        resource = useResource(projectId, (signal) => fetchProjectShares(projectId, signal)),
        project = useResource(projectId, (signal) => fetchProject(projectId, signal), Boolean(projectId));
    const releases = useResource(
        projectId,
        (signal) => fetchShareReleases(projectId, signal),
        project.data?.currentUserPermission === 'OWNER'
    );
    const action = useShareMutation(),
        [form, setForm] = useState<{ share?: ManagedProjectShare } | null>(null),
        [removing, setRemoving] = useState<ManagedProjectShare | null>(null),
        [notice, setNotice] = useState('');
    const records = resource.data || [],
        current = records.find((share) => share.id === selected) || (!selected ? records[0] : undefined);
    const canManage = Boolean(current?.canManage),
        { recover } = action;
    useEffect(() => {
        if (resource.data) recover();
    }, [resource.data, recover]);
    const select = (id?: string) => setParams(before => {
        const next = new URLSearchParams(before);
        if (id) next.set('shareId', id);
        else next.delete('shareId');
        return next;
    }, { replace: true });
    const changed = (id?: string) => {
        select(id);
        setNotice('分享列表已更新');
        resource.reload();
    };
    const refresh = () => {
        resource.reload();
        project.reload();
        releases.reload();
    };
    return (
        <main className="workspace-list-page project-shares" aria-label={projectId ? '项目分享' : '发布管理'} aria-busy={resource.loading || action.busy}>

            {notice && <p role="status">{notice}</p>}
            {(resource.error || action.error) && (
                <p role="alert" className="form-error">
                    {resource.error || action.error}
                </p>
            )}
            {action.uncertain && (
                <p role="status" className="form-error">
                    操作结果尚未确认，请刷新分享列表核对。
                </p>
            )}
            {projectId && project.data?.currentUserPermission === 'OWNER' && !releases.loading && !releases.data?.length && (
                <p className="muted">{releases.error || '请先在版本管理创建发布快照，再新建分享。'}</p>
            )}
            {current?.sourceProjectDeleted && <p className="muted">源工程已删除，此分享继续使用保留的发布快照。</p>}
            <div className={projectId ? 'share-workspace-grid' : ''}>
                <section aria-label="分享列表">
                    <div className="workspace-list-toolbar">
                        <span className="muted">
                            {projectId && (project.data?.projectName || current?.projectName) && <>{project.data?.projectName || current?.projectName} · </>}
                            共 {records.length} 条分享
                        </span>
                        <div className="workspace-list-actions">
                            <Button
                                disabled={action.busy}
                                onClick={() => {
                                    void navigate('/glrich/items');
                                }}
                            >
                                返回项目
                            </Button>
                            {projectId && project.data && (
                                <Button
                                    disabled={action.busy}
                                    onClick={() => {
                                        void navigate('/glrich/releases/' + encodeURIComponent(projectId));
                                    }}
                                >
                                    版本管理
                                </Button>
                            )}
                            <Button disabled={action.busy || resource.loading} onClick={refresh}>
                                刷新分享
                            </Button>
                            {projectId && (
                                <Button
                                    variant="primary"
                                    disabled={action.disabled || project.data?.currentUserPermission !== 'OWNER' || !releases.data?.length}
                                    onClick={() => setForm({})}
                                >
                                    新建分享
                                </Button>
                            )}
                        </div>
                    </div>
                    {resource.loading ? (
                        <div className="list-loading">
                            <Spinner showLabel label="读取分享列表" />
                        </div>
                    ) : !records.length ? (
                        <EmptyState title={resource.error ? '分享列表读取失败' : '暂无分享记录'} />
                    ) : (
                        <div className="project-table-wrap">
                            <table className="project-table">
                                <thead>
                                    <tr>
                                        <th>分享 / 工程</th>
                                        <th>版本</th>
                                        {!projectId && <th>所属用户</th>}
                                        <th>访问</th>
                                        {!projectId && <th>过期时间</th>}
                                        <th>状态</th>
                                        <th>操作</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {records.map((share) => (
                                        <tr key={share.id} data-selected={current?.id === share.id || undefined}>
                                            <td>
                                                <strong>{share.shareName || share.shareCode}</strong>
                                                <small>{share.projectName}</small>
                                            </td>
                                            <td>v{share.releaseVersionNo ?? share.version ?? '—'}</td>
                                            {!projectId && <td>{share.ownerName || share.ownerUsername || '—'}</td>}
                                            <td>
                                                {share.visitCount} / {share.maxVisitCount ?? '不限'}
                                            </td>
                                            {!projectId && <td>{shareDate(share.expireTime)}</td>}
                                            <td>
                                                <Badge tone={shareDisplayState(share).tone}>
                                                    {shareDisplayState(share).label}
                                                </Badge>
                                            </td>
                                            <td>
                                                {!projectId && !share.canManage ? <Button asChild size="sm">
                                                    <a href={projectShareUrl(share.shareCode)} target="_blank" rel="noopener noreferrer">打开分享</a>
                                                </Button> : <Button
                                                    size="sm"
                                                    disabled={action.busy}
                                                    onClick={() => {
                                                        if (projectId) select(share.id);
                                                        else void navigate('/glrich/shares/' + encodeURIComponent(share.projectId) + '?' + new URLSearchParams({ shareId: share.id }));
                                                    }}
                                                >
                                                    {projectId ? '查看详情' : '管理分享'}
                                                </Button>}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </section>
                {projectId && selected && !current && !resource.loading && !resource.error && <EmptyState title="所选分享已不可用" description="请从列表选择一条分享。" />}
                {projectId && current && (
                    <section className="share-detail" aria-label="分享详情">
                        <div className="section-heading">
                            <h2>{current.shareName || current.shareCode}</h2>
                            <Badge tone={current.hasPassword ? 'warning' : 'neutral'}>
                                {current.hasPassword ? '密码访问' : '公开访问'}
                            </Badge>
                        </div>
                        <dl className="share-facts">
                            <div>
                                <dt>分享码</dt>
                                <dd>{current.shareCode}</dd>
                            </div>
                            <div>
                                <dt>绑定版本</dt>
                                <dd>v{current.releaseVersionNo ?? current.version ?? '—'}</dd>
                            </div>
                            <div>
                                <dt>过期时间</dt>
                                <dd>{shareDate(current.expireTime)}</dd>
                            </div>
                            <div>
                                <dt>访问次数</dt>
                                <dd>
                                    {current.visitCount} / {current.maxVisitCount ?? '不限'}
                                </dd>
                            </div>
                            <div className="share-address">
                                <dt>访问地址</dt>
                                <dd>
                                    <a href={projectShareUrl(current.shareCode)} target="_blank" rel="noopener noreferrer">
                                        {projectShareUrl(current.shareCode)}
                                    </a>
                                </dd>
                            </div>
                        </dl>
                        <div className="project-filters">
                            <Button
                                disabled={action.busy}
                                onClick={() => {
                                    void action.run(
                                        () => navigator.clipboard.writeText(projectShareUrl(current.shareCode)),
                                        () => setNotice('分享地址已复制')
                                    );
                                }}
                            >
                                复制地址
                            </Button>
                            <Button disabled={!canManage || action.disabled} onClick={() => setForm({ share: current })}>
                                编辑分享
                            </Button>
                            <Button
                                disabled={!canManage || action.disabled}
                                onClick={() => {
                                    void action.run(
                                        () => setProjectShareStatus(current.id, current.status === 1 ? 0 : 1),
                                        () => changed(current.id)
                                    );
                                }}
                            >
                                {current.status === 1 ? '停用分享' : '启用分享'}
                            </Button>
                            {shareIsExpired(current) && <span className="muted" role="status">分享已过期，可在编辑分享中调整有效期。</span>}
                            <Button variant="danger" disabled={!canManage || action.disabled} onClick={() => setRemoving(current)}>
                                删除分享
                            </Button>
                        </div>
                        <ShareDemoLinks key={current.id + ':' + (current.updatedAt || '')} share={current} />
                        <ShareLinks key={current.id + ':' + (current.releaseId || '')} share={current} canManage={canManage} />
                    </section>
                )}
            </div>
            {form && (
                <ShareForm
                    projectId={projectId}
                    share={form.share}
                    releases={releases.data || []}
                    close={() => setForm(null)}
                    changed={changed}
                />
            )}
            <Dialog
                open={Boolean(removing)}
                onOpenChange={(open) => {
                    if (!open && !action.busy) setRemoving(null);
                }}
            >
                <DialogContent
                    title="删除分享"
                    description={'确认删除分享 ' + (removing?.shareName || removing?.shareCode || '') + '？访问地址将失效。'}
                >
                    <div className="dialog-actions">
                        <Button disabled={action.busy} onClick={() => setRemoving(null)}>
                            取消
                        </Button>
                        <Button
                            variant="danger"
                            disabled={action.disabled}
                            onClick={() => {
                                if (removing)
                                    void action.run(
                                        () => deleteProjectShare(removing.id),
                                        () => {
                                            setRemoving(null);
                                            changed();
                                        }
                                    );
                            }}
                        >
                            确认删除分享
                        </Button>
                    </div>
                    {action.error && (
                        <p role="alert" className="form-error">
                            {action.error}
                        </p>
                    )}
                </DialogContent>
            </Dialog>
        </main>
    );
}
