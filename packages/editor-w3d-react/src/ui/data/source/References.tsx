import { useState } from 'react';
import { Button, Input, Select } from '@w3d/ui';
import { availableVariables, type AvailableVariable, type W3DProject } from '../../../core/index.js';
import type { W3DRuntime } from '../../../runtime/scene.js';

export function referenceKeys(kind: string, project?: W3DProject, runtime?: W3DRuntime | null, variables?: AvailableVariable[]) {
    try {
        const names = kind === 'local' ? [...(variables ?? (project ? availableVariables(project) : [])).map(item => item.name), ...(runtime?.variables.list('project').map(item => item.ref.name) || [])] : kind === 'localStorage' ? Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index) || '') : kind === 'cookie' ? document.cookie.split(';').map(item => item.trim().split('=')[0]).filter(Boolean) : [];
        return { names: [...new Set(names.filter(Boolean))], error: '' };
    } catch { return { names: [], error: '当前环境无法读取可选键名，可以手工填写。' }; }
}
export function referenceOptions(names: string[], current: string) { return [...(current && !names.includes(current) ? [{ value: 'key:' + current, label: current + '（当前值）' }] : []), ...names.map(name => ({ value: 'key:' + name, label: name }))]; }
export function ReferenceName({ kind, value, label, project, variables, runtime, disabled, onChange }: { kind: string; value: string; label: string; project?: W3DProject; variables?: AvailableVariable[]; runtime?: W3DRuntime | null; disabled?: boolean; onChange(value: string): void }) {
    const [, refresh] = useState(0), catalog = referenceKeys(kind, project, runtime, variables);
    return <div className="w3dr-reference-name"><div className="w3dr-reference-options"><Select label={label + '可选键'} disabled={disabled} value={value ? 'key:' + value : 'none'} options={[{ value: 'none', label: '选择变量或存储键名' }, ...referenceOptions(catalog.names, value)]} onValueChange={value => onChange(value === 'none' ? '' : value.slice(4))} /><Button size="sm" disabled={disabled} aria-label={label + '刷新键名'} onClick={() => refresh(value => value + 1)}>刷新</Button></div><Input aria-label={label} disabled={disabled} value={value} placeholder="也可手工填写键名" onChange={event => onChange(event.target.value)} />{catalog.error && <p className="w3dr-property-message">{catalog.error}</p>}</div>;
}
