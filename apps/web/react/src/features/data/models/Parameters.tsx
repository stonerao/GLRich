import { useEffect, useState } from 'react';
import { Button, CommitTextField, FieldRow, NumericField, Select, Switch, Textarea } from '@w3d/ui';
import type { ModelParameter } from '../../../api/models';
import { temporalInput, temporalParameter } from './temporal';

function TemporalValue({ label, value, type, change, disabled }: { label: string; value: unknown; type: string; change: (value: unknown) => void; disabled?: boolean }) {
    const kind = type.toUpperCase() === 'DATE' ? 'DATE' : 'DATETIME', displayed = temporalInput(value, kind);
    return <div><CommitTextField label={label} disabled={disabled} type={kind === 'DATE' ? 'date' : 'datetime-local'} step={kind === 'DATETIME' ? 0.001 : undefined} value={displayed}
        onValueCommit={input => change(temporalParameter(input, value, type))} />
        {value !== null && value !== undefined && value !== '' && !displayed && <p className="muted">原值：{String(value)}。选择日期后替换。</p>}
        {(kind === 'DATETIME' || typeof value === 'number' || type === 'date') && <p className="muted">显示时区：{Intl.DateTimeFormat().resolvedOptions().timeZone}</p>}
    </div>;
}

export function ParameterValue({ label, value, type = 'STRING', change, disabled }: { label: string; value: unknown; type?: string; change: (value: unknown) => void; disabled?: boolean }) {
    const [raw, setRaw] = useState<string | null>(null), [error, setError] = useState('');
    useEffect(() => { setRaw(null); setError(''); }, [value, type]);
    const rawKind = type.toUpperCase(), kind = ({ INT: 'INTEGER', FLOAT: 'NUMBER', DOUBLE: 'NUMBER', BOOL: 'BOOLEAN' } as Record<string, string>)[rawKind] || rawKind, structured = ['ARRAY', 'JSON'].includes(kind), empty = value === null || value === undefined;
    return <div className="model-parameter-value">
        {structured ? <><Textarea aria-label={label + ' JSON'} rows={2} disabled={disabled} value={raw ?? JSON.stringify(value ?? null, null, 2)} onChange={event => { setRaw(event.target.value); setError(''); }} />
            {raw !== null && <div className="model-inline-actions"><Button size="sm" disabled={disabled} onClick={() => { setRaw(null); setError(''); }}>取消值编辑</Button><Button size="sm" disabled={disabled} onClick={() => {
                try { const parsed: unknown = JSON.parse(raw); if (kind === 'ARRAY' && parsed !== null && !Array.isArray(parsed)) throw Error('数组参数需要 JSON 数组或 null'); change(parsed); setRaw(null); setError(''); }
                catch (reason) { setError(reason instanceof Error ? reason.message : 'JSON 值无效'); }
            }}>应用参数值</Button></div>}</> : ['DATE', 'DATETIME'].includes(kind) ? <TemporalValue label={label} value={value} type={type} change={change} disabled={disabled} /> : empty ? <span className="muted">{value === undefined ? '未设置' : 'null'} <Button size="sm" disabled={disabled} onClick={() => change(['NUMBER', 'INTEGER'].includes(kind) ? 0 : kind === 'BOOLEAN' ? false : '')}>设置值</Button></span> :
            ['NUMBER', 'INTEGER'].includes(kind) ? <NumericField aria-label={label} disabled={disabled} value={Number(value)} step={kind === 'INTEGER' ? 1 : undefined} onValueCommit={change} /> :
                kind === 'BOOLEAN' ? <Switch aria-label={label} disabled={disabled} checked={value === true || value === 'true' || value === 1 || value === '1'} onCheckedChange={change} /> :
                    <CommitTextField label={label} disabled={disabled} value={value} onValueCommit={change} />}
        {!empty && <Button size="sm" variant="ghost" disabled={disabled} onClick={() => change(null)}>设为空值</Button>}
        {raw !== null && <p className="muted">值尚未应用，预览和保存仍使用上次确认的值。</p>}{error && <p className="form-error" role="alert">{error}</p>}
    </div>;
}

export function ParameterDefinitions({ parameters, change, disabled, title = 'SQL 参数', hint = 'SQL 中使用 ${参数名} 或 :参数名。空值、数字 0 和布尔 false 会按原值传入。' }: { parameters: ModelParameter[]; change: (value: ModelParameter[]) => void; disabled?: boolean; title?: string; hint?: string }) {
    const edit = (index: number, patch: Partial<ModelParameter>) => change(parameters.map((item, i) => i === index ? { ...item, ...patch } : item));
    return <section className="model-editor-section"><div className="section-heading"><h2>{title}</h2><Button size="sm" disabled={disabled} onClick={() => {
        let index = parameters.length + 1; while (parameters.some(parameter => parameter.name === 'param' + index)) index++;
        change([...parameters, { name: 'param' + index, type: 'STRING', required: false, defaultValue: null }]);
    }}>添加参数</Button></div><p className="muted">{hint}</p>
        {!parameters.length && <p className="muted">此模型尚未声明参数。</p>}
        {parameters.map((parameter, index) => { const kind = (parameter.type || 'STRING').toUpperCase(), types = ['STRING', 'NUMBER', 'INTEGER', 'BOOLEAN', 'DATE', 'DATETIME', 'ARRAY', 'JSON'];
            if (!types.includes(kind)) types.push(kind);
            return <div className="model-parameter-definition" key={index}>
            <FieldRow label={'参数 ' + (index + 1)}><div className="model-inline-fields"><CommitTextField label={'参数名称 ' + (index + 1)} disabled={disabled} value={parameter.name} onValueCommit={name => edit(index, { name })} />
                <Select label={'参数类型 ' + (index + 1)} disabled={disabled} value={kind} options={types.map(value => ({ value, label: value }))} onValueChange={type => edit(index, { type, defaultValue: null })} />
                <Button size="sm" variant="ghost" disabled={disabled} aria-label={'移除参数 ' + parameter.name} onClick={() => change(parameters.filter((_, i) => i !== index))}>移除</Button></div></FieldRow>
            <FieldRow label="默认值"><ParameterValue label={parameter.name + '默认值'} disabled={disabled} type={parameter.type} value={parameter.defaultValue} change={defaultValue => edit(index, { defaultValue })} /></FieldRow>
            <FieldRow label="必填"><Switch aria-label={parameter.name + '必填'} disabled={disabled} checked={Boolean(parameter.required)} onCheckedChange={required => edit(index, { required })} /></FieldRow>
            <FieldRow label="参数说明"><CommitTextField label={parameter.name + '参数说明'} disabled={disabled} value={parameter.description} onValueCommit={description => edit(index, { description })} /></FieldRow>
        </div>; })}
    </section>;
}
