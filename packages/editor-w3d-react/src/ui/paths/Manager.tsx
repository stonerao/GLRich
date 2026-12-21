import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Button, Dialog, DialogContent } from '@w3d/ui';
import { asRecord, type Config, type W3DSession } from '../../core/index.js';
import type { AreaPoint } from '../areas/data.js';
import { metric, round } from '../scene/coordinates/model.js';
import { PathList } from './List.js';
import { pathField, pathPointAdapter, pointsField, preparePaths, serializePaths, validatePaths, type PathKind, type PathRow } from './data.js';

interface PickTarget { rowKey: string; pointIndex: number }
export function PathManager({ componentId, kind, session, onClose, pickPoint }: { componentId: string; kind: PathKind; session: W3DSession; onClose(): void; pickPoint(onPick: (point: number[]) => void): () => void }) {
    const snapshot = useSyncExternalStore(session.subscribe, session.getSnapshot), component = snapshot.document.components.find(item => item.id === componentId), field = pathField(kind), pointField = pointsField(kind), title = kind === 'migration' ? '编辑线条列表' : '编辑多轨迹数据';
    const baseline = useRef(component?.config[field]), [initial] = useState(() => { try { return { rows: preparePaths(component?.config[field], kind), error: '' }; } catch (reason) { return { rows: [] as PathRow[], error: reason instanceof Error ? reason.message : '路径数据无效' }; } });
    const [rows, setRows] = useState(initial.rows), [error, setError] = useState(initial.error);
    const [picking, setPicking] = useState<PickTarget | null>(null), [candidate, setCandidate] = useState<{ target: PickTarget; position: number[] } | null>(null), cancel = useRef<(() => void) | null>(null), mounted = useRef(false);
    const disabled = !component || component.locked || Boolean(initial.error), ui = asRecord(snapshot.document.ui), buildingPoints = Array.isArray(ui.buildingPoints) ? ui.buildingPoints as Config[] : [];
    const stop = () => { cancel.current?.(); cancel.current = null; setPicking(null); setCandidate(null); };
    useEffect(() => { mounted.current = true; return () => { mounted.current = false; cancel.current?.(); }; }, []);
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
            if (!current) throw new Error('路径组件已移除');
            if (current.config[field] !== baseline.current) throw new Error('路径数据已被其他操作修改，请关闭后重新打开，避免覆盖新数据');
            validatePaths(rows, kind); session.execute({ type: 'update_component', id: componentId, config: { [field]: serializePaths(baseline.current, rows, kind) } }); onClose();
        } catch (reason) { setError(reason instanceof Error ? reason.message : '保存路径失败'); }
    };
    return <><Dialog open={!picking && !candidate} onOpenChange={open => { if (!open) onClose(); }}><DialogContent title={title} description="点位、排序与渲染设置保留在草稿中。每条路径至少两个点，保存后整体应用，可一次撤销。" className="w3dr-path-manager">
        {error && <p role="alert" className="w3dr-error">{error}</p>}<div className="w3dr-path-manager-body"><PathList rows={rows} kind={kind} onChange={setRows} disabled={disabled} buildingPoints={buildingPoints} onPick={(rowKey, pointIndex) => start({ rowKey, pointIndex })} /></div><div className="w3dr-dialog-actions"><Button onClick={onClose}>取消</Button><Button variant="primary" disabled={disabled} onClick={save}>保存路径</Button></div>
    </DialogContent></Dialog>{picking && <div className="w3dr-point-pick" role="status">路径编辑器已最小化，请点击场景组件表面拾取坐标；Esc 返回。<Button size="sm" onClick={stop}>退出拾取</Button></div>}
        <Dialog open={candidate !== null} onOpenChange={open => { if (!open) stop(); }}><DialogContent title="确认路径拾取坐标" description="确认后更新当前点的草稿，保存路径后才写入场景文档。"><p>{candidate?.position.map(metric).join(' / ')}</p><div className="w3dr-dialog-actions"><Button onClick={stop}>取消</Button><Button disabled={disabled} onClick={() => { if (candidate) start(candidate.target); }}>重新拾取</Button><Button variant="primary" disabled={disabled} onClick={() => {
            if (!candidate) return; const { rowKey, pointIndex } = candidate.target;
            setRows(previous => previous.map(row => row.key === rowKey ? { ...row, value: { ...row.value, [pointField]: (row.value[pointField] as AreaPoint[]).map((point, at) => at === pointIndex ? pathPointAdapter.replace(point, candidate.position) : point) } } : row)); setCandidate(null);
        }}>确认坐标</Button></div></DialogContent></Dialog></>;
}
