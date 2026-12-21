import { useMemo, useRef, useState } from 'react';
import { Button, CommitTextField, Select, ValueField } from '@w3d/ui';
import { datasetRows, record } from '@w3d/screen-core';
import { modelColumnAliases, resolveSourceColumn } from '../data/model/columns';
import type { RecordChange } from './record-data';

function RecordCell({ label, value, target, identity, disabled, change }: { label: string; value: unknown; target: string; identity: boolean; disabled?: boolean; change: (value: unknown) => void }) {
    const [error, setError] = useState(''), focusedTarget = useRef<string | null>(null), kind = value === null || value === undefined ? 'null' : typeof value === 'number' ? 'number' : typeof value === 'string' ? 'text' : 'other';
    const commit = (next: unknown) => {
        const stale = focusedTarget.current !== null && focusedTarget.current !== target; focusedTarget.current = null;
        if (stale) { setError('数据记录或字段映射已变化，原记录未修改，请重新输入'); return; }
        setError(''); change(next);
    };
    const content = typeof value === 'boolean' ? <ValueField definition={{ label, kind: 'boolean' }} value={value} disabled={disabled} onValueCommit={commit} /> :
        typeof value === 'number' ? <ValueField definition={{ label, kind: 'number', nullable: true }} value={value} disabled={disabled} onValueCommit={commit} /> :
            <CommitTextField label={label} value={value !== null && typeof value === 'object' ? JSON.stringify(value) : value ?? ''} disabled={disabled} onValueCommit={text => {
                if (!text.trim()) { commit(null); return; }
                if (value !== null && typeof value === 'object') {
                    try { commit(JSON.parse(text)); } catch { setError('请输入有效的 JSON，原记录未修改'); }
                } else commit(text);
            }} />;
    return <div className={identity ? 'monitor-record-editor__identity' : undefined} onFocusCapture={() => { focusedTarget.current = target; }}>
        {identity && <Select label={label + '类型'} value={kind} disabled={disabled} options={[{ value: 'text', label: '文本' }, { value: 'number', label: '数值' }, { value: 'null', label: '空值' }, ...(kind === 'other' ? [{ value: 'other', label: '原类型', disabled: true }] : [])]} onValueChange={next => {
            if (next === 'null') { commit(null); return; }
            if (next === 'text') { commit(value !== null && typeof value === 'object' ? JSON.stringify(value) : String(value ?? '')); return; }
            const number = Number(value ?? 0);
            if (!Number.isFinite(number)) { setError('标识不能转换为有限数值，原记录未修改'); return; }
            commit(number);
        }} />}
        {identity && kind === 'null' ? <span className="muted">null</span> : content}
        {error && <p className="form-error" role="alert">{error}</p>}
    </div>;
}

export function RecordEditor({ dataset, modelSource, request, response, fields, identityFields = [], disabled, change }: { dataset: unknown; modelSource: boolean; request?: unknown; response?: unknown; fields: string[]; identityFields?: string[]; disabled?: boolean; change: (change: RecordChange) => void }) {
    const [page, setPage] = useState(0), shape = useMemo(() => datasetRows(dataset, modelSource), [dataset, modelSource]), rows = shape.rows, pages = Math.max(1, Math.ceil(rows.length / 8)), current = Math.min(page, pages - 1), offset = current * 8;
    const columns = useMemo(() => { const names = new Set(shape.dimensions); for (const row of rows) for (const name of Object.keys(row)) names.add(name); return [...names]; }, [shape, rows]);
    const aliases = useMemo(() => modelSource ? modelColumnAliases(request, response) : [], [modelSource, request, response]), source = Array.isArray(dataset) ? dataset : record(dataset).source, arrayRows = Array.isArray(source) && source.some(Array.isArray);
    const mapped = fields.map(field => {
        const resolved = modelSource ? resolveSourceColumn(field, columns, aliases, true) : { column: field, ambiguous: false }, key = resolved.column || field;
        const error = resolved.ambiguous ? '字段别名与原字段存在歧义，请调整模型映射' : arrayRows && !shape.dimensions.includes(key) ? '字段不在来源维度中，请调整字段映射' : '';
        return { field, key, error, ambiguous: resolved.ambiguous };
    });
    return <div className="monitor-record-editor"><div className="monitor-record-editor__scroll" tabIndex={0} aria-label="监控数据记录"><table><thead><tr>{mapped.map(({ field, error }) => <th key={field}>{field}{error && <p className="form-error" role="alert">{error}</p>}</th>)}<th>操作</th></tr></thead><tbody>
        {rows.slice(offset, offset + 8).map((row, index) => {
            const rowTarget = JSON.stringify(row);
            return <tr key={offset + index}>{mapped.map(({ field, key, error }) => <td key={field}><RecordCell label={`第 ${offset + index + 1} 行 ${field}`} value={row[key]} target={JSON.stringify([key, rowTarget])} identity={identityFields.includes(field)} disabled={disabled || Boolean(error)} change={value => change({ type: 'replace', index: offset + index, row: { ...row, [key]: value } })} /></td>)}<td><Button size="sm" disabled={disabled} onClick={() => change({ type: 'remove', index: offset + index })}>删除记录 {offset + index + 1}</Button></td></tr>;
        })}
    </tbody></table></div><div className="dialog-actions"><Button size="sm" disabled={disabled || mapped.some(item => item.ambiguous) || !mapped.some(item => !item.error)} onClick={() => { change({ type: 'append', row: Object.fromEntries(mapped.filter(item => !item.error).map(item => [item.key, null])) }); setPage(Math.floor(rows.length / 8)); }}>添加记录</Button><Button size="sm" disabled={disabled || !current} onClick={() => setPage(current - 1)}>上一页</Button><span>{current + 1} / {pages}</span><Button size="sm" disabled={disabled || current + 1 >= pages} onClick={() => setPage(current + 1)}>下一页</Button></div><p className="muted">标识可选择文本、数值或空值；布尔和结构化字段保留原类型，空白保存为 null。</p></div>;
}
