import { record, type DataRecord } from '@w3d/screen-core';
import { Button, FieldRow, Input, Select, Switch } from '@w3d/ui';
import { TypedValue } from '../../editors/screen/data/Fields';

const groups = [{ key: 'dataSchema', label: '数据字段' }, { key: 'visualChannels', label: '视觉通道' }, { key: 'events', label: '事件' }, { key: 'exposedProperties', label: '公开属性' }] as const;
const valueTypes = ['string', 'number', 'boolean', 'object', 'any'].map(value => ({ value, label: value }));
const channelTypes = [{ value: 'any', label: '不限' }, { value: 'dimension', label: '维度' }, { value: 'metric', label: '指标' }];
const optionsWithCurrent = (options: { value: string; label: string }[], value: string) => options.some(item => item.value === value) ? options : [...options, { value, label: '当前：' + value }];
const nextKey = (values: unknown[]) => { let number = values.length + 1; while (values.some(item => record(item).key === 'field' + number || record(item).path === 'option.field' + number)) number++; return 'field' + number; };

function EventParameters({ entry, position, change }: { entry: DataRecord; position: number; change: (patch: DataRecord) => void }) {
    const params = Array.isArray(entry.params) ? entry.params : [];
    const edit = (index: number, patch: DataRecord) => change({ params: params.map((item, i) => i === index ? { ...record(item), ...patch } : item) });
    return <div className="custom-manifest-parameters"><h4>事件参数</h4>{params.map((value, index) => {
        const param = record(value), suffix = position + '.' + (index + 1), type = String(param.type || 'any');
        return <div key={index} className="custom-manifest-entry"><FieldRow label="标识"><Input aria-label={'事件参数标识 ' + suffix} value={String(param.key || '')} onChange={event => edit(index, { key: event.target.value })} /></FieldRow>
            <FieldRow label="名称"><Input aria-label={'事件参数名称 ' + suffix} value={String(param.label || '')} onChange={event => edit(index, { label: event.target.value })} /></FieldRow>
            <FieldRow label="类型"><Select label={'事件参数类型 ' + suffix} value={type} options={optionsWithCurrent(valueTypes, type)} onValueChange={next => edit(index, { type: next })} /></FieldRow>
            <Button size="sm" variant="ghost" onClick={() => change({ params: params.filter((_, i) => i !== index) })}>删除事件参数 {suffix}</Button></div>;
    })}<Button size="sm" onClick={() => change({ params: [...params, { key: nextKey(params), label: '', type: 'any' }] })}>添加事件参数 {position}</Button></div>;
}

export function ManifestFields({ value, change }: { value: DataRecord; change: (value: DataRecord) => void }) {
    return <div className="custom-manifest-fields"><FieldRow label="运行方式"><Select label="组件库运行方式" value={String(value.framework || 'auto')} options={[{ value: 'auto', label: '识别历史内容' }, { value: 'react', label: 'React' }, { value: 'vue', label: '历史 Vue 内容' }]} onValueChange={framework => { const next = { ...value }; if (framework === 'auto') delete next.framework; else next.framework = framework; change(next); }} /></FieldRow>
        {groups.map(group => {
            const list = Array.isArray(value[group.key]) ? value[group.key] as unknown[] : [];
            const edit = (index: number, patch: DataRecord) => change({ ...value, [group.key]: list.map((item, i) => i === index ? { ...record(item), ...patch } : item) });
            return <section key={group.key}><h3>{group.label}</h3>{list.map((item, index) => {
                const entry = record(item), position = index + 1, visual = group.key === 'visualChannels', property = group.key === 'exposedProperties';
                const label = String(visual ? entry.name ?? entry.label ?? '' : entry.label ?? ''), type = String(property ? entry.valueType || entry.type || 'any' : entry.type || 'any');
                return <div className="custom-manifest-entry" key={index}><FieldRow label="标识"><Input aria-label={group.label + '标识 ' + position} value={String(entry.key || '')} onChange={event => edit(index, { key: event.target.value })} /></FieldRow>
                    <FieldRow label="名称"><Input aria-label={group.label + '名称 ' + position} value={label} onChange={event => edit(index, visual ? { name: event.target.value, ...(Object.hasOwn(entry, 'label') ? { label: event.target.value } : {}) } : { label: event.target.value })} /></FieldRow>
                    {property && <FieldRow label="属性路径"><Input aria-label={'公开属性路径 ' + position} placeholder="option.field" value={String(entry.path || '')} onChange={event => edit(index, { path: event.target.value })} /></FieldRow>}
                    {group.key === 'dataSchema' && <FieldRow label="类型"><Input aria-label={'数据字段声明类型 ' + position} value={String(entry.type || '')} onChange={event => edit(index, { type: event.target.value })} /></FieldRow>}
                    {(visual || property) && <FieldRow label="类型"><Select label={group.label + (property ? '声明类型 ' : '类型 ') + position} value={type} options={optionsWithCurrent(visual ? channelTypes : valueTypes, type)} onValueChange={next => edit(index, property ? { valueType: next } : { type: next })} /></FieldRow>}
                    {(visual || group.key === 'dataSchema') && <FieldRow label="必填"><Switch aria-label={group.label + '必填 ' + position} checked={entry.required === true} onCheckedChange={required => edit(index, { required })} /></FieldRow>}
                    {visual && <FieldRow label="允许多选"><Switch aria-label={'视觉通道多选 ' + position} checked={entry.multiple === true} onCheckedChange={multiple => edit(index, { multiple })} /></FieldRow>}
                    {property && <><FieldRow label="声明可写"><Switch aria-label={'公开属性可写 ' + position} checked={entry.writable === true} onCheckedChange={writable => edit(index, { writable })} /></FieldRow><FieldRow label="默认值"><TypedValue label={'公开属性默认值 ' + position} value={entry.defaultValue} change={defaultValue => edit(index, { defaultValue })} /></FieldRow></>}
                    <FieldRow label="说明"><Input aria-label={group.label + '说明 ' + position} value={String(entry.description || '')} onChange={event => edit(index, { description: event.target.value })} /></FieldRow>
                    {group.key === 'events' && <EventParameters entry={entry} position={position} change={patch => edit(index, patch)} />}
                    <Button size="sm" variant="ghost" onClick={() => change({ ...value, [group.key]: list.filter((_, i) => i !== index) })}>删除{group.label} {position}</Button></div>;
            })}<Button size="sm" onClick={() => {
                const key = nextKey(list), entry = group.key === 'exposedProperties' ? { key, label: '', path: 'option.' + key, valueType: 'string', writable: false, defaultValue: '' } :
                    group.key === 'visualChannels' ? { key, name: '', type: 'any', required: false, multiple: false } : group.key === 'events' ? { key, label: '', params: [] } : { key, label: '' };
                change({ ...value, [group.key]: [...list, entry] });
            }}>添加{group.label}</Button></section>;
        })}
    </div>;
}
