import { useState } from 'react';
import { ArrowDown, ArrowUp, Crosshair, Plus, Trash2 } from 'lucide-react';
import { Button, EmptyState, IconButton, NumericField, Select } from '@w3d/ui';
import type { Config } from '../../core/index.js';
import { pointPosition, round } from '../scene/coordinates/model.js';
import { addPoint, moveItem, pointCoordinate, replaceCoordinates, updateCoordinate, type AreaPoint } from './data.js';

const pointKey = (point: Config, index: number) => point.id === undefined || point.id === null ? 'index:' + index : typeof point.id + ':' + String(point.id);
export interface PointAdapter { coordinate(point: AreaPoint, axis: number): number; update(point: AreaPoint, axis: number, value: number): AreaPoint; replace(point: AreaPoint, position: number[]): AreaPoint; append(points: AreaPoint[], copyLast: boolean): AreaPoint[] }
const areaPointAdapter: PointAdapter = { coordinate: pointCoordinate, update: updateCoordinate, replace: replaceCoordinates, append: addPoint };
export function AreaPointsEditor({ points, label = '区域', onChange, minimum = 0, copyLast = false, sortable = false, disabled, buildingPoints = [], onPick, adapter = areaPointAdapter }: { points: AreaPoint[]; label?: string; onChange(points: AreaPoint[]): void; minimum?: number; copyLast?: boolean; sortable?: boolean; disabled?: boolean; buildingPoints?: Config[]; onPick?(index: number): void; adapter?: PointAdapter }) {
    const [selected, setSelected] = useState<string[]>([]), [error, setError] = useState('');
    const selections = points.map((_, index) => selected[index] || '');
    const change = (index: number, next: AreaPoint) => onChange(points.map((point, at) => at === index ? next : point));
    return <div className="w3dr-area-points">{!points.length && <EmptyState title="暂无点坐标" />}{points.map((point, index) => <div className="w3dr-area-point" key={index}>
        <header><strong>点 {index + 1}</strong><div>{sortable && <><IconButton label={label + '点' + (index + 1) + '上移'} disabled={disabled || index === 0} onClick={() => { onChange(moveItem(points, index, -1)); setSelected(moveItem(selections, index, -1)); }}><ArrowUp size={13} /></IconButton><IconButton label={label + '点' + (index + 1) + '下移'} disabled={disabled || index === points.length - 1} onClick={() => { onChange(moveItem(points, index, 1)); setSelected(moveItem(selections, index, 1)); }}><ArrowDown size={13} /></IconButton></>}<IconButton label={label + '删除点' + (index + 1)} disabled={disabled || points.length <= minimum} onClick={() => { onChange(points.filter((_, at) => at !== index)); setSelected(selections.filter((_, at) => at !== index)); }}><Trash2 size={13} /></IconButton></div></header>
        <div className="w3dr-area-coordinates">{['X', 'Y', 'Z'].map((axis, at) => <label key={axis}><span>{axis}</span><NumericField aria-label={label + '点' + (index + 1) + axis} value={adapter.coordinate(point, at)} step={0.0001} disabled={disabled} onValueCommit={value => { if (value !== null) change(index, adapter.update(point, at, value)); }} /></label>)}</div>
        {(buildingPoints.length > 0 || onPick) && <div className="w3dr-area-point-source"><Select label={label + '点' + (index + 1) + '参考点位'} value={selected[index] || ''} disabled={disabled || !buildingPoints.length} placeholder="选择点位" options={buildingPoints.map((item, at) => ({ value: pointKey(item, at), label: String(item.name || '点位' + (at + 1)) + ' (' + String(item.id ?? at) + ')' }))} onValueChange={value => setSelected(previous => { const next = [...previous]; next[index] = value; return next; })} /><Button size="sm" disabled={disabled || !selected[index]} onClick={() => {
            const target = buildingPoints.find((item, at) => pointKey(item, at) === selected[index]);
            if (!target) { setError('未找到对应点位，请重新选择'); return; }
            change(index, adapter.replace(point, pointPosition(target).map(value => round(value)))); setError('');
        }}>使用点位坐标</Button>{onPick && <Button size="sm" disabled={disabled} onClick={() => onPick(index)}><Crosshair size={13} />拾取当前位置</Button>}</div>}
    </div>)}{error && <p className="w3dr-error" role="alert">{error}</p>}<Button disabled={disabled} onClick={() => { onChange(adapter.append(points, copyLast)); setSelected([...selections, '']); }}><Plus size={14} />添加点</Button></div>;
}
