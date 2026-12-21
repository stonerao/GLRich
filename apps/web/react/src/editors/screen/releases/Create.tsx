import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Send } from 'lucide-react';
import type { W3DRelease } from '@w3d/editor-w3d-react/host';
import type { ScreenSession } from '@w3d/screen-core';
import { Button, Dialog, DialogContent, FormField, Spinner, Switch, Textarea } from '@w3d/ui';
import { readToken } from '../../../api/client';
import { createW3DReleaseHost } from '../../../api/w3d-releases';
import { useAction } from '../../../features/data/useResource';
import { projectMutationUncertain } from '../../../features/projects/mutation';
import { useStagedDraftRegistration } from '../plan/points/navigation';

interface ScreenReleaseProps {
    projectId: string;
    actor: string;
    session: ScreenSession;
    disabled: boolean;
    prepareSave(): Promise<void>;
}

export function ScreenReleaseAction(props: ScreenReleaseProps) {
    const [open, setOpen] = useState(false), [uncertain, setUncertain] = useState(false);
    return <>
        <Button disabled={props.disabled} onClick={() => setOpen(true)}><Send size={15} />发布</Button>
        {open && <ScreenReleaseDialog {...props} uncertain={uncertain} onUncertain={() => setUncertain(true)} close={() => setOpen(false)} />}
    </>;
}

function ScreenReleaseDialog({ projectId, actor, session, disabled, prepareSave, close, uncertain, onUncertain }: ScreenReleaseProps & {
    close(): void;
    uncertain: boolean;
    onUncertain(): void;
}) {
    const action = useAction(), request = useRef<AbortController | null>(null);
    const [remark, setRemark] = useState(''), [publishNow, setPublishNow] = useState(true);
    const [created, setCreated] = useState<W3DRelease | null>(null);
    const versions = '/glrich/releases/' + encodeURIComponent(projectId);
    const remarkTooLong = [...remark.trim()].length > 500;
    useEffect(() => () => request.current?.abort(), []);
    useStagedDraftRegistration(false, close, action.busy);

    const submit = (event: FormEvent) => {
        event.preventDefault();
        if (disabled || uncertain || remarkTooLong) return;
        void action.run(async () => {
            const controller = new AbortController(), { signal } = controller;
            request.current = controller;
            const guard = () => {
                signal.throwIfAborted();
                if (!actor || actor !== readToken()) throw Error('登录身份已变化，请重新打开发布窗口');
            };
            try {
                guard();
                await prepareSave();
                guard();
                await session.save();
                guard();
                const { draftRevision, dirty } = session.getSnapshot();
                if (dirty) throw Error('保存期间又有新修改，请保存后重新发布');
                if (!Number.isInteger(draftRevision)) throw Error('无法读取草稿版本，请重新打开项目');
                const host = createW3DReleaseHost(() => undefined);
                try {
                    const release = await host.create({ projectId, expectedRevision: draftRevision, versionRemark: remark.trim() || undefined, publishNow }, signal);
                    guard();
                    if (!release?.id) throw Error('未收到有效的版本回执');
                    return release;
                } catch (reason) {
                    if (!signal.aborted && projectMutationUncertain(reason)) onUncertain();
                    throw reason;
                }
            } finally {
                if (request.current === controller) request.current = null;
            }
        }, setCreated);
    };

    return <Dialog open onOpenChange={open => { if (!open && !action.busy) close(); }}>
        <DialogContent title="发布版本" description="保存当前页面及内嵌场景，再为项目草稿创建版本。">
            {created ? <>
                <p role="status">{created.versionName} {publishNow ? '已发布' : '已创建'}。</p>
                <div className="dialog-actions"><Button onClick={close}>关闭</Button><Button asChild><Link to={versions}>查看版本</Link></Button></div>
            </> : <form onSubmit={submit}>
                <FormField label="版本说明" error={remarkTooLong ? '版本说明最多 500 个字符' : undefined}>{props => <Textarea {...props} rows={3} value={remark} disabled={action.busy || uncertain}
                    onChange={event => setRemark(event.target.value)} />}</FormField>
                <label className="screen-auto-save-toggle"><Switch aria-label="立即上线" checked={publishNow} disabled={action.busy || uncertain} onCheckedChange={setPublishNow} />立即上线</label>
                {action.error && <p role="alert" className="form-error">{action.error}</p>}
                {uncertain && <p role="status">发布结果尚未确认，请先到版本管理核对。</p>}
                <div className="dialog-actions">
                    <Button disabled={action.busy} onClick={close}>{uncertain ? '关闭' : '取消'}</Button>
                    {uncertain ? <Button asChild variant="primary"><Link to={versions}>查看版本</Link></Button> :
                        <Button variant="primary" type="submit" disabled={disabled || action.busy || remarkTooLong}>{action.busy && <Spinner />}{publishNow ? '确认发布' : '创建版本'}</Button>}
                </div>
            </form>}
        </DialogContent>
    </Dialog>;
}
