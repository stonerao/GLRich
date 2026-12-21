import { useRef, useState } from 'react';
import { Button, Dialog, DialogContent } from '@w3d/ui';
import type { W3DComponent, W3DSession } from '../../core/index.js';
import { CameraNumber } from '../camera/Fields.js';
import { defaultRoute, moveRoutePoint, routePoints, routeVector, setRouteAxis } from './data.js';

export function TrajectoryPoints({ component, session, onClose }: { component: W3DComponent; session: W3DSession; onClose(): void }) {
    const baseline = useRef(component.config.points), [draft, setDraft] = useState<unknown[]>(() => structuredClone(routePoints(component.config.points).length ? routePoints(component.config.points) : defaultRoute())), [quick, setQuick] = useState([0, 0, 0]), [error, setError] = useState('');
    const save = () => {
        try {
            const current = session.getSnapshot().document.components.find(item => item.id === component.id);
            if (!current) throw new Error('轨迹组件已移除');
            if (current.config.points !== baseline.current) throw new Error('轨迹已被其他操作修改，请重新载入后保存');
            if (draft.length < 2) throw new Error('至少需要 2 个点位才能形成轨迹');
            if (draft.some(point => !routeVector(point).every(Number.isFinite))) throw new Error('坐标必须为有限数值');
            session.execute({ type: 'update_component', id: component.id, config: { points: draft } }); onClose();
        } catch (reason) { setError(reason instanceof Error ? reason.message : '轨迹保存失败'); }
    };
    return <Dialog open onOpenChange={open => { if (!open) onClose(); }}><DialogContent title="轨迹点位编辑" description="点位保留在草稿中，保存后可一次撤销。未编辑的坐标精度与扩展字段保持原样。" className="w3dr-trajectory-modal">
        {error && <p role="alert" className="w3dr-error">{error}</p>}<div className="w3dr-device-actions"><Button size="sm" disabled={component.locked} onClick={() => setDraft(previous => { const last = previous.length ? routeVector(previous.at(-1)) : [-10, 0, -10]; return [...previous, { x: last[0] + 10, y: last[1], z: last[2] + 10 }]; })}>添加点位</Button><Button size="sm" disabled={component.locked} onClick={() => setDraft(previous => [...previous].reverse())}>反转顺序</Button><Button size="sm" disabled={component.locked} onClick={() => setDraft(defaultRoute())}>重置默认</Button><Button size="sm" onClick={() => { const current = session.getSnapshot().document.components.find(item => item.id === component.id); if (current) { baseline.current = current.config.points; setDraft(structuredClone(routePoints(current.config.points))); setError(''); } }}>重新载入</Button></div>
        <ol className="w3dr-trajectory-points">{draft.map((point, index) => <li key={index} className="w3dr-camera-section"><div className="w3dr-device-actions"><strong>{index === 0 ? '起点' : index === draft.length - 1 ? '终点' : '点位 ' + (index + 1)}</strong><Button size="sm" aria-label={'上移点位 ' + (index + 1)} disabled={component.locked || index === 0} onClick={() => setDraft(previous => moveRoutePoint(previous, index, -1))}>上移</Button><Button size="sm" aria-label={'下移点位 ' + (index + 1)} disabled={component.locked || index === draft.length - 1} onClick={() => setDraft(previous => moveRoutePoint(previous, index, 1))}>下移</Button><Button size="sm" variant="danger" aria-label={'删除点位 ' + (index + 1)} disabled={component.locked} onClick={() => setDraft(previous => previous.filter((_, at) => at !== index))}>删除</Button></div><div className="w3dr-trajectory-coordinates">{routeVector(point).map((value, axis) => <CameraNumber key={axis} label={'点位 ' + (index + 1) + ' ' + ['X', 'Y', 'Z'][axis]} value={value} disabled={component.locked} onChange={next => setDraft(previous => previous.map((item, at) => at === index ? setRouteAxis(item, axis, next) : item))} />)}</div></li>)}</ol>
        <fieldset className="w3dr-camera-section"><legend>快速添加点位</legend><div className="w3dr-trajectory-coordinates">{quick.map((value, axis) => <CameraNumber key={axis} label={'快速添加 ' + ['X', 'Y', 'Z'][axis]} value={value} disabled={component.locked} onChange={next => setQuick(previous => previous.map((item, at) => at === axis ? next : item))} />)}</div><Button size="sm" disabled={component.locked} onClick={() => { setDraft(previous => [...previous, { x: quick[0], y: quick[1], z: quick[2] }]); setQuick([0, 0, 0]); }}>添加坐标</Button></fieldset>
        <div className="w3dr-dialog-actions"><Button onClick={onClose}>取消轨迹编辑</Button><Button variant="primary" disabled={component.locked} onClick={save}>保存轨迹</Button></div>
    </DialogContent></Dialog>;
}
