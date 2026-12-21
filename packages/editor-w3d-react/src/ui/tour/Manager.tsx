import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Button, Dialog, DialogContent } from '@w3d/ui';
import { asRecord, type Config, type W3DSession } from '../../core/index.js';
import type { W3DRuntime } from '../../runtime/scene.js';
import { copyTourView, prepareTourViews, validateTourViews, type TourRow } from './data.js';
import { captureTourCamera, capturedTourView, restoreTourCamera } from './preview.js';
import { TourList } from './List.js';

interface TourInstance { isTouring: boolean; applyViewImmediately(view: Config): void }
export function TourManager({ componentId, session, runtime, onClose }: { componentId: string; session: W3DSession; runtime: W3DRuntime | null; onClose(): void }) {
    const snapshot = useSyncExternalStore(session.subscribe, session.getSnapshot), component = snapshot.document.components.find(item => item.id === componentId);
    const baseline = useRef(component?.config || {}), [initial] = useState(() => { try { return { rows: prepareTourViews(baseline.current.views), error: '' }; } catch (reason) { return { rows: [] as TourRow[], error: reason instanceof Error ? reason.message : '视角数据无效' }; } });
    const [rows, setRows] = useState(initial.rows), [error, setError] = useState(initial.error), [busy, setBusy] = useState(false), [previewName, setPreviewName] = useState('');
    const preview = useRef<{ runtime: W3DRuntime; snapshot: Config } | null>(null), mounted = useRef(false), runtimeOwner = useRef(runtime), previewReturn = useRef<HTMLButtonElement>(null), ui = asRecord(snapshot.document.ui), managerViews = Array.isArray(ui.cameraViews) ? ui.cameraViews as Config[] : [];
    const disabled = !component || component.locked || Boolean(initial.error), restore = () => { const previous = preview.current; preview.current = null; if (previous) restoreTourCamera(previous.runtime, previous.snapshot); };
    const finishPreview = () => { restore(); setPreviewName(''); };
    useEffect(() => { mounted.current = true; runtimeOwner.current = runtime; setPreviewName(''); setBusy(false); return () => { mounted.current = false; restore(); }; }, [runtime]);
    useEffect(() => { if (disabled) { restore(); setPreviewName(''); } }, [disabled]);
    useEffect(() => {
        if (!previewName) return;
        const frame = requestAnimationFrame(() => previewReturn.current?.focus());
        const keydown = (event: KeyboardEvent) => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); finishPreview(); } else if (event.key === 'Tab') { event.preventDefault(); event.stopPropagation(); previewReturn.current?.focus(); } };
        window.addEventListener('keydown', keydown, true); return () => { cancelAnimationFrame(frame); window.removeEventListener('keydown', keydown, true); };
    }, [previewName]);
    const capture = async () => {
        if (!runtime || busy) return; const owner = runtime; setBusy(true);
        try { await owner.ready; if (!mounted.current || runtimeOwner.current !== owner) return; const view = capturedTourView(owner, rows.length); setRows(previous => [...previous, { key: crypto.randomUUID(), value: view }]); setError(''); }
        catch (reason) { if (mounted.current) setError(reason instanceof Error ? reason.message : '无法读取当前视角'); }
        finally { if (mounted.current && runtimeOwner.current === owner) setBusy(false); }
    };
    const showPreview = async (row: TourRow) => {
        if (!runtime || busy || disabled) return; const owner = runtime; setBusy(true);
        try {
            validateTourViews([row]); await owner.update(session.getSnapshot().document);
            if (!mounted.current || runtimeOwner.current !== owner) return;
            const current = session.getSnapshot().document.components.find(item => item.id === componentId), instance = current && owner.getScene()?.componentManager.get(current.name) as unknown as TourInstance | undefined;
            if (!instance) throw new Error('巡游组件尚未就绪');
            if (instance.isTouring) throw new Error('请先关闭组件的“启用”，停止当前巡游后再预览草稿视角');
            preview.current = { runtime: owner, snapshot: captureTourCamera(owner) }; instance.applyViewImmediately(row.value); setError(''); setPreviewName(String(row.value.name || '当前视角'));
        } catch (reason) { restore(); if (mounted.current) setError(reason instanceof Error ? reason.message : '预览视角失败'); }
        finally { if (mounted.current && runtimeOwner.current === owner) setBusy(false); }
    };
    const save = () => {
        try {
            const current = session.getSnapshot().document.components.find(item => item.id === componentId);
            if (!current) throw new Error('巡游组件已移除');
            if (current.config.views !== baseline.current.views || current.config.viewSource !== baseline.current.viewSource) throw new Error('巡游视角或来源已被其他操作修改，请关闭后重新打开，避免覆盖新数据');
            validateTourViews(rows); session.execute({ type: 'update_component', id: componentId, config: { views: rows.map(row => row.value), viewSource: 'config' } }); onClose();
        } catch (reason) { setError(reason instanceof Error ? reason.message : '保存视角失败'); }
    };
    return <><Dialog open={!previewName} onOpenChange={open => { if (!open) onClose(); }}><DialogContent title="编辑巡游视角列表" description="新增、采集或插入视角。预览后返回可恢复原相机；保存后一次应用列表，并切换到组件配置来源。" className="w3dr-tour-manager">
        {error && <p role="alert" className="w3dr-error">{error}</p>}<div className="w3dr-tour-manager-body"><TourList rows={rows} managerViews={managerViews} disabled={disabled || busy} busy={busy || !runtime} onChange={setRows} onCapture={() => void capture()} onPreview={row => void showPreview(row)} onInsert={index => {
            const source = managerViews[index]; if (!source) { setError('未找到所选管理器视角，请重新选择'); return; }
            setRows(previous => [...previous, { key: crypto.randomUUID(), value: copyTourView(source, previous.map(row => row.value)) }]); setError('');
        }} /></div><div className="w3dr-dialog-actions"><Button onClick={onClose}>取消</Button><Button variant="primary" disabled={disabled || busy} onClick={save}>保存巡游视角</Button></div>
    </DialogContent></Dialog>{previewName && <div className="w3dr-tour-preview-shield" role="dialog" aria-modal="true" aria-label="巡游视角预览"><div className="w3dr-tour-preview-banner"><span>正在预览：{previewName} · 按 Esc 返回并恢复原相机</span><Button ref={previewReturn} autoFocus variant="primary" onClick={finishPreview}>返回编辑</Button></div></div>}</>;
}
