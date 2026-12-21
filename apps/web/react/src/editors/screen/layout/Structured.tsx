import { useState } from 'react';
import { Button, FieldRow, Input, Select, ValueField } from '@w3d/ui';
import type { DataRecord } from '@w3d/screen-core';

const blocked = new Set(['__proto__', 'constructor', 'prototype']);
const labels: Record<string, string> = { key: '字段标识', id: '标识', title: '标题', label: '名称', value: '数值', name: '名称', field: '字段', source: '数据行', dimensions: '维度', dataset: '数据', columns: '表格列', statusRules: '状态规则', width: '宽度', align: '对齐', unit: '单位', valueColor: '数值颜色', unitColor: '单位颜色', color: '颜色', matchValue: '匹配值', tabs: '标签', filterFields: '筛选字段', metricContract: '指标口径', qualityFields: '质量字段', entity: '实体', time: '时间', status: '状态', area: '区域', measure: '测量字段', denominatorField: '分母字段', referenceField: '比较字段', sourceUnitField: '来源单位字段', scale: '倍率' };
export const layoutFieldLabel = (key: string) => labels[key] || key;
function emptyLike(value: unknown): unknown {
    if (Array.isArray(value)) return [];
    if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, emptyLike(item)]));
    return typeof value === 'number' ? 0 : typeof value === 'boolean' ? false : value === null ? null : '';
}

export function StructuredFields({ value, label, change, disabled, options, template, newItem, hiddenKeys, sensitive, path = [] }: {
    value: unknown; label: string; change: (value: unknown) => void; disabled?: boolean;
    options?: { value: string; label: string }[]; template?: unknown; newItem?: () => unknown; hiddenKeys?: ReadonlySet<string>;
    sensitive?: (path: readonly (string | number)[]) => boolean; path?: readonly (string | number)[];
}) {
    const [page, setPage] = useState(0), [name, setName] = useState(''), [error, setError] = useState('');
    if (Array.isArray(value)) {
        const start = Math.min(page * 10, Math.max(0, Math.floor((value.length - 1) / 10) * 10));
        const update = (index: number, next: unknown) => change(value.map((item, i) => i === index ? next : item));
        return <div className="layout-structured" aria-label={label}><div className="layout-array-tools"><span>{value.length} 项</span>
            <Button size="sm" variant="ghost" disabled={disabled || start === 0} onClick={() => setPage(Math.max(0, Math.floor(start / 10) - 1))}>上一组</Button>
            <Button size="sm" variant="ghost" disabled={disabled || start + 10 >= value.length} onClick={() => setPage(Math.floor(start / 10) + 1)}>下一组</Button>
            <Button size="sm" variant="secondary" disabled={disabled} onClick={() => { change([...value, newItem ? newItem() : emptyLike(Array.isArray(template) ? template[0] : value[0] ?? '')]); setPage(Math.floor(value.length / 10)); }}>添加项</Button></div>
            {value.slice(start, start + 10).map((item, i) => { const index = start + i; return <details key={index}><summary>{label} {index + 1}</summary>
                <StructuredFields value={item} label={label + ' ' + (index + 1)} change={next => update(index, next)} disabled={disabled} template={Array.isArray(template) ? template[index] ?? template[0] : undefined} sensitive={sensitive} path={[...path, index]} />
                <div className="layout-array-tools"><Button size="sm" variant="ghost" disabled={disabled || index === 0} onClick={() => { const next = [...value]; [next[index - 1], next[index]] = [next[index], next[index - 1]]; change(next); }}>上移</Button>
                    <Button size="sm" variant="ghost" disabled={disabled || index === value.length - 1} onClick={() => { const next = [...value]; [next[index + 1], next[index]] = [next[index], next[index + 1]]; change(next); }}>下移</Button>
                    <Button size="sm" variant="ghost" disabled={disabled} onClick={() => change(value.filter((_, i) => i !== index))}>删除项</Button></div>
            </details>; })}
        </div>;
    }
    if (value && typeof value === 'object') {
        const record = value as DataRecord;
        return <div className="layout-structured">{Object.entries(record).filter(([key]) => !hiddenKeys?.has(key)).map(([key, item]) => <details key={key}><summary>{layoutFieldLabel(key)}</summary>
            {blocked.has(key) ? <p className="muted">保留原字段。</p> : <StructuredFields label={label + ' · ' + layoutFieldLabel(key)} value={item} template={template && typeof template === 'object' ? (template as DataRecord)[key] : undefined} disabled={disabled} change={next => change({ ...record, [key]: next })} sensitive={sensitive} path={[...path, key]} />}
            <Button size="sm" variant="ghost" disabled={disabled} onClick={() => change(Object.fromEntries(Object.entries(record).filter(([field]) => field !== key)))}>删除字段</Button>
        </details>)}<div className="layout-array-tools"><Input aria-label={label + ' 新字段名称'} value={name} disabled={disabled} onChange={event => setName(event.target.value)} placeholder="新字段名称" />
            <Button size="sm" variant="secondary" disabled={disabled || !name.trim()} onClick={() => {
                const key = name.trim(); if (blocked.has(key) || Object.hasOwn(record, key)) { setError('字段名重复或不可使用'); return; }
                change({ ...record, [key]: '' }); setName(''); setError('');
            }}>添加字段</Button></div>{error && <p className="form-error" role="alert">{error}</p>}</div>;
    }
    const kind = typeof value === 'number' ? 'number' : typeof value === 'boolean' ? 'boolean' : 'text';
    return <><FieldRow label={label}>{options ? <Select label={label} value={String(value ?? '')} options={options} disabled={disabled} onValueChange={change} /> :
        value === null || value === undefined ? <span className="muted">null</span> : <ValueField definition={{ label, kind: kind === 'text' && sensitive?.(path) ? 'password' : kind }} value={value} disabled={disabled} onValueCommit={change} />}</FieldRow>
        <Select label={label + ' 值类型'} value={value === null || value === undefined ? 'null' : kind} disabled={disabled} options={[{ value: 'text', label: '文本' }, { value: 'number', label: '数字' }, { value: 'boolean', label: '布尔' }, { value: 'null', label: '空值' }, { value: 'object', label: '对象' }, { value: 'array', label: '列表' }]}
            onValueChange={kind => change(kind === 'number' ? 0 : kind === 'boolean' ? false : kind === 'null' ? null : kind === 'object' ? {} : kind === 'array' ? [] : '')} /></>;
}
