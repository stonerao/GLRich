import { useState } from 'react';
import { record, type DataRecord } from '@w3d/screen-core';
import { Button, CommitTextField } from '@w3d/ui';
import { TypedValue } from '../TypedValue';
import { RequestVariables, type RequestVariable } from '../RequestVariables';

export function MapFields({ label, value, change, variables }: { label: string; value: unknown; change: (value: DataRecord) => void; variables?: RequestVariable[] }) {
    const map = record(value), [error, setError] = useState('');
    const entries = Object.entries(map);
    const update = (key: string, next: unknown) => change({ ...map, [key]: next });
    return <div className="screen-request-map" aria-label={label}>
        {entries.map(([key, item], index) => <div className={'screen-request-map-row' + (variables ? ' screen-request-map-row--variables' : '')} key={index}>
            <CommitTextField label={label + '名称 ' + (index + 1)} value={key} onValueCommit={next => {
                if (!next.trim() || next !== key && Object.hasOwn(map, next)) { setError('名称不能为空或重复'); return; }
                const copy = { ...map }; delete copy[key]; copy[next] = item; setError(''); change(copy);
            }} />
            {variables ? <div className="screen-request-map-variable-value"><TypedValue label={label + '值 ' + (index + 1)} value={item} change={next => update(key, next)} />
                <RequestVariables label={label + '值 ' + (index + 1)} variables={variables} disabled={typeof item !== 'string'} insert={name => update(key, String(item) + '{{' + name + '}}')} />
            </div> : <TypedValue label={label + '值 ' + (index + 1)} value={item} change={next => update(key, next)} />}
            <Button size="sm" variant="ghost" aria-label={'删除' + label + ' ' + key} onClick={() => { const next = { ...map }; delete next[key]; change(next); }}>删除</Button>
        </div>)}
        {error && <p className="form-error" role="alert">{error}</p>}
        <Button size="sm" variant="secondary" onClick={() => { let index = entries.length + 1; while (Object.hasOwn(map, 'param' + index)) index++; update('param' + index, ''); }}>添加{label}</Button>
    </div>;
}

