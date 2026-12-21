import { useState } from 'react';
import { Button, Input, NumericField, Textarea, VectorField } from '@w3d/ui';
import type { VariableType } from '@w3d/variables';
import { asRecord } from '../../core/document.js';

function scalar(value: unknown): string { return value === null || value === undefined ? '' : typeof value === 'object' ? JSON.stringify(value) : String(value); }
function loose(value: string): unknown {
    const text = value.trim();
    if (!text) return '';
    if (['true', 'false', 'null'].includes(text)) return JSON.parse(text);
    if (Number.isFinite(Number(text)) && String(Number(text)) === text) return Number(text);
    if (text.startsWith('{') || text.startsWith('[')) { try { return JSON.parse(text); } catch { return value; } }
    return value;
}
export function VariableValueEditor({ type, value, label, onChange }: { type: VariableType; value: unknown; label: string; onChange: (next: unknown) => void }) {
    const [json, setJson] = useState<string | null>(null), [error, setError] = useState('');
    if (type === 'number') return <NumericField aria-label={label} value={typeof value === 'number' ? value : 0} step="any" onValueCommit={next => onChange(next ?? 0)} />;
    if (type === 'boolean') return <div className="w3dr-variable-boolean" role="group" aria-label={label}>{[true, false].map(next => <Button key={String(next)} variant={value === next ? 'primary' : 'secondary'} aria-pressed={value === next} onClick={() => onChange(next)}>{String(next)}</Button>)}</div>;
    if (type === 'string') return <Textarea aria-label={label} rows={2} value={String(value ?? '')} onChange={event => onChange(event.target.value)} />;
    if (type === 'vector2' || type === 'vector3') return <VectorField label={label} axes={type === 'vector2' ? ['X', 'Y'] : ['X', 'Y', 'Z']} value={Array.isArray(value) ? value as number[] : []} onValueCommit={onChange} step={0.1} />;
    const array = Array.isArray(value) ? value : [], object = asRecord(value);
    const remove = (key: string) => { const next = { ...object }; delete next[key]; onChange(next); };
    return <div className="w3dr-variable-structured" role="group" aria-label={label}>
        {type === 'array' ? array.map((entry, index) => <div className="w3dr-variable-entry" key={index}><Input aria-label={`${label} 第 ${index + 1} 项`} key={scalar(entry)} defaultValue={scalar(entry)} onBlur={event => { if (event.target.value === scalar(entry)) return; const next = [...array]; next[index] = loose(event.target.value); onChange(next); }} /><Button size="sm" aria-label={`删除${label}第 ${index + 1} 项`} onClick={() => onChange(array.filter((_, at) => at !== index))}>删除</Button></div>) : Object.entries(object).map(([key, entry]) => <div className="w3dr-variable-entry" key={key}>
            <Input aria-label={`${label} ${key} 字段名`} defaultValue={key} onBlur={event => { const name = event.target.value.trim(); if (!name || name === key) return; if (Object.hasOwn(object, name)) { setError('字段名已存在'); return; } const next = { ...object, [name]: entry }; delete next[key]; setError(''); onChange(next); }} />
            <Input aria-label={`${label} ${key} 字段值`} key={scalar(entry)} defaultValue={scalar(entry)} onBlur={event => { if (event.target.value !== scalar(entry)) onChange({ ...object, [key]: loose(event.target.value) }); }} /><Button size="sm" aria-label={`删除${label}字段 ${key}`} onClick={() => remove(key)}>删除</Button></div>)}
        <Button size="sm" onClick={() => { if (type === 'array') onChange([...array, '']); else { let index = Object.keys(object).length + 1; while (Object.hasOwn(object, 'field' + index)) index++; onChange({ ...object, ['field' + index]: '' }); } }}>{type === 'array' ? '新增项' : '新增字段'}</Button>
        <details><summary>高级配置：批量编辑 JSON {type === 'array' ? '数组' : '对象'}</summary><Textarea aria-label={label + ' JSON'} aria-invalid={Boolean(error)} rows={4} value={json ?? JSON.stringify(value ?? (type === 'array' ? [] : {}), null, 2)} onChange={event => { setJson(event.target.value); setError(''); }} onBlur={() => {
            if (json === null) return;
            try { const next: unknown = JSON.parse(json); if (type === 'array' ? !Array.isArray(next) : next === null || typeof next !== 'object' || Array.isArray(next)) throw new Error('类型不符'); onChange(next); setJson(null); setError(''); }
            catch { setError(type === 'array' ? '请输入有效 JSON 数组' : '请输入有效 JSON 对象'); }
        }} /></details>{error && <p role="alert" className="w3dr-error">{error}</p>}
    </div>;
}
