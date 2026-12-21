import { useState } from 'react';
import type { DataRecord } from '@w3d/screen-core';
import { Button, CommitTextField, FieldRow, Select } from '@w3d/ui';
import { apiRequestParameterKey, type ApiRequestParameter } from '../../../../features/data/models/api-import/request-parameters';
import { RequestVariables, type RequestVariable } from '../RequestVariables';
import { browserManagedParameter, parameterSection } from './declared';

const types: Record<string, string> = {
    STRING: '文本', INTEGER: '整数', NUMBER: '数字', BOOLEAN: '布尔', DATE: '日期', DATETIME: '日期时间',
    ARRAY: '数组', JSON: '对象', FILE: '文件',
};
const booleanOptions = [{ value: 'true', label: 'true' }, { value: 'false', label: 'false' }];

interface DeclaredParameterProps {
    parameters: ApiRequestParameter[];
    values: DataRecord;
    change: (key: string, value: unknown) => void;
    variables?: RequestVariable[];
    importing?: boolean;
    disabled?: boolean;
}

function DeclaredParameterField({ parameter, value, change, variables, importing, disabled }: {
    parameter: ApiRequestParameter; value: unknown; change: (value: unknown) => void;
} & Pick<DeclaredParameterProps, 'variables' | 'importing' | 'disabled'>) {
    const [invalid, setInvalid] = useState<{ text: string; message: string } | null>(null);
    const { location, name, type, required, description, defaultValue, sensitive } = parameter;
    const label = parameterSection[location] + ' ' + name;
    const json = location === 'json' || location === 'body';
    const complex = type === 'JSON' || type === 'ARRAY';
    const structured = json && complex;
    const number = type === 'NUMBER' || type === 'INTEGER';
    const browserManaged = browserManagedParameter(parameter);
    const blocked = disabled || browserManaged || type === 'FILE' || Boolean(importing && sensitive);
    const format = browserManaged ? '由浏览器会话提供' : type === 'FILE' ? '需要通过支持文件上传的接口接入配置'
        : importing && sensitive ? '应用后可在接口配置中填写认证'
            : complex && !json ? '按接口约定序列化后填写' : '';
    const hint = [types[type], description, defaultValue !== undefined ? '接口默认值 ' + JSON.stringify(defaultValue) : '', format].filter(Boolean).join(' · ');
    const displayed = structured && value !== undefined ? JSON.stringify(value, null, 2) : json && value === null ? 'null' : value;
    const showBoolean = type === 'BOOLEAN' && !invalid && (value === undefined || value === true || value === false || value === 'true' || value === 'false');
    const commit = (text: string) => {
        try {
            let next: unknown = text === '' ? undefined : text;
            const variable = !importing && /^\{\{[^{}]+\}\}$/.test(text);
            if (next !== undefined && !variable) {
                if (number) {
                    next = text.trim() ? Number(text) : undefined;
                    if (next !== undefined && (typeof next !== 'number' || !Number.isFinite(next) || type === 'INTEGER' && !Number.isInteger(next)))
                        throw Error(type === 'INTEGER' ? '请输入整数' : '请输入有效数字');
                } else if (structured) {
                    next = JSON.parse(text);
                    if (next !== null && (type === 'ARRAY' ? !Array.isArray(next) : typeof next !== 'object' || Array.isArray(next)))
                        throw Error(type === 'ARRAY' ? '请输入 JSON 数组' : '请输入 JSON 对象');
                } else if (type === 'BOOLEAN') {
                    if (text !== 'true' && text !== 'false') throw Error('请输入 true 或 false');
                    next = text === 'true';
                }
            }
            change(next);
            setInvalid(null);
        } catch (reason) {
            setInvalid({ text, message: reason instanceof SyntaxError ? '请输入有效的 JSON' : (reason as Error).message });
        }
    };
    return <div className="screen-request-parameter-row-field" tabIndex={-1} data-request-parameter-error={invalid?.message}>
        <FieldRow label={name} required={required} hint={hint} error={invalid?.message}>
            <div className="screen-request-variable-field screen-request-declared-value">
                {showBoolean ? <Select label={label} disabled={blocked} value={String(value ?? '')} options={booleanOptions}
                    onValueChange={selected => change(selected === 'true')} /> :
                    <CommitTextField label={label} disabled={blocked} value={invalid?.text ?? displayed} type={sensitive ? 'password' : 'text'}
                        multiline={structured} rows={2} onValueCommit={commit} />}
                {variables && !structured && <RequestVariables label={label} variables={variables} disabled={blocked}
                    insert={key => { setInvalid(null); change('{{' + key + '}}'); }} />}
                {!blocked && (value !== undefined || invalid) && <Button size="sm" variant="ghost" aria-label={'清空' + label}
                    onClick={() => { setInvalid(null); change(undefined); }}>清空</Button>}
            </div>
        </FieldRow>
    </div>;
}

export function DeclaredParameterFields({ parameters, values, change, ...options }: DeclaredParameterProps) {
    return parameters.map(parameter => {
        const key = apiRequestParameterKey(parameter);
        return <DeclaredParameterField key={key} parameter={parameter} value={values[key]} change={value => change(key, value)} {...options} />;
    });
}
