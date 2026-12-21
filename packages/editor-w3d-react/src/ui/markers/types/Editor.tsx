import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Button, Dialog, DialogContent } from '@w3d/ui';
import type { PointTypeMarkerManager } from '@w3d/components/PointTypeMarkerManager';
import { asRecord, type W3DComponent, type W3DSession } from '../../../core/index.js';
import type { W3DRuntime } from '../../../runtime/scene.js';
import { CameraVector } from '../../camera/Fields.js';
import type { CameraAssets } from '../../camera/Styles.js';
import { MarkerPointList, type MarkerListState } from './List.js';
import { MarkerPointForm } from './PointForm.js';
import { MarkerTypeForm, type TypeEditMode } from './TypeForm.js';
import { MarkerPointPicking } from './Picking.js';
import { MarkerBulk, type MarkerBulkDraft } from './Bulk.js';
import { MarkerMapping } from './Mapping.js';
import { MarkerStateStyles } from './StateStyles.js';
import { usePointHistory } from './usePointHistory.js';
import { markerPoints, markerRows, markerTarget, markerTypes, normalizeMarkerPoint, normalizeMarkerType, removeMarkerType, updateMarkerPosition } from './data.js';

interface Props { component: W3DComponent; session: W3DSession; runtime: W3DRuntime | null; assets?: CameraAssets }
export function MarkerTypeEditor(props: Props) { return <MarkerManager key={props.component.id} {...props} />; }
function MarkerManager({ component, session, runtime, assets }: Props) {
    const snapshot = useSyncExternalStore(session.subscribe, session.getSnapshot);
    const current = snapshot.document.components.find(row => row.id === component.id);
    const types = markerTypes(current?.config || {}), points = markerPoints(current?.config || {});
    const [open, setOpen] = useState(false), [selectedType, selectType] = useState(types[0]?.id || ''), [selectedPoint, selectPoint] = useState(points[0]?.id || '');
    const [typeEdit, setTypeEdit] = useState<{ id: string; baseline: unknown; mode: TypeEditMode } | null>(null);
    const [pointEdit, setPointEdit] = useState<{ id: string; baseline: unknown } | null>(null);
    const [picking, setPicking] = useState<string | null>(null), [error, setError] = useState('');
    const [advanced, setAdvanced] = useState(false), [checked, setChecked] = useState<string[]>([]);
    const [locateRequest, setLocateRequest] = useState<{ id: string; sequence: number } | null>(null);
    const [listState, setListState] = useState<MarkerListState>({ keyword: '', sort: 'name_asc', size: 100, page: 1, located: 0 });
    const [bulkDraft, setBulkDraft] = useState<MarkerBulkDraft>(() => ({ offset: [0, 0, 0], target: '', type: 'all', scale: '', color: '', styleOffset: [0, 0, 0], enableOffset: false }));
    const currentTemplate = String(asRecord(current?.config.dataMapping).template || 'separate');
    const [mappingTemplate, setMappingTemplate] = useState(currentTemplate);
    useEffect(() => { setMappingTemplate(currentTemplate); }, [currentTemplate]);
    const history = usePointHistory(session, component.id);
    const rawPoints = current?.config.points;
    useEffect(() => {
        const ids = new Set(markerRows(rawPoints).map((row, index) => normalizeMarkerPoint(row, index).id));
        setChecked(previous => previous.filter(id => ids.has(id)));
    }, [rawPoints]);
    const locatePoint = (id: string) => { selectPoint(id); setLocateRequest(previous => ({ id, sequence: (previous?.sequence || 0) + 1 })); };
    const input = useRef<HTMLInputElement>(null), mounted = useRef(false);
    useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
    const type = types.find(row => row.id === selectedType) || types[0], point = points.find(row => row.id === selectedPoint) || points[0];
    const editingType = types.find(row => row.id === typeEdit?.id), editingPoint = points.find(row => row.id === pointEdit?.id);
    const typeExists = Boolean(editingType), pointExists = Boolean(editingPoint);
    useEffect(() => { if (typeEdit && !typeExists) setTypeEdit(null); }, [typeEdit, typeExists]);
    useEffect(() => { if (pointEdit && !pointExists) setPointEdit(null); }, [pointEdit, pointExists]);
    const disabled = !current || current.locked, limit = Number(current?.config.maxPoints || 1000);
    const attempt = (operation: () => void) => {
        try { operation(); setError(''); }
        catch (reason) { setError(reason instanceof Error ? reason.message : '点位配置更新失败'); }
    };
    const addType = () => attempt(() => {
        const target = markerTarget(session, component.id), id = 'type_' + crypto.randomUUID();
        session.execute({ type: 'update_component', id: component.id, config: { types: [...markerRows(target.config.types), normalizeMarkerType({ id, name: `类型 ${markerTypes(target.config).length + 1}` })] } });
        selectType(id);
    });
    const addPoint = () => attempt(() => {
        const target = markerTarget(session, component.id), rows = markerPoints(target.config);
        if (rows.length >= Number(target.config.maxPoints || 1000)) throw new Error('点位数量已达上限');
        const id = 'point_' + crypto.randomUUID();
        session.execute({ type: 'update_component', id: component.id, config: { points: [...markerRows(target.config.points), normalizeMarkerPoint({ id, name: `点位 ${rows.length + 1}`, typeId: type?.id || markerTypes(target.config)[0]?.id || 'default' })] } });
        locatePoint(id);
    });
    const removePoint = () => attempt(() => {
        if (!point) return;
        const target = markerTarget(session, component.id), rows = markerPoints(target.config);
        session.execute({ type: 'update_component', id: component.id, config: { points: markerRows(target.config.points).filter((_, index) => rows[index].id !== point.id) } });
    });
    const preview = (state: string, enabled: boolean) => attempt(() => {
        const target = session.getSnapshot().document.components.find(row => row.id === component.id);
        const instance = target && runtime?.getScene()?.componentManager.get(target.name) as unknown as PointTypeMarkerManager | null;
        if (!instance) throw new Error('点位实例尚未就绪');
        if (state === 'clear') instance.clearAllStates();
        else if (point) instance.setPointState(point.id, state, enabled);
    });
    const importPoints = async (file: File) => {
        const baseline = current?.config.points;
        try {
            const parsed: unknown = JSON.parse(await file.text());
            if (!mounted.current) return;
            if (!Array.isArray(parsed)) throw new Error('点位 JSON 必须是数组');
            const target = markerTarget(session, component.id);
            if (target.config.points !== baseline) throw new Error('点位已变化，请重新导入');
            const fallback = type?.id || markerTypes(target.config)[0]?.id || 'default';
            session.execute({ type: 'update_component', id: component.id, config: { points: parsed.map((row, index) => normalizeMarkerPoint(row, index, fallback)) } });
            setError('');
        } catch (reason) { if (mounted.current) setError(reason instanceof Error ? reason.message : '点位导入失败'); }
    };
    const exportPoints = () => {
        const target = session.getSnapshot().document.components.find(row => row.id === component.id);
        if (!target) return;
        const url = URL.createObjectURL(new Blob([JSON.stringify(markerPoints(target.config), null, 2)], { type: 'application/json' }));
        const link = document.createElement('a'); link.href = url; link.download = `点位数据-${Date.now()}.json`; link.click(); URL.revokeObjectURL(url);
    };
    const close = () => { setOpen(false); setPicking(null); setTypeEdit(null); setPointEdit(null); };
    return <section aria-label="多类型点位配置"><p>类型 {types.length} 个 · 点位 {points.length} 个 · 上限 {limit}</p><Button onClick={() => setOpen(true)}>管理点位类型</Button>
        <Dialog open={open && Boolean(current) && !picking && !editingType && !editingPoint} onOpenChange={value => { if (!value) close(); }}><DialogContent title="多类型点位管理" className="w3dr-marker-manager" onKeyDownCapture={event => {
            if (!advanced || !(event.ctrlKey || event.metaKey) || event.altKey || (event.target instanceof Element && event.target.closest('input,textarea,select,[contenteditable="true"],[role="combobox"]'))) return;
            const key = event.key.toLowerCase();
            if (key !== 'z' && key !== 'y') return;
            event.preventDefault(); event.stopPropagation(); attempt(key === 'y' || event.shiftKey ? history.redo : history.undo);
        }}>
            <div className="w3dr-device-actions"><Button disabled={disabled} onClick={addType}>新增类型</Button><Button disabled={disabled} onClick={addPoint}>新增点位</Button><Button disabled={disabled} onClick={() => input.current?.click()}>导入点位 JSON</Button><Button onClick={exportPoints}>导出点位 JSON</Button><Button aria-pressed={advanced} onClick={() => setAdvanced(value => !value)}>{advanced ? '隐藏高级设置' : '显示高级设置'}</Button></div>
            <input ref={input} type="file" accept=".json,application/json" hidden onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void importPoints(file); }} />
            {error && <p role="alert" className="w3dr-error">{error}</p>}
            <div className="w3dr-marker-columns"><section className="w3dr-marker-types"><h3>类型</h3><div className="w3dr-marker-list">{types.map(row => <Button key={row.id} className="w3dr-marker-row" aria-pressed={type?.id === row.id} onClick={() => selectType(row.id)}><strong>{row.name}</strong><span>{row.id} · {row.resourceType}</span></Button>)}</div>
                {type ? <><p>基础尺寸 {type.size} · 缩放 {type.scale}</p><p>{type.resourceUrl || '未绑定资源'}</p><div className="w3dr-device-actions">{(['basic', 'resource', 'style'] as const).map(mode => <Button size="sm" key={mode} onClick={() => setTypeEdit({ id: type.id, mode, baseline: markerRows(current?.config.types)[types.indexOf(type)] })}>{({ basic: '编辑基础信息', resource: '绑定类型资源', style: '编辑样式参数' })[mode]}</Button>)}<Button size="sm" disabled={disabled} onClick={() => attempt(() => removeMarkerType(session, component.id, type.id))}>删除类型</Button></div></> : <p>暂无类型。</p>}
                {current && type && <MarkerStateStyles component={current} session={session} typeId={type.id} run={attempt} />}
                {current && advanced && <MarkerMapping component={current} session={session} runtime={runtime} run={attempt} template={mappingTemplate} setTemplate={setMappingTemplate} />}
            </section><section><h3>点位</h3><MarkerPointList points={points} selected={point?.id} onSelect={selectPoint} checked={checked} onChecked={setChecked} locateRequest={locateRequest} state={listState} onState={setListState} />
                <MarkerBulk points={points} types={types} checked={checked} disabled={disabled} draft={bulkDraft} onDraft={setBulkDraft} apply={(label, ids, operation) => attempt(() => history.apply(label, ids, operation))} />
                {advanced && <details><summary>最近操作与局部历史</summary><div className="w3dr-device-actions"><Button disabled={disabled || !history.canUndo} onClick={() => attempt(history.undo)}>撤销上一步</Button><Button disabled={disabled || !history.canRedo} onClick={() => attempt(history.redo)}>重做上一步</Button><Button onClick={history.clearLogs}>清空日志</Button><Button onClick={history.clearHistory}>清空局部历史</Button></div>{!history.logs.length && <p>暂无日志。</p>}{history.logs.map(log => <Button key={log.id} className="w3dr-marker-operation" onClick={() => { if (log.pointIds[0]) locatePoint(log.pointIds[0]); }}>{log.time} · {log.text}</Button>)}</details>}
                {point && <div className="w3dr-marker-point-detail"><h4>{point.name}</h4><p>{point.id} · {point.typeId}</p><CameraVector label="当前点位坐标" value={point.position} disabled={disabled} onChange={position => attempt(() => updateMarkerPosition(session, component.id, point.id, () => position as number[]))} /><div className="w3dr-device-actions"><Button disabled={disabled || !runtime} onClick={() => setPicking(point.id)}>拾取点位坐标</Button><Button onClick={() => setPointEdit({ id: point.id, baseline: markerRows(current?.config.points)[points.indexOf(point)] })}>编辑点位属性</Button><Button disabled={disabled} onClick={removePoint}>删除点位</Button></div>
                    <div className="w3dr-device-actions">{(['hover', 'click', 'highlight'] as const).map(state => <span key={state}>{[true, false].map(value => <Button size="sm" key={String(value)} disabled={!runtime} onClick={() => preview(state, value)}>{({ hover: '悬停', click: '点击', highlight: '高亮' })[state]}{value ? '开' : '关'}</Button>)}</span>)}<Button size="sm" disabled={!runtime} onClick={() => preview('clear', false)}>清空点位状态</Button></div>
                </div>}
            </section></div><div className="w3dr-dialog-actions"><Button onClick={close}>关闭点位管理</Button></div>
        </DialogContent></Dialog>
        {current && typeEdit && editingType && <MarkerTypeForm component={current} session={session} type={editingType} baseline={typeEdit.baseline} mode={typeEdit.mode} assets={assets} onClose={() => setTypeEdit(null)} onSaved={id => { selectType(id); setTypeEdit(null); }} />}
        {current && pointEdit && editingPoint && <MarkerPointForm component={current} session={session} point={editingPoint} baseline={pointEdit.baseline} types={types} onClose={() => setPointEdit(null)} onSaved={id => { locatePoint(id); setPointEdit(null); }} />}
        {current && picking && <MarkerPointPicking component={current} session={session} runtime={runtime} pointId={picking} onClose={() => setPicking(null)} />}
    </section>;
}
