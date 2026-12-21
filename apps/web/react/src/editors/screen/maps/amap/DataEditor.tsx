import { useState } from 'react';
import { analysisNumeric, readPath, record, writePath, type DataRecord } from '@w3d/screen-core';
import { Button, FieldRow, NumericField } from '@w3d/ui';
import { ChartSection, CommitInput, type EditOption } from '../../charts/Fields';

export function AmapDataEditor({ option, edit }: { option: DataRecord; edit: EditOption }) {
    const dataset = record(option.dataset), rows = Array.isArray(dataset.markers) ? dataset.markers : [], [page, setPage] = useState(0), current = Math.min(page, Math.max(0, Math.ceil(rows.length / 20) - 1));
    const change = (update: (rows: unknown[]) => void) => edit(draft => { const next = structuredClone(rows); update(next); draft.dataset = { ...record(draft.dataset), markers: next }; });
    return <ChartSection title="静态标记数据"><p className="muted">经纬度与数值分别编辑。0 为有效值，空值保持 null；圆形标记以非负数值作为半径。数据模型使用数据绑定中的经度、纬度和数值映射。</p>
        {rows.slice(current * 20, current * 20 + 20).map((item, position) => { const index = current * 20 + position, row = record(item); return <div className="amap-coordinate-row" key={index}><strong>标记 {index + 1}</strong><FieldRow label="名称"><CommitInput label={`标记 ${index + 1} 名称`} value={row.name} onCommit={name => change(next => { next[index] = { ...record(next[index]), name }; })} /></FieldRow>
            {[{ label: '经度', path: ['position', 0], min: -180, max: 180 }, { label: '纬度', path: ['position', 1], min: -90, max: 90 }, { label: '数值', path: ['value'] }].map(field => <FieldRow label={field.label} key={field.label}><NumericField nullable aria-label={`标记 ${index + 1} ${field.label}`} value={analysisNumeric(readPath(row, field.path))} min={field.min} max={field.max} onValueCommit={value => change(next => { const updated = structuredClone(record(next[index])); writePath(updated, field.path, value); next[index] = updated; })} /></FieldRow>)}<Button variant="ghost" onClick={() => change(next => { next.splice(index, 1); })}>删除标记 {index + 1}</Button></div>; })}
        <div className="chart-data-actions"><Button disabled={current === 0} onClick={() => setPage(current - 1)}>上一页</Button><span>{current + 1} / {Math.max(1, Math.ceil(rows.length / 20))}</span><Button disabled={(current + 1) * 20 >= rows.length} onClick={() => setPage(current + 1)}>下一页</Button><Button onClick={() => change(next => { next.push({ name: '', position: [null, null], value: null }); })}>添加标记</Button></div>
    </ChartSection>;
}
