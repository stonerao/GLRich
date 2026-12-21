import { useEffect, useState } from 'react';
import { Button, Dialog, DialogContent } from '@w3d/ui';
import type { W3DComponent, W3DSession } from '../../../core/index.js';
import type { W3DRuntime } from '../../../runtime/scene.js';
import { markerPoints, updateMarkerPosition } from './data.js';

export function MarkerPointPicking({ component, session, runtime, pointId, onClose }: { component: W3DComponent; session: W3DSession; runtime: W3DRuntime | null; pointId: string; onClose(): void }) {
    const [candidate, setCandidate] = useState<number[] | null>(null), [error, setError] = useState('');
    const point = markerPoints(component.config).find(row => row.id === pointId), exists = Boolean(point);
    useEffect(() => {
        if (!runtime || component.locked || !exists) { onClose(); return; }
        if (candidate) return;
        let active = true;
        let cancel: (() => void) | undefined;
        try { cancel = runtime.pickPoint(position => { if (active) setCandidate(position.map(value => Math.round(value * 10000) / 10000)); }, ['ModelLoader', 'GaussianSplatLoader']); }
        catch (reason) { setError(reason instanceof Error ? reason.message : '坐标拾取失败'); }
        const key = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
        window.addEventListener('keydown', key);
        return () => { active = false; cancel?.(); window.removeEventListener('keydown', key); };
    }, [runtime, component.locked, exists, pointId, candidate]);
    const confirm = () => {
        try { if (candidate) updateMarkerPosition(session, component.id, pointId, () => candidate); onClose(); }
        catch (reason) { setError(reason instanceof Error ? reason.message : '拾取坐标保存失败'); }
    };
    return candidate ? <Dialog open onOpenChange={open => { if (!open) setCandidate(null); }}><DialogContent title="确认点位坐标" description={String(point?.name || pointId) + ' · ' + pointId}>
        <p>{candidate.map((value, axis) => ['X', 'Y', 'Z'][axis] + ' ' + value.toFixed(4)).join(' / ')}</p>
        {error && <p role="alert" className="w3dr-error">{error}</p>}
        <div className="w3dr-dialog-actions"><Button onClick={() => setCandidate(null)}>继续拾取点位</Button><Button variant="primary" disabled={component.locked} onClick={confirm}>确认写入点位</Button></div>
    </DialogContent></Dialog> : <div className="w3dr-traffic-picking" role="status"><span>为 {String(point?.name || pointId)} 拾取模型表面坐标</span><Button onClick={onClose}>退出点位拾取</Button>{error && <span role="alert">{error}</span>}</div>;
}
