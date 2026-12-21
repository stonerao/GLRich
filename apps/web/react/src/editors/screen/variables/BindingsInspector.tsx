import { useState } from 'react';
import { record, type DataRecord, type ScreenComponent, type ScreenSession } from '@w3d/screen-core';
import { getDefaultValue, pageVariableLabel, type VariableType } from '@w3d/variables';
import { FieldRow, Select, ValueField } from '@w3d/ui';
import { usePageVariableContext } from '../data/provider';
import { useDetailsContent } from '../useDetailsContent';
import { TypedValue } from './Editor';
import './style.css';

type BindingProps = { session: ScreenSession; component?: ScreenComponent; disabled?: boolean };

export function VariableBindingsInspector(props: BindingProps) {
    const { mounted, onToggle } = useDetailsContent();
    return <details className="inspector-section screen-variable-bindings" onToggle={onToggle}><summary>变量绑定</summary>
        {mounted && <BindingFields {...props} />}
    </details>;
}

function BindingFields({ session, component, disabled }: BindingProps) {
    const context = usePageVariableContext(), [error, setError] = useState('');
    const variableOptions = (context.runtime?.list('page') || []).map(item => ({ value: item.ref.name, label: pageVariableLabel(item) }));
    const owner = component || session.getSnapshot().document.editCanvasConfig, bindings = record(owner.variableBindings), query = record(component?.option.biQuery), parameterBindings = record(query.parameterBindings);
    const kind = component?.key || component?.chartConfig?.key;
    const fields = component ? [
        ['value', '组件值'], ['dataset', '数据集'], ['selectValue', '选择值'],
        ...(kind === 'ProcessDiagram' ? [['currentNode', '工艺节点引用'], ['currentEdge', '工艺连接引用']] : []),
        ...(kind === 'FloorPlanView' ? [['activeFloor', '当前楼层引用']] : []),
        ...(kind === 'GeofencePanel' ? [['currentFence', '当前围栏引用']] : [])
    ] : [['displayLayer', '显示层'], ['background', '背景颜色'], ['opacity', '不透明度']];
    if (component && query.enabled === true) fields.push(...Object.keys(record(query.params)).map(name => ['query:' + name, '分析查询参数 ' + name, name]));
    const update = (key: string, value: DataRecord | undefined, parameter?: string) => {
        const apply = (owner: DataRecord) => {
            if (parameter !== undefined) {
                const option = record(owner.option), query = record(option.biQuery);
                let next = { ...record(query.parameterBindings) };
                if (value) next = { ...next, [parameter]: value }; else delete next[parameter];
                owner.option = { ...option, biQuery: { ...query, parameterBindings: next } };
            } else { const next = { ...record(owner.variableBindings) }; if (value) next[key] = value; else delete next[key]; owner.variableBindings = next; }
        };
        try { if (component) session.updateComponent(component.id, apply, { label: '修改组件变量绑定' }); else session.execute({ label: '修改画布变量绑定' }, document => apply(document.editCanvasConfig)); setError(''); }
        catch (reason) { setError(reason instanceof Error ? reason.message : '绑定修改失败'); }
    };
    return <div className="variable-bindings">{fields.map(([key, label, parameter]) => {
        const source = record(parameter === undefined ? bindings[key] : parameterBindings[parameter]), type = String(source.type || 'none'), choices = [{ value: 'none', label: '不绑定' }, { value: 'variable', label: '页面变量' }, { value: 'pageParam', label: '页面参数' }, { value: 'static', label: '固定值' }, { value: 'expression', label: '表达式' }];
        if (!choices.some(item => item.value === type)) choices.push({ value: type, label: type + '（保留已有来源）' });
        const staticType: VariableType = Array.isArray(source.value) ? 'array' : source.value && typeof source.value === 'object' ? 'object' : typeof source.value === 'number' ? 'number' : typeof source.value === 'boolean' ? 'boolean' : 'string';
        return <FieldRow key={key} label={label}><div className="variable-binding-source"><Select label={label + '绑定来源'} value={type} options={choices} disabled={disabled} onValueChange={value => update(key, value === 'none' ? undefined : { ...source, type: value }, parameter)} />
            {type === 'variable' && <Select label={label + '页面变量'} value={String(record(source.ref).name || source.sourceValue || '')} options={variableOptions} disabled={disabled} placeholder="选择变量" onValueChange={name => update(key, { ...source, sourceValue: name, ref: { ...record(source.ref), scope: 'page', ownerId: undefined, name } }, parameter)} />}
            {type === 'pageParam' && <ValueField definition={{ label: label + '参数名', kind: 'text' }} value={source.sourceValue || ''} disabled={disabled} onValueCommit={sourceValue => update(key, { ...source, sourceValue }, parameter)} />}
            {type === 'expression' && <ValueField definition={{ label: label + '表达式', kind: 'multiline', placeholder: 'variable.name * 2' }} value={source.expression ?? source.sourceValue ?? ''} disabled={disabled} onValueCommit={expression => update(key, { ...source, expression }, parameter)} />}
            {type === 'static' && <><Select label={label + '固定值类型'} value={staticType} disabled={disabled} options={['string', 'number', 'boolean', 'array', 'object'].map(value => ({ value, label: value }))} onValueChange={type => update(key, { ...source, value: getDefaultValue(type as VariableType) }, parameter)} /><TypedValue label={label + '固定值'} type={staticType} disabled={disabled} value={source.value ?? ''} change={value => { if (!disabled) update(key, { ...source, value }, parameter); }} /></>}
        </div></FieldRow>;
    })}{error && <p role="alert" className="form-error">{error}</p>}</div>;
}
