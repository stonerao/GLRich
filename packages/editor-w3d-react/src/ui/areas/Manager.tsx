import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Button, Dialog, DialogContent } from '@w3d/ui';
import { asRecord, type Config, type W3DSession } from '../../core/index.js';
import { metric, round } from '../scene/coordinates/model.js';
import { AreasEditor } from './Areas.js';
import { prepareAreas, replaceCoordinates, validateAreas, type AreaPoint, type AreaRow } from './data.js';

interface PickTarget { rowKey: string; pointIndex: number }
export function AreaManager({ componentId, session, onClose, pickPoint }: { componentId: string; session: W3DSession; onClose(): void; pickPoint(onPick: (point: number[]) => void): () => void }) {
    const snapshot = useSyncExternalStore(session.subscribe, session.getSnapshot), component = snapshot.document.components.find(item => item.id === componentId);
    const baseline = useRef(component?.config.areas), [rows, setRows] = useState<AreaRow[]>(() => prepareAreas(component?.config.areas)), [error, setError] = useState('');
    const [picking, setPicking] = useState<PickTarget | null>(null), [candidate, setCandidate] = useState<{ target: PickTarget; position: number[] } | null>(null), cancel = useRef<(() => void) | null>(null), mounted = useRef(false);
    const disabled = !component || component.locked, ui = asRecord(snapshot.document.ui), buildingPoints = Array.isArray(ui.buildingPoints) ? ui.buildingPoints as Config[] : [];
    useEffect(() => { mounted.current = true; return () => { mounted.current = false; cancel.current?.(); }; }, []);
    const stop = () => { cancel.current?.(); cancel.current = null; setPicking(null); setCandidate(null); };
    useEffect(() => { if (disabled) { cancel.current?.(); cancel.current = null; setPicking(null); setCandidate(null); } }, [disabled]);
    useEffect(() => { if (!picking) return; const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') stop(); }; window.addEventListener('keydown', escape); return () => window.removeEventListener('keydown', escape); }, [picking]);
    const start = (target: PickTarget) => {
        if (disabled) return;
        try { cancel.current?.(); cancel.current = pickPoint(position => { if (mounted.current) { cancel.current = null; setPicking(null); setCandidate({ target, position: position.map(value => round(value)) }); } }); setCandidate(null); setPicking(target); setError(''); }
        catch (reason) { setError(reason instanceof Error ? reason.message : '无法拾取坐标'); }
    };
    const save = () => {
        try {
            const current = session.getSnapshot().document.components.find(item => item.id === componentId);
            if (!current) throw new Error('区域块组件已移除');
            if (current.config.areas !== baseline.current) throw new Error('区域数据已被其他操作修改，请关闭后重新打开，避免覆盖新数据');
            const areas = rows.map(row => row.value); validateAreas(areas);
            session.execute({ type: 'update_component', id: componentId, config: { areas } }); onClose();
        } catch (reason) { setError(reason instanceof Error ? reason.message : '保存区域失败'); }
    };
    return <><Dialog open={!picking && !candidate} onOpenChange={open => { if (!open) onClose(); }}><DialogContent title="编辑区域块列表" description="增删、排序、样式与点坐标均保存在草稿中。保存后整体应用，可一次撤销。" className="w3dr-area-manager">
        {error && <p role="alert" className="w3dr-error">{error}</p>}<div className="w3dr-area-manager-list"><AreasEditor rows={rows} onChange={setRows} disabled={disabled} expanded triangle minimumPoints={3} buildingPoints={buildingPoints} onPick={(rowKey, pointIndex) => start({ rowKey, pointIndex })} /></div><div className="w3dr-dialog-actions"><Button onClick={onClose}>取消</Button><Button variant="primary" disabled={disabled} onClick={save}>保存区域</Button></div>
    </DialogContent></Dialog>{picking && <div className="w3dr-point-pick" role="status">区域编辑器已最小化，请点击场景组件表面拾取坐标；Esc 返回。<Button size="sm" onClick={stop}>退出拾取</Button></div>}
        <Dialog open={candidate !== null} onOpenChange={open => { if (!open) stop(); }}><DialogContent title="确认区域拾取坐标" description="确认后更新草稿中的当前点，保存区域后才写入场景文档。"><p>{candidate?.position.map(metric).join(' / ')}</p><div className="w3dr-dialog-actions"><Button onClick={stop}>取消</Button><Button disabled={disabled} onClick={() => { if (candidate) start(candidate.target); }}>重新拾取</Button><Button variant="primary" disabled={disabled} onClick={() => {
            if (!candidate) return;
            const { rowKey, pointIndex } = candidate.target;
            setRows(previous => previous.map(row => { if (row.key !== rowKey) return row; const points = row.value.points as AreaPoint[]; return { ...row, value: { ...row.value, points: points.map((point, at) => at === pointIndex ? replaceCoordinates(point, candidate.position) : point) } }; })); setCandidate(null);
        }}>确认坐标</Button></div></DialogContent></Dialog></>;
}
