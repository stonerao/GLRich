import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { Button, Dialog, DialogContent, FieldRow, Input, NumericField, Select, Textarea } from '@w3d/ui';
import { asRecord, type Config, type W3DComponent, type W3DSession } from '../../../core/index.js';
import { coordinatePatch, coordinatePoints, createTrafficGeoCoordinateTransformer, editableControlPoint, fitMethods, fitMetric, normalizeTrafficCoordinateSystemConfig, parseControlPoints, rounded, serializeControlPoints } from './data.js';

interface Props { component: W3DComponent; session: W3DSession }

function CoordinateForm({ component, session }: Props) {
    const raw = component.config.coordinateSystem;
    const coordinate = useMemo(() => normalizeTrafficCoordinateSystemConfig(asRecord(raw)), [raw]);
    const points = useMemo(() => coordinatePoints(raw), [raw]);
    const fit = useMemo(() => createTrafficGeoCoordinateTransformer(coordinate).fitResult, [coordinate]);
    const [json, setJson] = useState('[]'), [message, setMessage] = useState(''), [error, setError] = useState('');
    useEffect(() => {
        const authorPoints = asRecord(coordinatePatch(raw, {}).fitting).controlPoints as unknown[];
        setJson(serializeControlPoints(authorPoints)); setError('');
    }, [raw]);
    const commit = (patch: Config): boolean => {
        try {
            const current = session.getSnapshot().document.components.find(item => item.id === component.id);
            if (!current) throw new Error('组件已移除');
            session.execute({ type: 'update_component', id: component.id, config: { coordinateSystem: coordinatePatch(current.config.coordinateSystem, patch) } });
            setError(''); setMessage('坐标配置已更新');
            return true;
        } catch (reason) { setError(reason instanceof Error ? reason.message : '坐标配置更新失败'); return false; }
    };
    const commitPoints = (items: unknown[]) => commit({ fitting: { controlPoints: items.map(editableControlPoint) } });
    const updatePoint = (index: number, patch: Config) => commitPoints(points.map((point, at) => at === index ? { ...point, ...patch } : point));
    const updateAxis = (index: number, key: 'model' | 'geo', axis: number, value: number) => {
        const next = [...(points[index][key] || [0, 0, 0])];
        next[axis] = rounded(value, key === 'geo' && axis < 2 ? 8 : 4);
        return updatePoint(index, { [key]: next });
    };
    const applyJson = () => {
        try { commit({ fitting: { controlPoints: parseControlPoints(json) } }); }
        catch (reason) { setError(reason instanceof Error ? reason.message : '控制点 JSON 格式错误'); }
    };
    const formatJson = () => {
        try { setJson(serializeControlPoints(parseControlPoints(json))); setError(''); }
        catch (reason) { setError(reason instanceof Error ? reason.message : '控制点 JSON 格式错误'); }
    };
    const first = points.find(point => point.valid);
    return <div className="w3dr-traffic-coordinate-form">
        <div className="w3dr-traffic-coordinate-options">
            <FieldRow label="坐标模式"><Select label="坐标模式" value={coordinate.mode} disabled={component.locked} options={[{ value: 'xyz', label: '三维坐标 (XYZ)' }, { value: 'geo', label: '经纬度 (Geo)' }]} onValueChange={mode => commit({ mode })} /></FieldRow>
            <FieldRow label="拟合方式"><Select label="拟合方式" value={String(coordinate.fitting.method)} disabled={component.locked} options={fitMethods} onValueChange={method => commit({ fitting: { method } })} /></FieldRow>
        </div>
        <div className="w3dr-traffic-coordinate-origin">{['经度', '纬度', '高度'].map((axis, index) => <FieldRow key={axis} label={'ENU 原点' + axis}><NumericField aria-label={'ENU 原点' + axis} value={rounded(coordinate.originLngLatAlt[index], index < 2 ? 8 : 4)} step={index < 2 ? 0.00000001 : 0.0001} disabled={component.locked} nullable onValueCommit={value => {
            const origin = [...coordinate.originLngLatAlt]; origin[index] = rounded(value ?? 0, index < 2 ? 8 : 4); return commit({ originLngLatAlt: origin });
        }} /></FieldRow>)}</div>
        <div className="w3dr-device-actions"><Button disabled={component.locked} onClick={() => commitPoints([...points, editableControlPoint({}, points.length)])}>新增控制点</Button><Button disabled={component.locked || !first} onClick={() => { if (first) commit({ originLngLatAlt: first.geo }); }}>首点设原点</Button><Button disabled={component.locked} onClick={applyJson}>应用控制点</Button></div>
        <div className="w3dr-traffic-coordinate-table"><table><thead><tr><th>名称</th><th>模型 X / Y / Z</th><th>经度 / 纬度 / 高度</th><th>操作</th></tr></thead><tbody>
            {points.map((point, index) => <tr key={point.id + ':' + index}>
                <td><Input aria-label={`控制点 ${index + 1} 名称`} key={point.name} defaultValue={point.name} disabled={component.locked} onBlur={event => { if (event.target.value !== point.name) updatePoint(index, { name: event.target.value }); }} /></td>
                {(['model', 'geo'] as const).map(key => <td key={key}><div className="w3dr-traffic-coordinate-values">{[0, 1, 2].map(axis => <NumericField key={axis} aria-label={`控制点 ${index + 1} ${key === 'model' ? ['X', 'Y', 'Z'][axis] : ['经度', '纬度', '高度'][axis]}`} value={point[key]?.[axis] ?? 0} step={key === 'geo' && axis < 2 ? 0.00000001 : 0.0001} disabled={component.locked} nullable onValueCommit={value => updateAxis(index, key, axis, value ?? 0)} />)}</div></td>)}
                <td><Button size="sm" disabled={component.locked} aria-label={`删除控制点 ${index + 1}`} onClick={() => commitPoints(points.filter((_, at) => at !== index))}>删除</Button></td>
            </tr>)}
        </tbody></table>{!points.length && <p>暂无控制点，可新增或通过 JSON 导入。</p>}</div>
        <details><summary>高级配置 · 控制点 JSON</summary><Textarea aria-label="控制点 JSON" value={json} spellCheck={false} rows={8} disabled={component.locked} onChange={event => { setJson(event.target.value); setError(''); setMessage(''); }} onKeyDown={event => { if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') { event.preventDefault(); applyJson(); } }} /><div className="w3dr-device-actions"><Button disabled={component.locked} onClick={formatJson}>格式化</Button><Button disabled={component.locked} onClick={applyJson}>应用 JSON</Button></div></details>
        <p className="w3dr-property-message">控制点使用 model [x,y,z] 与 geo [lng,lat,alt]。2D 四参数至少 2 点，3D 七参数至少 3 点，仿射至少 4 点。</p>
        <section aria-label="坐标拟合结果" role="status"><strong>{fit.valid ? `${String(fit.label)} 已生效` : String(fit.message || '未启用拟合')}</strong><p>有效控制点 {points.filter(point => point.valid).length} 个{fit.valid ? `，RMS ${fitMetric(fit.rms)} m，最大残差 ${fitMetric(fit.maxResidual)} m` : ''}</p></section>
        {error && <p role="alert" className="w3dr-error">{error}</p>}{message && <p role="status">{message}</p>}
    </div>;
}

export function TrafficCoordinateEditor({ component, session }: Props) {
    const [open, setOpen] = useState(false);
    const snapshot = useSyncExternalStore(session.subscribe, session.getSnapshot);
    const current = snapshot.document.components.find(item => item.id === component.id);
    const fit = createTrafficGeoCoordinateTransformer(asRecord(component.config.coordinateSystem)).fitResult;
    return <section className="w3dr-traffic-coordinate-launch"><p>{fit.valid ? `${String(fit.label)} · RMS ${fitMetric(fit.rms)} m` : String(fit.message || '未启用拟合')}</p><Button onClick={() => setOpen(true)}>编辑坐标拟合</Button>
        <Dialog open={open && Boolean(current)} onOpenChange={setOpen}><DialogContent title="经纬度与三维坐标拟合" description="配置组件的 ENU 原点与控制点，供设备坐标双向换算使用。" className="w3dr-traffic-coordinate-dialog">
            {current && <CoordinateForm component={current} session={session} />}
            <div className="w3dr-dialog-actions"><Button onClick={() => setOpen(false)}>关闭</Button></div>
        </DialogContent></Dialog>
    </section>;
}
