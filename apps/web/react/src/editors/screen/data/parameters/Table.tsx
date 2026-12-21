import { useEffect, useRef, useState } from 'react';
import { record, type DataRecord } from '@w3d/screen-core';
import { Button, Input } from '@w3d/ui';
import type { ApiRequestParameter } from '../../../../features/data/models/api-import/request-parameters';
import { TypedValue } from '../TypedValue';
import { RequestVariables, type RequestVariable } from '../RequestVariables';
import { DeclaredParameterFields } from './DeclaredFields';
import { parameterError, parameterMap, type RequestParameter } from './model';

interface ParameterRow extends RequestParameter { id: number }

export interface DeclaredTableFields {
    parameters: ApiRequestParameter[];
    values: DataRecord;
    change: (key: string, value: unknown) => void;
}

export function RequestParameterTable({ label, value, change, variables = [], declared }: {
    label: string; value: unknown; change: (value: DataRecord) => void; variables?: RequestVariable[]; declared?: DeclaredTableFields;
}) {
    const nextId = useRef(0);
    const nameKey = (name: string) => declared?.parameters[0]?.location === 'header' ? name.toLowerCase() : name;
    const declaredNames = new Set(declared?.parameters.map(parameter => nameKey(parameter.name)));
    const signature = JSON.stringify([...declaredNames]), accepted = useRef({ value, signature });
    const readRows = (): ParameterRow[] => {
        const entries = Object.entries(record(value)).filter(([key]) => !declaredNames.has(nameKey(key)));
        return (entries.length || declared ? entries : [['', '']]).map(([key, value]) => ({ id: nextId.current++, key, value }));
    };
    const [rows, setRows] = useState(readRows), [validated, setValidated] = useState(false);
    useEffect(() => {
        if (value !== accepted.current.value || signature !== accepted.current.signature) {
            accepted.current = { value, signature }; setRows(readRows()); setValidated(false);
        }
    }, [value, signature]);
    const rowError = (row: RequestParameter) => declaredNames.has(nameKey(row.key)) ? '请在已声明的参数行填写' : parameterError(row);
    const commit = (next: ParameterRow[]) => {
        setRows(next); setValidated(true);
        if (next.some(row => declaredNames.has(nameKey(row.key)))) return;
        const map = parameterMap(next);
        if (map !== null) {
            const updated = declared ? { ...Object.fromEntries(Object.entries(record(value)).filter(([key]) => declaredNames.has(nameKey(key)))), ...map } : map;
            accepted.current = { value: updated, signature }; change(updated);
        }
    };
    const update = (index: number, patch: Partial<RequestParameter>) => commit(rows.map((row, i) => i === index ? { ...row, ...patch } : row));
    const add = (index: number) => {
        const next = [...rows]; next.splice(index + 1, 0, { id: nextId.current++, key: '', value: '' }); setRows(next);
    };
    return <div className="screen-request-parameters" aria-label={label}>
        {declared && <DeclaredParameterFields {...declared} variables={variables} />}
        {rows.length > 0 && <div className="screen-request-parameter-heading" aria-hidden="true"><span>名称</span><span>值</span><span>操作与格式</span></div>}
        {rows.map((row, index) => {
            const error = validated ? rowError(row) : '';
            return <div key={row.id} className="screen-request-parameter-row" tabIndex={-1} data-request-parameter-error={error || undefined}>
                <Input aria-label={label + '名称 ' + (index + 1)} aria-invalid={Boolean(error && row.key === '')} value={row.key} onChange={event => update(index, { key: event.target.value })} onBlur={() => commit(rows)} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur(); } }} />
                <div className="screen-request-map-variable-value"><TypedValue label={label + '值 ' + (index + 1)} value={row.value} change={value => update(index, { value })} />
                    <RequestVariables label={label + '值 ' + (index + 1)} variables={variables} disabled={typeof row.value !== 'string'} insert={name => update(index, { value: String(row.value) + '{{' + name + '}}' })} />
                </div>
                <div className="screen-request-parameter-actions"><Button size="sm" variant="ghost" aria-label={'在' + label + '第' + (index + 1) + '行后新增'} onClick={() => add(index)}>新增</Button>
                    <Button size="sm" variant="ghost" aria-label={'删除' + label + ' ' + (row.key || '第' + (index + 1) + '行')} disabled={rows.length === 1 && !declared} onClick={() => commit(rows.filter((_, i) => i !== index))}>删除</Button>
                    <span role={error ? 'alert' : 'status'} className={error ? 'form-error' : 'muted'}>{error ? '格式错误 · ' + error : '格式通过'}</span>
                </div>
            </div>;
        })}
        <Button size="sm" variant="secondary" onClick={() => add(rows.length - 1)}>添加{label}</Button>
        {rows.length > 0 && <p className="muted">空白行不写入请求。同名参数按最后一行保存。</p>}
    </div>;
}

export function focusInvalidParameter(container: HTMLElement | null) {
    const invalid = container?.querySelector<HTMLElement>('[data-request-parameter-error]');
    for (let parent = invalid?.parentElement; parent && parent !== container; parent = parent.parentElement)
        if (parent.tagName === 'DETAILS') (parent as HTMLDetailsElement).open = true;
    invalid?.focus();
    return Boolean(invalid);
}

export function changesRequestFieldLayout(request: DataRecord, patch: DataRecord) {
    return ['requestDataType', 'requestContentType', 'requestParamsBodyType'].some(key => Object.hasOwn(patch, key) && patch[key] !== request[key]);
}
