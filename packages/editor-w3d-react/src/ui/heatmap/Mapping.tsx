import { ArrowDown, ArrowUp, Trash2 } from 'lucide-react';
import { Button, ColorField, EmptyState, FieldRow, IconButton, NumericField } from '@w3d/ui';
import type { Config } from '../../core/index.js';
import { moveItem } from '../areas/data.js';
import type { HeatRow } from './data.js';

export function HeatMapping({ rows, gradient, disabled, onChange }: { rows: HeatRow<Config>[]; gradient: boolean; disabled: boolean; onChange(rows: HeatRow<Config>[]): void }) {
    const field = gradient ? 'stop' : 'value', noun = gradient ? '颜色节点' : '阈值映射';
    const update = (key: string, patch: Config) => onChange(rows.map(row => row.key === key ? { ...row, value: { ...row.value, ...patch } } : row));
    return <div className="w3dr-heat-list"><div className="w3dr-heat-actions"><Button disabled={disabled} onClick={() => onChange([...rows, { key: crypto.randomUUID(), value: { [field]: gradient && rows.length ? Math.min(1, rows.length / (rows.length + 1)) : 0, color: gradient ? '#2563eb' : '#22c55e' } }])}>新增{noun}</Button><p className="w3dr-property-message">保存时按{gradient ? '节点位置' : '阈值'}从小到大排列。</p></div>
        {!rows.length && <EmptyState title={'暂无' + noun} description={gradient ? '留空使用默认色带。' : '留空使用连续颜色梯度。'} />}{rows.map(({ key, value }, index) => { const prefix = noun + (index + 1); return <section className="w3dr-heat-row" key={key} aria-label={prefix}><header><strong>{prefix}</strong><div><IconButton label={prefix + '上移'} disabled={disabled || index === 0} onClick={() => onChange(moveItem(rows, index, -1))}><ArrowUp size={14} /></IconButton><IconButton label={prefix + '下移'} disabled={disabled || index === rows.length - 1} onClick={() => onChange(moveItem(rows, index, 1))}><ArrowDown size={14} /></IconButton><IconButton label={prefix + '删除'} disabled={disabled} onClick={() => onChange(rows.filter(row => row.key !== key))}><Trash2 size={14} /></IconButton></div></header><div className="w3dr-heat-mapping-grid"><FieldRow label={gradient ? '位置（0—1）' : '阈值'}><NumericField aria-label={prefix + (gradient ? '位置' : '数值')} value={Number(value[field])} min={gradient ? 0 : undefined} max={gradient ? 1 : undefined} step={0.01} disabled={disabled} onValueCommit={next => { if (next !== null) update(key, { [field]: next }); }} /></FieldRow><FieldRow label="颜色"><ColorField label={prefix + '颜色'} value={String(value.color)} disabled={disabled} onValueChange={next => update(key, { color: next })} /></FieldRow></div></section>; })}
    </div>;
}
