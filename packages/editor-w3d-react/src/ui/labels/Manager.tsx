import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Button, Dialog, DialogContent } from '@w3d/ui';
import { asRecord, type Config, type W3DSession } from '../../core/index.js';
import { replaceCoordinates } from '../areas/data.js';
import { metric, round } from '../scene/coordinates/model.js';
import { LabelList } from './List.js';
import { contentPatch, prepareLabels, validateLabels } from './data.js';

export function LabelManager({ componentId, session, onClose, pickPoint }: { componentId: string; session: W3DSession; onClose(): void; pickPoint(onPick: (point: number[]) => void): () => void }) {
    const snapshot = useSyncExternalStore(session.subscribe, session.getSnapshot), component = snapshot.document.components.find(item => item.id === componentId);
    const baseline = useRef(component?.config.labels), [rows, setRows] = useState(() => prepareLabels(component?.config.labels)), [error, setError] = useState('');
    const [texts, setTexts] = useState<Record<string, string>>({});
    const [picking, setPicking] = useState<string | null>(null), [candidate, setCandidate] = useState<{ key: string; position: number[] } | null>(null), cancel = useRef<(() => void) | null>(null), mounted = useRef(false);
    const disabled = !component || component.locked, ui = asRecord(snapshot.document.ui), buildingPoints = Array.isArray(ui.buildingPoints) ? ui.buildingPoints as Config[] : [];
    const stop = () => { cancel.current?.(); cancel.current = null; setPicking(null); setCandidate(null); };
    useEffect(() => { mounted.current = true; return () => { mounted.current = false; cancel.current?.(); }; }, []);
    useEffect(() => { if (disabled) { cancel.current?.(); cancel.current = null; setPicking(null); setCandidate(null); } }, [disabled]);
    useEffect(() => { if (!picking) return; const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') stop(); }; window.addEventListener('keydown', escape); return () => window.removeEventListener('keydown', escape); }, [picking]);
    const start = (key: string) => {
        if (disabled) return;
        try { cancel.current?.(); cancel.current = pickPoint(position => { if (mounted.current) { cancel.current = null; setPicking(null); setCandidate({ key, position: position.map(value => round(value)) }); } }); setCandidate(null); setPicking(key); setError(''); }
        catch (reason) { setError(reason instanceof Error ? reason.message : '无法拾取坐标'); }
    };
    const save = () => {
        try {
            const current = session.getSnapshot().document.components.find(item => item.id === componentId);
            if (!current) throw new Error('标签组件已移除');
            if (current.config.labels !== baseline.current) throw new Error('标签数据已被其他操作修改，请关闭后重新打开，避免覆盖新数据');
            const contentTexts: Record<string, string> = {};
            rows.forEach((row, index) => { if (texts[row.key] !== undefined) contentTexts[String(index)] = texts[row.key]; });
            const labels = contentPatch(rows.map(row => row.value), contentTexts); validateLabels(current.config, { labels });
            session.execute({ type: 'update_component', id: componentId, config: { labels } }); onClose();
        } catch (reason) { setError(reason instanceof Error ? reason.message : '保存标签失败'); }
    };
    return <><Dialog open={!picking && !candidate} onOpenChange={open => { if (!open) onClose(); }}><DialogContent title="编辑标签列表" description="标签文字、样式与坐标保留在草稿中，保存后整体应用，可一次撤销。" className="w3dr-label-manager">
        {error && <p role="alert" className="w3dr-error">{error}</p>}<div className="w3dr-label-manager-body"><LabelList rows={rows} onChange={setRows} texts={texts} onTextChange={(key, text) => setTexts(previous => ({ ...previous, [key]: text }))} disabled={disabled} buildingPoints={buildingPoints} onPick={start} /></div><div className="w3dr-dialog-actions"><Button onClick={onClose}>取消</Button><Button variant="primary" disabled={disabled} onClick={save}>保存标签</Button></div>
    </DialogContent></Dialog>{picking && <div className="w3dr-point-pick" role="status">标签编辑器已最小化，请点击场景组件表面拾取坐标；Esc 返回。<Button size="sm" onClick={stop}>退出拾取</Button></div>}
        <Dialog open={candidate !== null} onOpenChange={open => { if (!open) stop(); }}><DialogContent title="确认标签拾取坐标" description="确认后只更新当前标签草稿，保存标签后写入场景文档。"><p>{candidate?.position.map(metric).join(' / ')}</p><div className="w3dr-dialog-actions"><Button onClick={stop}>取消</Button><Button disabled={disabled} onClick={() => { if (candidate) start(candidate.key); }}>重新拾取</Button><Button variant="primary" disabled={disabled} onClick={() => {
            if (!candidate) return;
            setRows(previous => previous.map(row => row.key === candidate.key ? { ...row, value: { ...row.value, position: replaceCoordinates(asRecord(row.value.position), candidate.position) } } : row)); setCandidate(null);
        }}>确认坐标</Button></div></DialogContent></Dialog></>;
}
