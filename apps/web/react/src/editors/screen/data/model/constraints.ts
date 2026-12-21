import { findComponent, record, type DataRecord, type ScreenComponent } from '@w3d/screen-core';
import { numericType } from '../../../../features/data/fieldTypes';
import { modelArray } from './selection';
import { modelFieldList, modelFieldName } from './field-settings/model';
import { analysisModelFields, analysisModelMode } from './analysis-fields';

export interface ModelChannel { key: string; name: string; type: string; multiple: boolean; required: boolean }
export interface ModelFieldOption { value: string; label: string; dataType?: unknown; disabled?: boolean }
export const modelBindingFields = (value: unknown): string[] => (Array.isArray(value) ? value : [value]).filter((item): item is string => typeof item === 'string' && Boolean(item.trim()));

export function modelVisualChannels(component?: ScreenComponent): ModelChannel[] {
    const key = component?.key || component?.chartConfig?.key;
    let channels = modelArray(component?.chartConfig?.visualChannels ?? (key ? findComponent(key)?.metadata.visualChannels : undefined));
    if (key === 'ScatterLogarithmicRegression') {
        const catalog = modelArray(findComponent(key)?.metadata.visualChannels);
        if (!channels.length) channels = catalog;
        else for (const channel of catalog) if (['size', 'itemName'].includes(String(channel.key)) && !channels.some(item => item.key === channel.key)) channels.push(channel);
        channels = channels.map(channel => channel.key === 'seriesName' ? { ...channel, type: 'any' } : channel);
    }
    if (key === 'Graph' || key === 'Sankey') channels = channels.map(channel => ['source', 'target', ...(key === 'Graph' ? ['category'] : [])].includes(String(channel.key)) ? { ...channel, type: 'any' } : channel);
    if (key === 'PieCircle') channels = channels.map(channel => channel.key === 'category' ? { ...channel, required: false } : channel);
    if (key === 'MapAmap') channels = channels.map(channel => ['lng', 'lat'].includes(String(channel.key)) ? { ...channel, type: 'any' } : channel);
    if (key === 'TriangleBar') channels = channels.map(channel => channel.key === 'x' ? { ...channel, type: 'any' } : channel);
    if (!channels.length && component?.chartConfig?.chartFrame === 'VChart') {
        const type = component.option.type;
        const dimension = (key: string, name: string, multiple = false) => ({ key, name, type: 'dimension', required: true, multiple });
        const metric = (key: string, name: string, multiple = false) => ({ key, name, type: 'metric', required: true, multiple });
        if (type === 'pie' || type === 'funnel') channels = [dimension('category', '分类'), metric('value', '数值')];
        else if (type === 'wordCloud') channels = [dimension('itemName', '词项'), metric('value', '数值')];
        else if (type === 'scatter') channels = [metric('x', 'X轴(数值)'), metric('y', 'Y轴(数值)')];
        else if (type === 'bar') channels = component.option.direction === 'horizontal' ? [metric('x', 'X轴(数值)'), dimension('y', 'Y轴(分类)', true)] : [dimension('x', 'X轴', true), metric('y', 'Y轴(数值)', true)];
        else if (type === 'line' || type === 'area') channels = [dimension('x', 'X轴'), metric('y', 'Y轴(数值)', true)];
        if (channels.length) channels.push({ key: 'seriesName', name: '分组', type: 'dimension' });
    }
    return channels.map(channel => ({ key: String(channel.key), name: String(channel.name || channel.key), type: String(channel.type || ''), multiple: channel.multiple === true, required: channel.required === true }));
}

export function modelFieldChoices(options: ModelFieldOption[], kind: string, current: string[], used: string[]) {
    return options.filter(option => {
        const type = String(option.dataType || '').trim().toUpperCase();
        if (kind !== 'metric' || !type || ['DIMENSION', 'MEASURE'].includes(type)) return true;
        return numericType(type);
    }).map(option => ({ ...option, disabled: Boolean(option.disabled || used.includes(option.value) && !current.includes(option.value)) }));
}

export function modelBindingIssue(config: DataRecord, component?: ScreenComponent) {
    if (!String(config.modelId || '').trim()) return '请选择数据模型';
    if (!component) return '';
    if (analysisModelMode(component)) {
        const fields = analysisModelFields(config, component);
        if (!fields.length) return '请至少选择一个分析查询字段';
        return new Set(fields).size !== fields.length ? '同一字段不能重复选择' : '';
    }
    const channels = modelVisualChannels(component), encode = record(config.encodeMapping), mapping = record(config.fieldMapping);
    let fields: string[];
    if (channels.length) {
        const missing = channels.filter(channel => channel.required && !modelBindingFields(encode[channel.key]).length);
        if (missing.length) return '请绑定必填通道 ' + missing.map(channel => channel.name).join('、');
        const single = channels.find(channel => !channel.multiple && modelBindingFields(encode[channel.key]).length > 1);
        if (single) return '通道 ' + single.name + ' 只能绑定一个字段';
        if (modelBindingFields(encode.seriesName).length && modelBindingFields(encode.y).length > 1) return '已配置系列时，Y轴只能绑定一个字段';
        fields = channels.flatMap(channel => modelBindingFields(encode[channel.key]));
    } else {
        const dimensions = modelFieldList(mapping.dimensions).map(modelFieldName).filter(value => value.trim()), metrics = modelFieldList(mapping.metrics).map(modelFieldName).filter(value => value.trim());
        fields = [...dimensions, ...metrics, modelFieldName(mapping.series)].filter(Boolean);
        const metricValue = (component.key || component.chartConfig?.key) === 'ScreenMetricValue';
        if (metricValue) {
            if (!fields.length && !modelBindingFields(config.selectFields).length && !Object.values(encode).some(value => modelBindingFields(value).length)) return '请至少选择一个查询字段';
        } else if (!dimensions.length || !metrics.length) return '请至少绑定一个维度和一个指标';
    }
    if (new Set(fields).size !== fields.length) return '同一字段只能绑定到一个通道或角色';
    return '';
}
