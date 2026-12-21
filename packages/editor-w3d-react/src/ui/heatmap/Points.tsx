import { ArrowDown, ArrowUp, Trash2 } from 'lucide-react';
import { Button, EmptyState, FieldRow, IconButton, NumericField } from '@w3d/ui';
import type { Config } from '../../core/index.js';
import { moveItem } from '../areas/data.js';
import { newHeatPoint, readHeatPoint, updateHeatPoint, type HeatPoint, type HeatRow, type PointField } from './data.js';

export function HeatPoints({ rows, config, disabled, onChange, onImport, onGenerate }: { rows: HeatRow<HeatPoint>[]; config: Config; disabled: boolean; onChange(rows: HeatRow<HeatPoint>[]): void; onImport(append: boolean): void; onGenerate(field: 'size' | 'height'): void }) {
    return <div className="w3dr-heat-list"><div className="w3dr-heat-actions"><Button disabled={disabled} onClick={() => onChange([...rows, { key: crypto.randomUUID(), value: newHeatPoint(rows.map(row => row.value)) }])}>新增热力点</Button><Button disabled={disabled} onClick={() => onImport(false)}>从点位管理导入</Button><Button disabled={disabled} onClick={() => onImport(true)}>追加导入</Button><Button disabled={disabled || !rows.length} onClick={() => onGenerate('size')}>按数值生成尺寸</Button><Button disabled={disabled || !rows.length} onClick={() => onGenerate('height')}>按数值生成高度</Button><Button variant="danger" disabled={disabled || !rows.length} onClick={() => onChange([])}>清空点位</Button></div>
        {!rows.length && <EmptyState title="暂无热力点" description="新增热力点，或从点位管理导入数据。" />}{rows.map(({ key, value }, index) => {
            const point = readHeatPoint(value, index, config), prefix = '热力点' + (index + 1);
            return <section className="w3dr-heat-row" key={key} aria-label={prefix}><header><strong>{prefix} · {String(point.id)}</strong><div><IconButton label={prefix + '上移'} disabled={disabled || index === 0} onClick={() => onChange(moveItem(rows, index, -1))}><ArrowUp size={14} /></IconButton><IconButton label={prefix + '下移'} disabled={disabled || index === rows.length - 1} onClick={() => onChange(moveItem(rows, index, 1))}><ArrowDown size={14} /></IconButton><IconButton label={prefix + '删除'} disabled={disabled} onClick={() => onChange(rows.filter(row => row.key !== key))}><Trash2 size={14} /></IconButton></div></header><div className="w3dr-heat-grid">
                {(['x', 'y', 'z', 'value', 'size', 'height'] as PointField[]).map(field => { const label = field === 'value' ? '数值' : field === 'size' ? '尺寸' : field === 'height' ? '高度' : field.toUpperCase(), optional = field === 'size' || field === 'height'; return <FieldRow label={label + (optional ? '（可选）' : '')} key={field}><NumericField aria-label={prefix + label} value={point[field] as number | null} nullable={optional} step={0.0001} disabled={disabled} placeholder={optional ? '跟随全局映射' : undefined} onValueCommit={next => { if (next !== null || optional) onChange(rows.map(row => row.key === key ? { ...row, value: updateHeatPoint(row.value, field, next, config) } : row)); }} /></FieldRow>; })}
            </div></section>;
        })}
    </div>;
}
