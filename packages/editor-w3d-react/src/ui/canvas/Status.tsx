import { useEffect, useState } from 'react';
import { Button, Dialog, DialogContent, DialogTrigger } from '@w3d/ui';
import type { W3DRuntime } from '../../runtime/scene.js';
import type { CanvasDiagnostics } from '../../runtime/canvas/diagnostics.js';
import type { W3DSnapshot } from '../../core/index.js';
import type { SceneLoadStatus } from '../scene/status.js';
import { DiagnosticsPanel } from './Diagnostics.js';

const format = (value: number | null) => value === null ? '—' : value.toLocaleString('zh-CN');
export function CanvasStatus({ runtime, snapshot, status }: { runtime: W3DRuntime; snapshot: W3DSnapshot; status: SceneLoadStatus }) {
    const [stats, setStats] = useState<CanvasDiagnostics | null>(null), [open, setOpen] = useState(false);
    const [fps, setFps] = useState<number | null>(null);
    useEffect(() => {
        const refresh = () => {
            setFps(runtime.getGovernance().getFrameSample()?.fps ?? null);
            if (open) setStats(runtime.getCanvasDiagnostics());
        };
        refresh();
        const timer = setInterval(refresh, 1000);
        return () => clearInterval(timer);
    }, [runtime, open]);
    return <Dialog open={open} onOpenChange={setOpen}><DialogTrigger asChild><Button size="sm" className="w3dr-canvas-status" aria-label="查看画布运行状态"><span>FPS {format(fps)}</span><span>组件 {snapshot.document.components.length}</span></Button></DialogTrigger>
        <DialogContent title="画布运行状态" description="当前场景的渲染指标、最近请求与告警事件。暂停渲染或暂无有效采样时，FPS 显示为 —。" className="w3dr-canvas-diagnostics">
            <DiagnosticsPanel runtime={runtime} stats={stats} snapshot={snapshot} status={status} />
            <div className="w3dr-dialog-actions"><Button onClick={() => setOpen(false)}>关闭运行状态</Button></div>
        </DialogContent></Dialog>;
}
