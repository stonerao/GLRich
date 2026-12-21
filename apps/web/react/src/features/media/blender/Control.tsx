import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Box } from 'lucide-react';
import { Button, Checkbox, Dialog, DialogContent, EmptyState, FormField, Input } from '@w3d/ui';
import type { MediaTarget } from '../../../api/media';
import { BlenderReceiver } from './receiver';
import type { ModelExport } from './types';
import './style.css';

function BlenderControlView({ receiver, enabled, targetName }: { receiver: BlenderReceiver; enabled: boolean; targetName: string }) {
    const state = useSyncExternalStore(receiver.subscribe, receiver.getSnapshot, receiver.getSnapshot);
    const [open, setOpen] = useState(false), [port, setPort] = useState('54180'), [code, setCode] = useState('');
    const phase = (entry: ModelExport) => ({ queued: '等待上传', uploading: '正在入库', complete: '已入库', error: '上传失败', ignored: '已跳过' }[entry.job?.phase || 'queued']);
    const connect = async () => { await receiver.connect(Number(port), code); if (receiver.getSnapshot().connected) setCode(''); };
    return <><Button disabled={!enabled} onClick={() => setOpen(true)}><Box size={15} />Blender 一键上传{state.connected ? ' · 已连接' : ''}</Button>
        <Dialog open={open} onOpenChange={setOpen}><DialogContent title="Blender 一键上传" description="连接本机 Blender 插件，将导出模型保存到当前模型库。" className="blender-control">
            <div className="blender-control__header">请先在 Blender 4.2+ 中安装并启动兼容的模型库插件。</div>
            <p className="blender-control__target">接收目标：{targetName}</p>
            <FormField label="模型分类">{props => <Input {...props} maxLength={500} value={state.path} disabled={state.busy || state.checking} onChange={event => receiver.setPath(event.target.value)} />}</FormField>
            <div className="blender-control__connection">
                <FormField label="本机端口">{props => <Input {...props} type="number" min={1024} max={65535} step={1} value={port} disabled={state.connected || state.busy} onChange={event => setPort(event.target.value)} />}</FormField>
                <FormField label="配对码">{props => <Input {...props} value={code} maxLength={8} placeholder="Blender 面板中的 8 位配对码" disabled={state.connected || state.busy} onChange={event => setCode(event.target.value)} />}</FormField>
            </div>
            <div className="blender-control__actions"><Button variant="primary" disabled={!enabled || state.busy || state.checking} onClick={() => { void connect(); }}>{state.checking ? '正在检测…' : state.connected ? '重新检测' : '连接模型库'}</Button>
                {state.connected && <Button onClick={receiver.disconnect}>断开连接</Button>}
                <label className="blender-control__automatic"><Checkbox checked={state.automatic} onCheckedChange={value => receiver.setAutomatic(value === true)} />自动接收模型</label>
            </div>
            {state.error && <p role="alert" className="form-error">{state.error}</p>}{state.notice && <p role="status">{state.notice}</p>}
            {!state.entries.length ? <EmptyState title="尚未收到模型" /> : <div className="blender-control__queue" aria-label="模型接收队列">{[...state.entries].reverse().map(entry => <div className="blender-control__entry" key={entry.exportId}>
                <div><strong>{entry.name}</strong><div className="muted">{phase(entry)} · {(entry.size / 1048576).toFixed(1)} MiB</div>{entry.job?.error && <p role="alert" className="form-error">{entry.job.error}</p>}{entry.job?.warning && <p className="muted">{entry.job.warning}</p>}</div>
                <div className="blender-control__actions">{entry.job?.phase === 'error' && <Button size="sm" disabled={!state.connected || state.busy} onClick={() => { void receiver.retry(entry); }}>重试</Button>}
                    {(!entry.job || entry.job.phase === 'queued') && <Button size="sm" disabled={!state.connected || state.busy} onClick={() => { void receiver.importEntry(entry); }}>上传</Button>}
                    {(!entry.job || ['queued', 'error'].includes(entry.job.phase)) && <Button size="sm" disabled={!state.connected || state.busy} onClick={() => { void receiver.skip(entry); }}>跳过</Button>}</div>
            </div>)}</div>}
        </DialogContent></Dialog>
    </>;
}

export function BlenderControl({ target, guard, imported, enabled, targetName }: {
    target: MediaTarget; guard(): void; imported(): void; enabled: boolean; targetName: string;
}) {
    const actions = useRef({ guard, imported }); actions.current = { guard, imported };
    const [receiver, setReceiver] = useState<BlenderReceiver | null>(null), { scope, projectId } = target;
    useEffect(() => {
        const value = new BlenderReceiver({ scope, projectId }, () => actions.current.guard(), () => actions.current.imported());
        setReceiver(value); return () => value.dispose();
    }, [scope, projectId]);
    useEffect(() => { if (!enabled) receiver?.disconnect(); }, [enabled, receiver]);
    return receiver ? <BlenderControlView receiver={receiver} enabled={enabled} targetName={targetName} /> : <Button disabled><Box size={15} />Blender 一键上传</Button>;
}
