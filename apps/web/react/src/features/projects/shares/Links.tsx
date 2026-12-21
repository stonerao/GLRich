import { useEffect, useState } from 'react';
import { Badge, Button, Dialog, DialogContent, EmptyState, Spinner } from '@w3d/ui';
import { deleteShareLink, fetchShareLinks, setShareLinkStatus, type ManagedProjectShare, type ShareLinkVO } from '../../../api/shares';
import { useResource } from '../../data/useResource';
import { ShareLinkForm } from './LinkForm';
import { shareDate, shareDisplayState, shortShareUrl } from './format';
import { useShareMutation } from './useMutation';

export function ShareLinks({ share, canManage }: { share: ManagedProjectShare; canManage: boolean }) {
    const resource = useResource(share.id, (signal) => fetchShareLinks(share.id, signal), canManage),
        action = useShareMutation();
    const [form, setForm] = useState<{ link?: ShareLinkVO } | null>(null),
        [removing, setRemoving] = useState<ShareLinkVO | null>(null),
        [notice, setNotice] = useState('');
    const { recover } = action;
    useEffect(() => {
        if (resource.data) recover();
    }, [resource.data, recover]);
    const changed = () => {
        setNotice('短链已更新');
        resource.reload();
    };
    return (
        <section className="share-links" aria-label="短链管理">
            <div className="section-heading">
                <h2>短链管理</h2>
                <div className="project-filters">
                    <Button size="sm" disabled={action.busy || resource.loading} onClick={resource.reload}>
                        刷新短链
                    </Button>
                    <Button size="sm" disabled={!canManage || action.disabled} onClick={() => setForm({})}>
                        新建短链
                    </Button>
                </div>
            </div>
            {notice && <p role="status">{notice}</p>}
            {(resource.error || action.error) && (
                <p role="alert" className="form-error">
                    {resource.error || action.error}
                </p>
            )}
            {action.uncertain && <p role="status">结果尚未确认，请刷新短链列表核对。</p>}
            {!canManage ? (
                <p className="muted">仅分享所有者可管理短链。</p>
            ) : resource.loading ? (
                <Spinner label="读取短链" />
            ) : !resource.data?.length ? (
                <EmptyState title="暂无短链" />
            ) : (
                <div className="project-table-wrap">
                    <table className="project-table">
                        <thead>
                            <tr>
                                <th>短链码 / 目标</th>
                                <th>访问</th>
                                <th>过期时间</th>
                                <th>状态</th>
                                <th>操作</th>
                            </tr>
                        </thead>
                        <tbody>
                            {resource.data.map((link) => (
                                <tr key={link.id}>
                                    <td>
                                        <a href={shortShareUrl(link.code)} target="_blank" rel="noopener noreferrer">
                                            {link.code}
                                        </a>
                                        <small>
                                            {link.linkType === 'PROJECT'
                                                ? '整个项目'
                                                : share.pageShares?.find((page) => page.pageUid === link.targetPageUid)?.pageName ||
                                                  link.targetPageUid}
                                        </small>
                                    </td>
                                    <td>
                                        {link.visitCount} / {link.maxVisitCount ?? '不限'}
                                    </td>
                                    <td>{shareDate(link.expireTime)}</td>
                                    <td>
                                        <Badge tone={shareDisplayState(link).tone}>
                                            {shareDisplayState(link).label}
                                        </Badge>
                                    </td>
                                    <td>
                                        <div className="project-filters">
                                            <Button
                                                size="sm"
                                                disabled={action.busy}
                                                onClick={() => {
                                                    void action.run(
                                                        () => navigator.clipboard.writeText(shortShareUrl(link.code)),
                                                        () => setNotice('短链地址已复制')
                                                    );
                                                }}
                                            >
                                                复制
                                            </Button>
                                            <Button size="sm" disabled={action.disabled} onClick={() => setForm({ link })}>
                                                编辑
                                            </Button>
                                            <Button
                                                size="sm"
                                                disabled={action.disabled}
                                                onClick={() => {
                                                    void action.run(() => setShareLinkStatus(link.id, link.status === 1 ? 0 : 1), changed);
                                                }}
                                            >
                                                {link.status === 1 ? '停用' : '启用'}
                                            </Button>
                                            <Button size="sm" variant="danger" disabled={action.disabled} onClick={() => setRemoving(link)}>
                                                删除
                                            </Button>
                                        </div>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
            {form && <ShareLinkForm share={share} link={form.link} close={() => setForm(null)} changed={changed} />}
            <Dialog
                open={Boolean(removing)}
                onOpenChange={(open) => {
                    if (!open && !action.busy) setRemoving(null);
                }}
            >
                <DialogContent title="删除短链" description={'确认删除短链 ' + (removing?.code || '') + '？'}>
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
                                        () => deleteShareLink(removing.id),
                                        () => {
                                            setRemoving(null);
                                            changed();
                                        }
                                    );
                            }}
                        >
                            确认删除短链
                        </Button>
                    </div>
                    {action.error && (
                        <p role="alert" className="form-error">
                            {action.error}
                        </p>
                    )}
                </DialogContent>
            </Dialog>
        </section>
    );
}
