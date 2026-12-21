import { record, type DataRecord } from '@w3d/screen-core';
import { Button, Menu, MenuContent, MenuItem, MenuTrigger } from '@w3d/ui';

export interface RequestVariable { value: string; label: string }

export function requestVariableOptions(canvas: DataRecord): RequestVariable[] {
    const params = (Array.isArray(canvas.pageParams) ? canvas.pageParams : []).map(record);
    const variables = (Array.isArray(canvas.variables) ? canvas.variables : []).map(record);
    return [
        ...params.filter(item => item.key).map(item => ({ value: String(item.key), label: `页面参数: ${item.label || item.key} (${item.key})` })),
        ...variables.filter(item => record(item.ref).name).map(item => ({ value: String(record(item.ref).name), label: `页面变量: ${record(item.ref).name} (${item.type})` }))
    ];
}

export function RequestVariables({ label, variables, insert, disabled }: { label: string; variables: RequestVariable[]; insert: (name: string) => void; disabled?: boolean }) {
    return <Menu><MenuTrigger asChild><Button size="sm" variant="secondary" aria-label={label + '插入变量'} disabled={disabled || !variables.length} title={variables.length ? '选择页面参数或变量' : '当前页面尚未定义参数或变量'}>插入变量</Button></MenuTrigger>
        <MenuContent aria-label={label + '变量候选'}>{variables.map((item, index) => <MenuItem key={index} onSelect={() => insert(item.value)}>{item.label}</MenuItem>)}</MenuContent>
    </Menu>;
}
