import { useState } from 'react';
import { record, type DataRecord, type ScreenComponent } from '@w3d/screen-core';
import { Button, Input, Select, Tabs, TabsContent, TabsList, TabsTrigger } from '@w3d/ui';
import { Plus } from 'lucide-react';
import type { AccessParameter } from '../../../../api/data-access';
import { ParameterControl } from '../../../../features/data/access/parameters/Control';
import { useAccessParameterContext } from '../provider';
import { accessType, addAccessParameter, parameterSections, sectionParameters, updateAccessParameters, type AccessParameterSection } from './model';
import './parameters.css';

type ComponentOption = { value: string; label: string };
type ParameterContext = ReturnType<typeof useAccessParameterContext>;

function AccessParameterRow({ parameter, context, componentOptions, change, edit, remove }: {
    parameter: AccessParameter; context: ParameterContext; componentOptions: ComponentOption[];
    change: (value: unknown) => void; edit: (patch: Partial<AccessParameter>) => void; remove: () => void;
}) {
    const automatic = Boolean(parameter.valueSource && parameter.valueSource !== 'manual');
    const sourceId = String(parameter.sourceComponentId || parameter.sourceKey || ''), sourceField = String(parameter.sourceComponentField || 'value');
    const sources = [...componentOptions];
    const fields = [{ value: 'value', label: '值 value' }, { value: 'label', label: '文本 label' }, { value: 'raw', label: '原始数据 raw' }];
    if (sourceId && !sources.some(item => item.value === sourceId)) sources.push({ value: sourceId, label: '当前引用（不可用） · ' + sourceId });
    if (!fields.some(item => item.value === sourceField)) fields.push({ value: sourceField, label: '当前字段 · ' + sourceField });
    const description = automatic ? ['当前运行值 · ' + parameter.valueSource, parameter.description].filter(Boolean).join('，') : parameter.description;
    const dependencies = Array.isArray(parameter.dependsOn) ? Object.fromEntries(parameter.dependsOn.map(name => [name, context.parameters[name]])) : undefined;
    return <div className="component-access-parameter-row">
        <span className="component-access-parameter-name" title={description || parameter.name}>{parameter.name}{parameter.required && ' *'}</span>
        <div className="component-access-parameter-value">
            <ParameterControl parameter={parameter} value={context.parameters[parameter.name]} parameters={context.parameters}
                optionDependencies={dependencies} optionsOwner={context.owner} loadOptions={context.loadOptions} liveOptions={!context.error}
                reconcileOptions disabled={automatic || Boolean(context.error)} change={change} />
            {parameter.valueSource === 'component' && <div className="screen-template-actions">
                <Select label={parameter.name + '来源组件'} value={sourceId} placeholder="选择来源组件" options={sources} onValueChange={sourceComponentId => edit({ sourceComponentId })} />
                <Select label={parameter.name + '来源字段'} value={sourceField} options={fields} onValueChange={sourceComponentField => edit({ sourceComponentField })} />
                {sourceId && <Button size="sm" variant="ghost" aria-label={'清除 ' + parameter.name + ' 来源组件'}
                    onClick={() => edit({ sourceComponentId: undefined, sourceKey: undefined })}>清除来源</Button>}
            </div>}
        </div>
        {parameter.local === true && <Button size="sm" variant="ghost" aria-label={'移除参数 ' + parameter.name} onClick={remove}>移除</Button>}
    </div>;
}

export function AccessParameters({ config, component, componentOptions, change, editParameters }: {
    config: DataRecord; component?: ScreenComponent; componentOptions: ComponentOption[]; change: (value: DataRecord) => void; editParameters: () => void;
}) {
    const [section, setSection] = useState('params'), context = useAccessParameterContext(config, component);
    const [adding, setAdding] = useState(false), [name, setName] = useState(''), [value, setValue] = useState(''), [error, setError] = useState('');
    const parameters = (Array.isArray(config.inputParams) ? config.inputParams : []) as AccessParameter[];
    const isHttp = accessType(config) === 'http';
    const resetAdd = () => { setAdding(false); setName(''); setValue(''); setError(''); };
    const save = (group: AccessParameterSection) => {
        try { change(addAccessParameter(config, group, name.trim(), value)); resetAdd(); }
        catch (reason) { setError(reason instanceof Error ? reason.message : '添加参数失败'); }
    };
    return <Tabs value={section} onValueChange={next => { setSection(next); resetAdd(); }}>
        <div className="component-access-parameter-tabs">
            <TabsList aria-label="组件接入参数分区">{parameterSections.map(group => <TabsTrigger key={group.value} value={group.value}>{group.label} · {sectionParameters(config, group.value).length}</TabsTrigger>)}</TabsList>
            <Button size="sm" variant="ghost" onClick={editParameters}>参数设置</Button>
        </div>
        {context.error && <p className="form-error" role="alert">{context.error}</p>}
        {parameterSections.map(group => {
            const rows = sectionParameters(config, group.value);
            const canAdd = group.value === 'params' || isHttp && (group.value === 'headers' || !['GET', 'DELETE'].includes(String(record(config.httpConfig).method || 'GET').toUpperCase()));
            return <TabsContent key={group.value} value={group.value} className="component-access-parameters">
                <div className="component-access-parameter-toolbar">
                    <span className="muted">{group.hint}参数改动仅用于当前数据源。</span>
                    {canAdd && <Button size="sm" variant="secondary" onClick={() => { setAdding(true); setError(''); }} disabled={adding}><Plus size={14} />添加参数</Button>}
                </div>
                {rows.map(parameter => {
                    const index = parameters.indexOf(parameter);
                    return <AccessParameterRow key={index} parameter={parameter} context={context} componentOptions={componentOptions}
                        change={value => change({ ...config, parameters: { ...record(config.parameters), [parameter.name]: value } })}
                        edit={patch => change({ ...config, inputParams: parameters.map((item, i) => i === index ? { ...item, ...patch } : item) })}
                        remove={() => change(updateAccessParameters(config, parameters, parameters.filter((_, i) => i !== index)))} />;
                })}
                {adding && <div className="component-access-parameter-row component-access-parameter-add">
                    <Input autoFocus aria-label="新参数名称" placeholder="参数名称" value={name} onChange={event => { setName(event.target.value); setError(''); }} onKeyDown={event => {
                        if (event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); save(group.value); }
                    }} />
                    <Input aria-label="新参数值" placeholder="参数值" value={value} onChange={event => setValue(event.target.value)} onKeyDown={event => {
                        if (event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); save(group.value); }
                    }} />
                    <div className="component-access-parameter-actions">
                        <Button size="sm" variant="primary" onClick={() => save(group.value)}>添加</Button>
                        <Button size="sm" variant="ghost" onClick={resetAdd}>取消</Button>
                    </div>
                    {error && <p role="alert" className="form-error">{error}</p>}
                </div>}
                {!rows.length && !adding && <p className="muted">暂无参数</p>}
            </TabsContent>;
        })}
    </Tabs>;
}
