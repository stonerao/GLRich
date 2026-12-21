import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Badge, Button, Dialog, DialogContent, EmptyState, Spinner, Textarea } from '@w3d/ui';
import type { W3DSession } from '../../core/index.js';
import { createReleaseController, formatReleaseDate, isPublishedRelease, releaseSummary, type W3DRelease, type W3DReleaseController, type W3DReleaseHost } from '../../host/releases.js';

export function ReleaseManager({ session, projectId, host, save, onClose, returnFocus }: { session: W3DSession; projectId: string; host: W3DReleaseHost; save(): Promise<void>; onClose(): void; returnFocus?: HTMLElement | null }) {
    const callbacks = useRef({ save }); callbacks.current = { save };
    const [controller, setController] = useState<W3DReleaseController | null>(null);
    useEffect(() => {
        const current = createReleaseController({
            projectId, host, save: () => callbacks.current.save(), isDirty: () => session.getSnapshot().dirty,
            getDraftRevision: () => session.getSnapshot().revision
        });
        setController(current); void current.load(); return () => current.dispose();
    }, [projectId, host, session]);
    const close = () => { if (!controller?.getSnapshot().busy) onClose(); };
    return <Dialog open onOpenChange={open => { if (!open) close(); }}><DialogContent title="版本与发布" description="管理版本快照、线上版本和项目草稿。" className="w3dr-release-dialog" onInteractOutside={event => { if (controller?.getSnapshot().busy) event.preventDefault(); }} onEscapeKeyDown={event => { if (controller?.getSnapshot().busy) event.preventDefault(); }} onCloseAutoFocus={event => { if (returnFocus?.isConnected) { event.preventDefault(); returnFocus.focus(); } }}>
        {controller ? <ReleaseContent key={projectId} controller={controller} session={session} onClose={close} /> : <Spinner label="加载版本信息" />}
    </DialogContent></Dialog>;
}
function ReleaseContent({ controller, session, onClose }: { controller: W3DReleaseController; session: W3DSession; onClose(): void }) {
    const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot), snapshot = useSyncExternalStore(session.subscribe, session.getSnapshot);
    const [remark, setRemark] = useState(''), [confirmation, setConfirmation] = useState<{ kind: 'publish_release' | 'restore_release'; release: W3DRelease; expectedRevision?: number } | null>(null);
    const summary = releaseSummary(state, snapshot.dirty), disabled = state.busy || state.loading;
    const create = async (publishNow: boolean) => { const value = remark; if (await controller.execute({ type: 'create_release', versionRemark: value, publishNow })) setRemark(previous => previous === value ? '' : previous); };
    const confirm = () => {
        if (!confirmation) return;
        const { kind, release, expectedRevision } = confirmation;
        setConfirmation(null);
        void controller.execute({ type: kind, releaseId: release.id, expectedRevision });
    };
    return <div className="w3dr-release-manager" aria-busy={state.busy || state.loading}>
        <dl className="w3dr-release-summary"><div><dt>当前线上版本</dt><dd>{state.project ? summary.current : '—'}</dd></div><div><dt>最新版本</dt><dd>{state.project ? summary.latest : '—'}</dd></div><div><dt>草稿状态</dt><dd className={summary.changed ? 'w3dr-release-warning' : undefined}>{state.project ? summary.draft : '—'}</dd></div><div><dt>最近发布时间</dt><dd>{state.project ? summary.publishedAt : '—'}</dd></div></dl>
        <section className="w3dr-release-create"><h3>创建新版本</h3><p className="w3dr-property-message">创建版本前会自动保存当前三维草稿，确保发布快照和当前编辑内容一致。</p>
            <Textarea aria-label="版本说明" rows={3} value={remark} disabled={state.busy} placeholder="填写本次版本说明，例如：补充告警规则、更新场景材质、修复点位数据" onChange={event => setRemark(event.target.value)} />
            <div className="w3dr-release-actions"><Button disabled={disabled} onClick={() => { void create(false); }}>创建版本</Button><Button variant="primary" disabled={disabled} onClick={() => { void create(true); }}>创建并发布</Button><Button disabled={disabled} onClick={() => { void controller.load(); }}>刷新</Button></div>
        </section>
        {state.error && <div role="alert" className="w3dr-error">{state.error}<Button size="sm" disabled={state.busy} onClick={() => { void controller.load(); }}>重新加载版本</Button></div>}
        {state.notice && <p role="status" className="w3dr-property-message">{state.notice}</p>}
        <section className="w3dr-release-list"><h3>版本列表</h3>{state.loading ? <Spinner label="正在加载版本信息" /> : state.releases.length === 0 ? <EmptyState title={state.error ? '版本信息暂不可用' : '暂无版本记录'} /> : <div className="w3dr-release-table"><table><thead><tr><th scope="col">版本</th><th scope="col">说明</th><th scope="col">状态</th><th scope="col">创建时间</th><th scope="col">操作</th></tr></thead><tbody>{state.releases.map(release => <tr key={release.id} className={isPublishedRelease(release) ? 'is-published' : undefined}>
            <td><strong>{release.versionName}</strong><small>v{release.versionNo}</small></td><td className="w3dr-release-remark">{release.versionRemark || '-'}</td><td><Badge tone={isPublishedRelease(release) ? 'success' : 'neutral'}>{isPublishedRelease(release) ? '线上版本' : '历史版本'}</Badge></td><td>{formatReleaseDate(release.createdAt)}</td><td><div className="w3dr-release-actions"><Button size="sm" disabled={disabled || isPublishedRelease(release)} onClick={() => setConfirmation({ kind: 'publish_release', release })}>设为线上</Button><Button size="sm" disabled={disabled} onClick={() => setConfirmation({ kind: 'restore_release', release, expectedRevision: snapshot.revision })}>恢复草稿</Button></div></td>
        </tr>)}</tbody></table></div>}</section>
        <div className="w3dr-dialog-actions">{state.busy && <Spinner label="正在处理版本操作" />}<Button disabled={state.busy} onClick={onClose}>关闭</Button></div>
        <Dialog open={Boolean(confirmation)} onOpenChange={open => { if (!open) setConfirmation(null); }}><DialogContent title={confirmation?.kind === 'restore_release' ? '恢复草稿' : '设为线上版本'} description={confirmation?.kind === 'restore_release' ? `确认将 ${confirmation.release.versionName} 恢复为当前草稿吗？这会覆盖当前草稿内容。` : `确认将 ${confirmation?.release.versionName || ''} 设为当前线上版本吗？`}>
            <div className="w3dr-dialog-actions"><Button onClick={() => setConfirmation(null)}>取消</Button><Button variant="primary" disabled={disabled} onClick={confirm}>{confirmation?.kind === 'restore_release' ? '确认恢复' : '确认发布'}</Button></div>
        </DialogContent></Dialog>
    </div>;
}
