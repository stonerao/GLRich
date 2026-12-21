import { Button, Checkbox, CommitTextField, FieldRow, Select, Switch } from '@w3d/ui';
import { ChevronDown } from 'lucide-react';
import { useId, useState } from 'react';
import { fetchAccesses, type AccessParameter, type ParameterOption } from '../../../../api/data-access';
import { useResource } from '../../useResource';
import { LiteralValue } from '../flow/Fields';
import { JsonDraft } from '../JsonDraft';
import { ParameterControl } from './Control';

export function ParametersEditor({ parameters, change, disabled, sections = false, asList = false }: { parameters: AccessParameter[]; change: (value: AccessParameter[]) => void; disabled?: boolean; sections?: boolean; asList?: boolean }) {
    const listId = useId();
    const [expandedIndex, setExpandedIndex] = useState<number | null>(null);
    const sources = useResource('parameter-option-accesses', signal => fetchAccesses(undefined, signal), !disabled && parameters.some(parameter => parameter.optionSource === 'data-access'));
    const edit = (index: number, value: Partial<AccessParameter>) => change(parameters.map((parameter, i) => i === index ? { ...parameter, ...value } : parameter));
    const accesses = [...new Map((sources.data || []).map(access => [access.accessCode, { value: access.accessCode, label: access.accessName + ' · ' + access.accessCode }])).values()];
    const add = () => {
        let index = parameters.length + 1;
        while (parameters.some(parameter => parameter.name === 'param' + index)) index++;
        change([...parameters, { name: 'param' + index, type: 'string', defaultValue: '', required: false, valueSource: 'manual', controlType: 'input', optionSource: 'static', options: [] }]);
        if (asList) setExpandedIndex(parameters.length);
    };
    const move = (index: number, target: number) => {
        const next = [...parameters];
        [next[index], next[target]] = [next[target], next[index]];
        change(next);
        if (asList) setExpandedIndex(target);
    };
    const remove = (index: number) => {
        change(parameters.filter((_, i) => i !== index));
        if (asList) setExpandedIndex(null);
    };
    const definitions = parameters.map((parameter, index) => {
        const name = parameter.name || '参数 ' + (index + 1);
        const id = listId + '-' + index;
        const expanded = index === expandedIndex;
        const options = parameter.options || [], patchOption = (i: number, value: Partial<ParameterOption>) => edit(index, { options: options.map((option, n) => n === i ? { ...option, ...value } : option) });
        const controls = ['input', 'number', 'select', 'multi-select', 'switch', 'date', 'date-range'], selectedType = parameter.controlType || 'input', types = ['string', 'number', 'boolean', 'date', 'INTEGER', 'JSON', 'ARRAY']; if (!types.includes(parameter.type)) types.push(parameter.type); if (!controls.includes(selectedType)) controls.push(selectedType);
        const optionEntries = [...accesses]; if (parameter.optionAccessCode && !optionEntries.some(item => item.value === parameter.optionAccessCode)) optionEntries.push({ value: parameter.optionAccessCode, label: parameter.optionAccessCode });
        const definition = <div className="parameter-definition" key={index} id={asList ? id : undefined} hidden={asList && !expanded}>
            <div className="section-heading">
                {!asList && <h3>{name}{parameter.builtin ? ' · 内置' : ''}</h3>}
                <div className="access-actions">
                    <Button size="sm" disabled={disabled || index === 0} aria-label={'上移参数 ' + (index + 1)} onClick={() => move(index, index - 1)}>↑</Button>
                    <Button size="sm" disabled={disabled || index === parameters.length - 1} aria-label={'下移参数 ' + (index + 1)} onClick={() => move(index, index + 1)}>↓</Button>
                    <Button size="sm" variant="ghost" disabled={disabled} onClick={() => remove(index)}>移除参数</Button>
                </div>
            </div>
            <div className="access-form-grid"><FieldRow label="参数名称"><CommitTextField label={'参数名称 ' + (index + 1)} disabled={disabled} value={parameter.name} onValueCommit={name => edit(index, { name })} /></FieldRow><FieldRow label="数据类型"><Select label={'参数数据类型 ' + (index + 1)} disabled={disabled} value={parameter.type} options={types.map(value => ({ value, label: value }))} onValueChange={type => edit(index, { type })} /></FieldRow>
                <FieldRow label="输入控件"><Select label={'参数输入控件 ' + (index + 1)} disabled={disabled} value={selectedType} options={controls.map(value => ({ value, label: ({ input: '文本', number: '数字', select: '单选', 'multi-select': '多选', switch: '开关', date: '日期', 'date-range': '日期区间' } as Record<string, string>)[value] || value }))} onValueChange={controlType => edit(index, { controlType })} /></FieldRow><FieldRow label="取值来源"><Select label={'参数取值来源 ' + (index + 1)} disabled={disabled} value={parameter.valueSource || 'manual'} options={[['manual', '手动输入'], ['url', 'URL 参数'], ['localStorage', 'LocalStorage'], ['cookie', 'Cookie'], ['system', '系统变量'], ['component', '组件值']].map(([value, label]) => ({ value, label }))} onValueChange={valueSource => edit(index, { valueSource, ...(valueSource === 'system' && !parameter.systemKey ? { systemKey: 'today' } : {}) })} /></FieldRow>
                {['url', 'localStorage', 'cookie'].includes(parameter.valueSource || '') && <FieldRow label="来源键名"><CommitTextField label={'参数来源键 ' + (index + 1)} value={parameter.sourceKey} disabled={disabled} onValueCommit={sourceKey => edit(index, { sourceKey })} /></FieldRow>}
                {parameter.valueSource === 'system' && <FieldRow label="系统变量"><Select label={'参数系统变量 ' + (index + 1)} value={parameter.systemKey || ''} placeholder="选择系统变量" disabled={disabled} options={[['currentTime', '当前时间'], ['today', '今日日期'], ['currentYear', '当前年份'], ['currentMonth', '当前月份']].map(([value, label]) => ({ value, label }))} onValueChange={systemKey => edit(index, { systemKey })} /></FieldRow>}
                {parameter.valueSource === 'component' && <><FieldRow label="组件 ID"><CommitTextField label={'参数组件 ID ' + (index + 1)} value={parameter.sourceComponentId || parameter.sourceKey} disabled={disabled} onValueCommit={sourceComponentId => edit(index, { sourceComponentId })} /></FieldRow><FieldRow label="组件字段"><Select label={'参数组件字段 ' + (index + 1)} value={parameter.sourceComponentField || 'value'} disabled={disabled} options={['value', 'label', 'raw'].map(value => ({ value, label: value }))} onValueChange={sourceComponentField => edit(index, { sourceComponentField })} /></FieldRow></>}
            </div>{sections && <FieldRow label="参数位置"><Select label={'参数位置 ' + (index + 1)} value={String(parameter.section || 'auto')} disabled={disabled} options={[['auto', '按请求模板自动判断'], ['params', 'Params'], ['headers', 'Headers'], ['body', 'Body']].map(([value, label]) => ({ value, label }))} onValueChange={section => edit(index, { section: section === 'auto' ? undefined : section })} /></FieldRow>}<FieldRow label="默认值"><ParameterControl parameter={parameter} value={parameter.defaultValue} disabled={disabled} change={defaultValue => edit(index, { defaultValue })} /></FieldRow><FieldRow label="必填"><Switch aria-label={'参数必填 ' + (index + 1)} checked={parameter.required === true} disabled={disabled} onCheckedChange={required => edit(index, { required })} /></FieldRow><FieldRow label="说明"><CommitTextField label={'参数说明 ' + (index + 1)} value={parameter.description} disabled={disabled} onValueCommit={description => edit(index, { description })} /></FieldRow>
            {['select', 'multi-select'].includes(selectedType) && <><FieldRow label="选项来源"><Select label={'参数选项来源 ' + (index + 1)} value={parameter.optionSource || 'static'} disabled={disabled} options={[{ value: 'static', label: '静态选项' }, { value: 'data-access', label: '数据接入' }]} onValueChange={optionSource => edit(index, { optionSource })} /></FieldRow>
                {parameter.optionSource === 'data-access' ? <><FieldRow label="选项接入"><Select label={'参数选项接入 ' + (index + 1)} value={parameter.optionAccessCode || ''} disabled={disabled || sources.loading} placeholder="选择接入" options={optionEntries} onValueChange={optionAccessCode => edit(index, { optionAccessCode })} /></FieldRow><FieldRow label="标签字段"><CommitTextField label={'选项标签字段 ' + (index + 1)} value={parameter.optionLabelField || 'label'} disabled={disabled} onValueCommit={optionLabelField => edit(index, { optionLabelField })} /></FieldRow><FieldRow label="值字段"><CommitTextField label={'选项值字段 ' + (index + 1)} value={parameter.optionValueField || 'value'} disabled={disabled} onValueCommit={optionValueField => edit(index, { optionValueField })} /></FieldRow><FieldRow label="依赖参数"><div className="access-actions">{parameters.filter(item => item.name && item.name !== parameter.name).map((item, i) => <label className="access-check-label" key={i}><Checkbox aria-label={parameter.name + '依赖 ' + item.name} disabled={disabled} checked={parameter.dependsOn?.includes(item.name) || false} onCheckedChange={checked => edit(index, { dependsOn: checked === true ? [...parameter.dependsOn || [], item.name] : (parameter.dependsOn || []).filter(name => name !== item.name) })} />{item.name}</label>)}</div></FieldRow>{sources.error && <p className="form-error" role="alert">{sources.error}<Button onClick={sources.reload}>重试接入列表</Button></p>}</> : <><div className="section-heading"><h3>静态选项</h3><Button size="sm" disabled={disabled} onClick={() => edit(index, { options: [...options, { label: '', value: '' }] })}>添加选项</Button></div>{options.map((option, i) => <div className="parameter-static-option" key={i}><CommitTextField label={parameter.name + '选项标签 ' + (i + 1)} value={option.label} disabled={disabled} onValueCommit={label => patchOption(i, { label })} /><LiteralValue label={parameter.name + '选项值 ' + (i + 1)} value={option.value} disabled={disabled} change={value => patchOption(i, { value: value as ParameterOption['value'] })} /><Button size="sm" variant="ghost" disabled={disabled} onClick={() => edit(index, { options: options.filter((_, n) => n !== i) })}>移除选项</Button></div>)}</>}
            </>}
        </div>;
        if (!asList) return definition;
        const value = parameter.defaultValue;
        const defaultText = value === undefined ? undefined : typeof value === 'string' && value !== '' ? value : JSON.stringify(value);
        return <li key={index} className="parameter-list-row">
            <button type="button" className="parameter-list-trigger" aria-expanded={expanded} aria-controls={id}
                onClick={() => setExpandedIndex(current => current === index ? null : index)}>
                <span className="parameter-list-identity">
                    <strong>{name}</strong>
                    <span className="muted"><code>{parameter.type}</code>{parameter.required && <span className="parameter-list-required">必填</span>}{parameter.builtin && ' · 内置'}</span>
                </span>
                <span className="parameter-list-description">
                    {parameter.description && <span>{parameter.description}</span>}
                    {defaultText !== undefined && <span className="muted">默认值 <code>{defaultText}</code></span>}
                    {!parameter.description && defaultText === undefined && <span className="muted">—</span>}
                </span>
                <ChevronDown size={14} aria-hidden="true" />
            </button>
            {definition}
        </li>;
    });
    return <section className="access-section">
        <div className="section-heading"><h2>输入参数</h2><Button size="sm" disabled={disabled} onClick={add}>添加参数</Button></div>
        {!parameters.length && <p className="muted">按名称向接入传值；可声明分页参数 page 与 pageSize。</p>}
        {asList && definitions.length > 0 ? <div className="parameter-list">
            <div className="parameter-list-heading muted" aria-hidden="true"><span>名称</span><span>说明</span></div>
            <ul aria-label="输入参数">{definitions}</ul>
        </div> : definitions}
        <details className="access-section"><summary>参数高级配置</summary><JsonDraft label="接入输入参数高级 JSON" shape="array" value={parameters} disabled={disabled} change={value => { change(value as AccessParameter[]); if (asList) setExpandedIndex(null); }} /></details>
    </section>;
}
