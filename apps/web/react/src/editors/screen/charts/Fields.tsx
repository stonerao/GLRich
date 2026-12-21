import { useState, type ReactNode } from 'react';
import { ColorField, FieldRow, Input, InsetsField, NumericField, PaintField, Select, Switch, type InsetsValue } from '@w3d/ui';
import type { DataRecord } from '@w3d/screen-core';
import { readPath, writePath, type ChartField, type FieldPath } from './schema';
import { setLegendIcon } from './settings/legend';
import { axisRangeValue } from './settings/axes';

export type EditOption = (update: (draft: DataRecord) => void) => void;

export function CommitInput({ value, label, onCommit, placeholder, maxLength, list, disabled }: { value: unknown; label: string; onCommit: (value: string) => void; placeholder?: string; maxLength?: number; list?: string; disabled?: boolean }) {
    const [editing, setEditing] = useState<string | null>(null);
    const current = value === null || value === undefined ? '' : String(value);
    return <Input data-mogl-escape-cancel="" aria-label={label} value={editing ?? current} placeholder={placeholder} maxLength={maxLength} list={list} disabled={disabled}
        onChange={event => setEditing(event.target.value)} onBlur={() => { if (editing !== null && editing !== current) onCommit(editing); setEditing(null); }}
        onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); if (event.key === 'Escape') { setEditing(null); event.stopPropagation(); } }} />;
}
export function ChartSection({ title, children }: { title: string; children: ReactNode }) {
    return <section className="chart-config-section"><h3>{title}</h3>{children}</section>;
}

export function ChartColor({ value, onChange, label }: { value: unknown; onChange: (value: unknown) => void; label: string }) {
    return <PaintField className="chart-color-control" value={value} onValueChange={onChange} label={label} />;
}

export function ChartFields({ option, edit, fields, prefix = [] }: { option: DataRecord; edit: EditOption; fields: ChartField[]; prefix?: FieldPath }) {
    return <div className="chart-config-fields">{fields.map(field => {
        const path = [...prefix, ...field.path.split('.').map(part => /^\d+$/.test(part) ? Number(part) : part)], stored = readPath(option, path), value = stored === undefined ? field.fallback : stored;
        const label = field.label, aria = prefix.join('.') + ' ' + label;
        const set = (next: unknown) => edit(draft => {
            if (field.numericString && typeof next === 'number') next = String(next);
            if (prefix[0] === 'xAxis' && field.path === 'axisLabel.interval') next = next === null || next === 0 ? 'auto' : Number(next);
            if (prefix[0] === 'yAxis' && ['min', 'max', 'interval'].includes(field.path)) next = axisRangeValue(next);
            writePath(draft, path, next);
            if (prefix[0] === 'legend' && field.path === 'textStyle.color') writePath(draft, [...prefix, 'pageTextStyle', 'color'], next);
        });
        const options = [...field.options || []];
        if (field.kind === 'select' && value !== undefined && !options.some(item => item.value === String(value))) options.push({ value: String(value), label: '自定义：' + String(value) });
        return <FieldRow key={path.join('.')} label={label}>
            {field.kind === 'switch' ? <Switch aria-label={aria} checked={value === true || value === 1} onCheckedChange={set} /> :
                field.kind === 'padding' ? <InsetsField label={aria} value={value as InsetsValue} min={field.min} max={field.max} onValueCommit={set} /> :
                field.kind === 'number' ? <NumericField aria-label={aria} nullable={field.nullable} value={field.numericString ? parseFloat(String(value)) || Number(field.fallback || 0) : typeof value === 'number' ? value : field.nullable ? null : Number(field.fallback || 0)} min={field.min} max={field.max} step={field.step} precision={field.precision} onValueCommit={set} /> :
                field.kind === 'color' ? field.solidOnly ? <ColorField label={aria} value={typeof value === 'string' ? value : ''} onValueChange={set} /> : <ChartColor label={aria} value={value} onChange={next => set(next === '' ? null : next)} /> :
                field.kind === 'select' ? <Select label={aria} value={String(value ?? '')} options={options} onValueChange={next => {
                    if (next === 'true' || next === 'false') set(next === 'true');
                    else if (field.path === 'yAxisIndex' && prefix[0] === 'series') set(Number(next));
                    else if (field.path === 'dimension' && prefix[0] === 'visualMap' && ['0', '1', '2'].includes(next)) set(Number(next));
                    else if (field.path === 'icon' && prefix[0] === 'legend') edit(draft => setLegendIcon(draft, prefix, next));
                    else if (field.path === 'triggerOn' && prefix[0] === 'tooltip') edit(draft => { writePath(draft, path, next); writePath(draft, [...prefix, 'axisPointer', 'type'], next === 'click' ? 'none' : 'line'); });
                    else set(next);
                }} /> : field.kind === 'unit' && field.step !== undefined && (typeof value === 'number' || value === null) ? <NumericField aria-label={aria} value={value} nullable step={field.step} min={field.min} max={field.max} onValueCommit={set} />
                    : <div className="chart-position-field">{field.kind === 'unit' && field.options && <Select label={aria + '预设'} value={field.options.some(item => item.value === String(value)) ? String(value) : '__custom__'} options={[...field.options, { value: '__custom__', label: '自定义' }]} onValueChange={next => { if (next !== '__custom__') set(next); }} />}<CommitInput label={aria} value={value} onCommit={next => set(field.kind === 'unit' ? next === '' ? undefined : /^-?(?:\d+\.?\d*|\.\d+)$/.test(next) ? Number(next) : next : next)} /></div>}
        </FieldRow>;
    })}</div>;
}
