import { useEffect, useId, useRef, useState } from 'react';
import { Button, Dialog, DialogContent, FieldRow, Input, Select, Textarea } from '@w3d/ui';
import { asRecord, type Config, type W3DSession } from '../../../core/index.js';
import { buildCoordinateConfig, coordinateFields, createRow, createTrafficGeoCoordinateTransformer, ensureRows, hasCoordinates, methods, metric, normalizeTrafficCoordinateSystemConfig, nullableNumber, parseControlRows, pointPosition, requiredPoints, round, type ControlRow, type CoordinateField } from './model.js';

export function PointCoordinateSettings({ session, pickPoint }: { session: W3DSession; pickPoint: (onPick: (point: number[]) => void) => () => void }) {
    const ui = asRecord(session.getSnapshot().document.ui), original = asRecord(ui.buildingPointCoordinateSystem), saved = normalizeTrafficCoordinateSystemConfig(original), transformer = createTrafficGeoCoordinateTransformer(saved);
    const points = (Array.isArray(ui.buildingPoints) ? ui.buildingPoints : []) as Config[];
    const bulkId = useId();
    const [open, setOpen] = useState(false), [method, setMethod] = useState('affine'), [origin, setOrigin] = useState(['0', '0', '0']), [rows, setRows] = useState<ControlRow[]>([]), [bulk, setBulk] = useState(''), [message, setMessage] = useState('');
    const [picking, setPicking] = useState<string | null>(null), [candidate, setCandidate] = useState<{ rowId: string; point: number[] } | null>(null), cancelPick = useRef<(() => void) | null>(null), baseline = useRef('');
    const draft = buildCoordinateConfig(original, origin, method, rows), draftTransformer = createTrafficGeoCoordinateTransformer(draft);
    const validCount = (normalizeTrafficCoordinateSystemConfig(draft).fitting.controlPoints as Config[]).filter(point => point.valid).length;
    const usable = saved.mode === 'geo' && transformer.fitResult.valid;
    const status = validCount < requiredPoints(method) ? `参考对照表至少需要 ${requiredPoints(method)} 个有效点。` : draftTransformer.fitResult.valid ? `${draftTransformer.fitResult.label} 已可用于点位坐标转换。` : String(draftTransformer.fitResult.message || '当前参考点无法解算转换参数。');
    useEffect(() => () => cancelPick.current?.(), [session]);
    useEffect(() => {
        if (!picking) return;
        const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') { cancelPick.current?.(); cancelPick.current = null; setPicking(null); setOpen(true); } };
        window.addEventListener('keydown', escape); return () => window.removeEventListener('keydown', escape);
    }, [picking]);
    const begin = () => {
        const nextMethod = saved.fitting.method === 'none' ? 'affine' : String(saved.fitting.method);
        setMethod(nextMethod); setOrigin(saved.originLngLatAlt.map(String)); setRows(ensureRows((saved.fitting.controlPoints as Config[]).map((point, index) => createRow(index, { ...asRecord((asRecord(original.fitting).controlPoints as Config[] | undefined)?.find(item => item.id === point.id)), ...point }, true)), nextMethod));
        baseline.current = JSON.stringify(original); setBulk(''); setMessage(''); setOpen(true);
    };
    const updateRow = (id: string, patch: Partial<ControlRow>) => setRows(current => current.map(row => row.id === id ? { ...row, ...patch } : row));
    const useOrigin = (row: ControlRow | undefined, force = false) => {
        if (!row || nullableNumber(row.lng) === null || nullableNumber(row.lat) === null) return;
        if (force || nullableNumber(origin[0]) === null || nullableNumber(origin[1]) === null || Number(origin[0]) === 0 && Number(origin[1]) === 0) setOrigin([row.lng, row.lat, row.alt || '0']);
    };
    const importRows = (replace: boolean) => {
        const imported = parseControlRows(bulk); if (!imported.length) { setMessage('未识别到有效参考点'); return; }
        setRows(ensureRows([...(replace || !rows.some(hasCoordinates) ? [] : rows), ...imported], method)); useOrigin(imported[0]); setBulk(''); setMessage(`已导入 ${imported.length} 个参考点`);
    };
    const apply = () => {
        try {
            if (baseline.current !== JSON.stringify(asRecord(asRecord(session.getSnapshot().document.ui).buildingPointCoordinateSystem))) throw new Error('转换参数已变化，请取消后重新打开。');
            session.execute({ type: 'update_ui', config: { buildingPointCoordinateSystem: draft } }); setOpen(false); setMessage(draftTransformer.fitResult.valid ? '点位坐标转换参数已更新' : status);
        } catch (reason) { setMessage(reason instanceof Error ? reason.message : '应用参数失败'); }
    };
    const reproject = () => {
        try {
            const nextPoints = points.map(point => {
                const lngLat = Array.isArray(point.lngLat) ? point.lngLat : [];
                if (lngLat.length < 2 || !Number.isFinite(Number(lngLat[0])) || !Number.isFinite(Number(lngLat[1]))) return point;
                return { ...point, position: transformer.geoToModel([Number(lngLat[0]), Number(lngLat[1]), Number(point.alt) || 0]).map(value => round(value)) };
            });
            session.execute({ type: 'update_ui', config: { buildingPoints: nextPoints } }); setMessage('已有点位已按当前转换参数重算');
        } catch (reason) { setMessage(reason instanceof Error ? reason.message : '重算失败'); }
    };
    const usePoint = (row: ControlRow) => {
        const point = points.find(item => String(item.id) === row.sourcePointId); if (!point) { setMessage('请先选择点位'); return; }
        const position = pointPosition(point).map(value => String(round(value))), geo = Array.isArray(point.lngLat) ? point.lngLat : [], patch: Partial<ControlRow> = { x: position[0], y: position[1], z: position[2] };
        if (geo.length >= 2) { patch.lng = String(round(Number(geo[0]), 8)); patch.lat = String(round(Number(geo[1]), 8)); patch.alt = String(Number(point.alt) || 0); useOrigin({ ...row, ...patch }); }
        updateRow(row.id, patch); setMessage('已带入点位管理器坐标');
    };
    const startPick = (row: ControlRow) => {
        try { cancelPick.current?.(); cancelPick.current = pickPoint(point => { cancelPick.current = null; setPicking(null); setCandidate({ rowId: row.id, point }); }); setPicking(row.id); setOpen(false); }
        catch (reason) { setMessage(reason instanceof Error ? reason.message : '无法拾取坐标'); }
    };
    const stopPick = () => { cancelPick.current?.(); cancelPick.current = null; setPicking(null); setOpen(true); };
    return <div className="w3dr-point-settings">
        <p className="w3dr-scene-hint">拟合方式：{methods.find(item => item.value === saved.fitting.method)?.label || '未配置'}<br />有效参考点：{(saved.fitting.controlPoints as Config[]).filter(point => point.valid).length} / {requiredPoints(String(saved.fitting.method))}</p>
        <p className="w3dr-scene-hint">{saved.mode !== 'geo' ? '当前还未应用点位坐标转换参数。' : usable ? `${transformer.fitResult.label} 已可用于点位坐标转换。` : String(transformer.fitResult.message)}</p>
        {transformer.fitResult.valid && <p className="w3dr-scene-hint">RMS {metric(transformer.fitResult.rms)} m，最大残差 {metric(transformer.fitResult.maxResidual)} m</p>}
        <div className="w3dr-point-actions"><Button size="sm" onClick={begin}>编辑参数</Button><Button size="sm" disabled={!usable} onClick={reproject}>重算已有点位</Button></div>
        {message && !open && <p role="status" className="w3dr-scene-hint">{message}</p>}
        {picking && <div className="w3dr-point-pick" role="status">请点击模型表面拾取 XYZ；Esc 取消。<Button size="sm" onClick={stopPick}>取消拾取</Button></div>}
        <Dialog open={open} onOpenChange={setOpen}><DialogContent className="w3dr-point-dialog" title="点位坐标转换" description="选择点位、拾取模型表面或粘贴参考对照表。应用参数前不会改写项目。">
            <div className="w3dr-point-editor"><aside>
                <FieldRow label="拟合方式"><Select label="拟合方式" value={method} options={methods} onValueChange={value => { setMethod(value); setRows(ensureRows(rows.filter(row => hasCoordinates(row) || row.sourcePointId), value)); }} /></FieldRow>
                <label>ENU 原点 (lng / lat / alt)</label><div className="w3dr-point-origin">{origin.map((value, index) => <Input type="number" key={index} aria-label={['原点经度', '原点纬度', '原点高程'][index]} value={value} onChange={event => setOrigin(origin.map((item, i) => i === index ? event.target.value : item))} />)}</div>
                <Button size="sm" disabled={!rows.some(row => nullableNumber(row.lng) !== null && nullableNumber(row.lat) !== null)} onClick={() => useOrigin(rows.find(row => nullableNumber(row.lng) !== null && nullableNumber(row.lat) !== null), true)}>用首个参考点作原点</Button>
                <label htmlFor={bulkId}>批量粘贴</label><Textarea id={bulkId} aria-label="批量粘贴参考点" rows={6} value={bulk} onChange={event => setBulk(event.target.value)} placeholder={'名称,lng,lat,alt,x,y,z\nA,121.1,31.2,0,10,0,20'} />
                <div className="w3dr-point-actions"><Button size="sm" onClick={() => importRows(false)}>追加</Button><Button size="sm" onClick={() => importRows(true)}>覆盖</Button></div>
                <p className="w3dr-scene-hint">支持 Excel / CSV，中英文列名及制表符。</p>
                <div className="w3dr-point-status" role="status">有效参考点：{validCount} / 至少 {requiredPoints(method)}<p>{status}</p>{draftTransformer.fitResult.valid && <p>RMS {metric(draftTransformer.fitResult.rms)} m，最大残差 {metric(draftTransformer.fitResult.maxResidual)} m</p>}</div>
                <Button size="sm" onClick={() => setRows([...rows, createRow(rows.length)])}>添加参考点</Button>{message && <p role="status" className="w3dr-scene-hint">{message}</p>}
            </aside><div className="w3dr-point-table-wrap"><table className="w3dr-point-table"><thead><tr>{['名称', '经度', '纬度', '高程', 'X', 'Y', 'Z', '点位管理器坐标', '操作'].map(label => <th key={label}>{label}</th>)}</tr></thead><tbody>
                {rows.map((row, index) => <tr key={row.id}><td><Input aria-label={`参考点${index + 1} 名称`} value={row.name} onChange={event => updateRow(row.id, { name: event.target.value })} /></td>
                    {coordinateFields.map((field: CoordinateField) => <td key={field}><Input type="number" aria-label={`参考点${index + 1} ${field}`} value={row[field]} onChange={event => updateRow(row.id, { [field]: event.target.value })} /></td>)}
                    <td><Select label={`参考点${index + 1} 来源点位`} placeholder="选择点位" value={row.sourcePointId} options={points.map((point, i) => ({ value: String(point.id), label: String(point.name || '点位' + (i + 1)) }))} onValueChange={sourcePointId => updateRow(row.id, { sourcePointId })} /><Button size="sm" onClick={() => usePoint(row)}>使用点位</Button></td>
                    <td><div className="w3dr-point-row-actions"><Button size="sm" onClick={() => startPick(row)}>拾取XYZ</Button><Button size="sm" onClick={() => setRows([...rows, { ...row, id: crypto.randomUUID(), name: row.name + ' 副本' }])}>复制</Button><Button size="sm" variant="danger" onClick={() => setRows(ensureRows(rows.filter(item => item.id !== row.id), method))}>删除</Button></div></td></tr>)}
            </tbody></table></div></div>
            <div className="w3dr-dialog-actions"><Button onClick={() => setOpen(false)}>取消</Button><Button variant="primary" onClick={apply}>应用参数</Button></div>
        </DialogContent></Dialog>
        <Dialog open={candidate !== null} onOpenChange={value => { if (!value) { setCandidate(null); setOpen(true); } }}><DialogContent title="确认参考点坐标" description="确认后仅更新草稿中的 XYZ。">
            <p>{candidate?.point.map(value => metric(value)).join(' / ')}</p><div className="w3dr-dialog-actions"><Button onClick={() => { setCandidate(null); setOpen(true); }}>取消</Button><Button variant="primary" onClick={() => { if (candidate) { const [x, y, z] = candidate.point.map(value => String(round(value))); updateRow(candidate.rowId, { x, y, z }); } setCandidate(null); setOpen(true); }}>确认</Button></div>
        </DialogContent></Dialog>
    </div>;
}
