import { useEffect, useRef, useState } from 'react';
import { Button, Checkbox, Dialog, DialogContent, EmptyState, FieldRow, Input, Modal, VectorField } from '@w3d/ui';
import { asRecord, type Config, type W3DSession } from '../../../core/index.js';
import { createTrafficGeoCoordinateTransformer, metric, nullableNumber, pointPosition, round } from '../coordinates/model.js';
import { buildingPointId as pointId, getBuildingPoints as getPoints, identifiedBuildingPoints, createBuildingPoint as createPoint } from './model.js';


export function PointManager({ session, pickPoint, onClose }: { session: W3DSession; pickPoint: (onPick: (point: number[]) => void) => () => void; onClose: () => void }) {
    const points = getPoints(session), coordinateSystem = asRecord(asRecord(session.getSnapshot().document.ui).buildingPointCoordinateSystem), transformer = createTrafficGeoCoordinateTransformer(coordinateSystem), validTransform = coordinateSystem.mode === 'geo' && transformer.fitResult.valid;
    const [selected, setSelected] = useState<string[]>([]), [error, setError] = useState(''), [picking, setPicking] = useState<{ targetId: string | null } | null>(null), [candidate, setCandidate] = useState<{ targetId: string | null; position: number[] } | null>(null);
    const [convertId, setConvertId] = useState<string | null>(null), [geo, setGeo] = useState(['', '', '0']);
    const cancel = useRef<(() => void) | null>(null);
    useEffect(() => () => cancel.current?.(), [session]);
    useEffect(() => { setSelected(current => current.filter(id => points.some(point => pointId(point) === id))); }, [points]);
    const commit = (change: (current: Config[]) => Config[]) => {
        try { session.execute({ type: 'update_building_points', points: change(identifiedBuildingPoints(getPoints(session))) }); setError(''); return true; }
        catch (reason) { setError(reason instanceof Error ? reason.message : '更新点位失败'); return false; }
    };
    const updatePoint = (id: string, patch: Config) => commit(current => {
        if (!current.some(point => pointId(point) === id)) throw new Error('目标点位已移除，请重新选择。');
        return current.map(point => pointId(point) === id ? { ...point, ...patch } : point);
    });
    const stopPick = () => { cancel.current?.(); cancel.current = null; setPicking(null); setCandidate(null); };
    const startPick = (targetId: string | null) => {
        try {
            cancel.current?.(); cancel.current = pickPoint(position => { cancel.current = null; setPicking(null); setCandidate({ targetId, position: position.map(value => round(value)) }); });
            setCandidate(null); setPicking({ targetId }); setError('');
        } catch (reason) { setError(reason instanceof Error ? reason.message : '无法拾取点位'); }
    };
    useEffect(() => {
        if (!picking) return;
        const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') { cancel.current?.(); cancel.current = null; setPicking(null); } };
        window.addEventListener('keydown', escape); return () => window.removeEventListener('keydown', escape);
    }, [picking]);
    const convertTarget = points.find(point => pointId(point) === convertId), lng = nullableNumber(geo[0]), lat = nullableNumber(geo[1]), alt = round(nullableNumber(geo[2]) ?? 0);
    const canConvert = validTransform && lng !== null && lat !== null && Boolean(convertTarget);
    const preview = canConvert ? transformer.geoToModel([lng, lat, alt]).map(value => round(value)) : null;
    const convertStatus = !validTransform ? coordinateSystem.mode !== 'geo' ? '请先在场景设置中应用点位坐标转换参数。' : String(transformer.fitResult.message || '当前参考点无法解算转换参数。') : !canConvert ? '请输入完整的经纬度。' : `${transformer.fitResult.label} 已生效，当前结果为实时预览。`;
    const openConvert = (point: Config) => { const lngLat = Array.isArray(point.lngLat) ? point.lngLat : []; setGeo([String(lngLat[0] ?? ''), String(lngLat[1] ?? ''), String(point.alt ?? 0)]); setConvertId(pointId(point)); setError(''); };
    const restart = () => { if (candidate) startPick(candidate.targetId); };
    return <>
        <Modal open={!picking && !candidate} onOpenChange={open => { if (!open) onClose(); }} className="w3dr-point-manager" width="min(1140px, calc(100vw - 64px))" title="点位管理器" description="编辑项目点位，或从模型表面拾取。字段在失焦或 Enter 后提交，修改可撤销。">
            <div className="w3dr-point-manager-toolbar"><span>点位总数：{points.length} · 已选择：{selected.length}</span><Button size="sm" onClick={() => commit(current => [...current, createPoint(current)])}>添加点位</Button><Button size="sm" onClick={() => startPick(null)}>拾取添加</Button><Button size="sm" variant="danger" disabled={!selected.length} onClick={() => commit(current => current.filter(point => !selected.includes(pointId(point))))}>批量删除</Button></div>
            {error && <p className="w3dr-error" role="alert">{error}</p>}
            {!points.length ? <EmptyState title="暂无点位" description="添加点位或拾取模型表面开始。" /> : <div className="w3dr-point-manager-list"><table><thead><tr>{['选择', '点位名称', '场景 XYZ', '操作'].map(label => <th key={label}>{label}</th>)}</tr></thead><tbody>
                {points.map((point, index) => <tr key={pointId(point)}><td><label className="w3dr-point-selection"><Checkbox aria-label={`选择点位 ${String(point.name)}`} checked={selected.includes(pointId(point))} onCheckedChange={checked => setSelected(current => checked === true ? [...current, pointId(point)] : current.filter(id => id !== pointId(point)))} /><span>{index + 1}</span></label></td>
                    <td><Input aria-label={`点位${index + 1} 名称`} key={pointId(point) + ':' + String(point.name)} defaultValue={String(point.name || '')} onBlur={event => { const name = event.target.value.trim(); if (name && name !== point.name) updatePoint(pointId(point), { name }); else event.target.value = String(point.name || ''); }} onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); if (event.key === 'Escape') { event.currentTarget.value = String(point.name || ''); event.currentTarget.blur(); } }} /></td>
                    <td><VectorField label={`点位${index + 1} 坐标`} value={pointPosition(point)} step={.0001} onValueCommit={position => updatePoint(pointId(point), { position: position.map(value => round(value)) })} /></td>
                    <td><div className="w3dr-point-actions"><Button size="sm" onClick={() => startPick(pointId(point))}>重拾取</Button><Button size="sm" onClick={() => openConvert(point)}>坐标转换</Button><Button size="sm" variant="danger" onClick={() => commit(current => current.filter(item => pointId(item) !== pointId(point)))}>删除</Button></div></td></tr>)}
            </tbody></table></div>}
            <div className="w3dr-dialog-actions"><Button onClick={onClose}>关闭</Button></div>
            <Dialog open={convertId !== null} onOpenChange={open => { if (!open) setConvertId(null); }}><DialogContent title="坐标转换" description={'目标点位：' + String(convertTarget?.name || '已移除')}>
                <div className="w3dr-point-convert">{geo.map((value, index) => <FieldRow key={index} label={['经度 lng', '纬度 lat', '高程 alt'][index]}><Input aria-label={['转换经度', '转换纬度', '转换高程'][index]} type="number" value={value} onChange={event => setGeo(geo.map((item, i) => i === index ? event.target.value : item))} /></FieldRow>)}
                    <p className="w3dr-scene-hint" role="status">{convertStatus}</p><p aria-label="场景坐标预览">场景 XYZ：{preview ? preview.map(metric).join(' / ') : '-- / -- / --'}</p>
                </div>{error && <p className="w3dr-error" role="alert">{error}</p>}<div className="w3dr-dialog-actions"><Button onClick={() => setConvertId(null)}>取消</Button><Button variant="primary" disabled={!canConvert} onClick={() => { if (preview && convertId && lng !== null && lat !== null && updatePoint(convertId, { position: preview, lngLat: [round(lng, 8), round(lat, 8)], alt })) setConvertId(null); }}>应用</Button></div>
            </DialogContent></Dialog>
        </Modal>
        {picking && <div className="w3dr-point-pick" role="status">点位管理器已最小化，请点击模型表面{picking.targetId ? '更新点位' : '添加点位'}；Esc 退出。<Button size="sm" onClick={stopPick}>退出拾取</Button><Button size="sm" onClick={stopPick}>恢复面板</Button></div>}
        <Dialog open={candidate !== null} onOpenChange={open => { if (!open) restart(); }}><DialogContent title="确认拾取点位" description={candidate?.targetId ? '确认后更新当前点位坐标。取消可继续拾取。' : '确认后添加到点位列表。取消可继续拾取。'}>
            <p>{candidate?.position.map(metric).join(' / ')}</p>{error && <p className="w3dr-error" role="alert">{error}</p>}<div className="w3dr-dialog-actions"><Button onClick={restart}>取消</Button><Button variant="primary" onClick={() => {
                if (!candidate) return;
                const changed = candidate.targetId ? updatePoint(candidate.targetId, { position: candidate.position }) : commit(current => [...current, createPoint(current, candidate.position)]);
                if (changed) setCandidate(null);
            }}>确认</Button></div>
        </DialogContent></Dialog>
    </>;
}
