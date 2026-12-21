import { useState } from 'react';
import { ArrowDown, ArrowUp, Trash2 } from 'lucide-react';
import { Button, EmptyState, FieldRow, IconButton, Input, Select } from '@w3d/ui';
import type { Config } from '../../core/index.js';
import { moveItem, type AreaPoint } from '../areas/data.js';
import { AreaPointsEditor } from '../areas/Points.js';
import { newPath, pathOverride, pathPointAdapter, pointsField, type PathKind, type PathRow } from './data.js';

export function PathList({ rows, kind, onChange, disabled, buildingPoints, onPick }: { rows: PathRow[]; kind: PathKind; onChange(rows: PathRow[]): void; disabled: boolean; buildingPoints: Config[]; onPick(key: string, pointIndex: number): void }) {
    const [collapsed, setCollapsed] = useState<string[]>([]), noun = kind === 'migration' ? '线条' : '路径', field = pointsField(kind);
    const update = (key: string, value: Config) => onChange(rows.map(row => row.key === key ? { ...row, value } : row));
    return <div className="w3dr-path-list"><div className="w3dr-path-actions"><Button disabled={disabled} onClick={() => onChange([...rows, { key: crypto.randomUUID(), value: newPath(rows.map(row => row.value), kind) }])}>新增{noun}</Button><Button onClick={() => setCollapsed([])}>全部展开</Button><Button onClick={() => setCollapsed(rows.map(row => row.key))}>全部收起</Button></div>
        {!rows.length && <EmptyState title={'暂无' + noun} description={'点击新增' + noun + '，设置至少两个点。'} />}{rows.map(({ key, value }, index) => {
            const prefix = noun + (index + 1);
            return <section className="w3dr-path-row" key={key} aria-label={prefix}><header><strong>{prefix} · {String(value.id)}</strong><div><Button size="sm" onClick={() => setCollapsed(previous => previous.includes(key) ? previous.filter(item => item !== key) : [...previous, key])}>{collapsed.includes(key) ? '展开' : '收起'}</Button><IconButton label={prefix + '上移'} disabled={disabled || index === 0} onClick={() => onChange(moveItem(rows, index, -1))}><ArrowUp size={14} /></IconButton><IconButton label={prefix + '下移'} disabled={disabled || index === rows.length - 1} onClick={() => onChange(moveItem(rows, index, 1))}><ArrowDown size={14} /></IconButton><IconButton label={prefix + '删除'} disabled={disabled} onClick={() => onChange(rows.filter(row => row.key !== key))}><Trash2 size={14} /></IconButton></div></header>
                <div className="w3dr-path-row-body" hidden={collapsed.includes(key)}><div className="w3dr-path-grid"><FieldRow label="ID"><Input aria-label={prefix + 'ID'} value={String(value.id ?? '')} disabled={disabled} onChange={event => update(key, { ...value, id: event.target.value.trim() })} /></FieldRow>
                    {kind === 'migration' && <><FieldRow label="渲染模式"><Select label={prefix + '渲染模式'} value={String(value.type || 'inherit')} disabled={disabled} options={[{ value: 'inherit', label: '继承全局' }, ...['meshline', 'shader', 'particle', 'process'].map(value => ({ value, label: value }))]} onValueChange={next => update(key, pathOverride(value, 'type', next))} /></FieldRow><FieldRow label="路径插值"><Select label={prefix + '路径插值'} value={String(value.pathMode || 'inherit')} disabled={disabled} options={[{ value: 'inherit', label: '继承全局' }, { value: 'curve', label: '平滑曲线' }, { value: 'polyline', label: '显式折线' }]} onValueChange={next => update(key, pathOverride(value, 'pathMode', next))} /></FieldRow></>}
                </div><AreaPointsEditor points={value[field] as AreaPoint[]} label={prefix} minimum={2} copyLast sortable disabled={disabled} buildingPoints={buildingPoints} adapter={pathPointAdapter} onChange={points => update(key, { ...value, [field]: points })} onPick={pointIndex => onPick(key, pointIndex)} /></div>
            </section>;
        })}
    </div>;
}
