import { findComponent, record, type DataRecord, type ScreenComponent } from '@w3d/screen-core';
import { applyDataTransform, buildDataPathOptions, collectFieldNames, getRowsInfo, getValueByPath, resolveDataTransformOutputMode, type DataTransformCoercion } from '@w3d/screen-core/data';
import type { DataResponse } from '../runtime';
import { modelVisualChannels } from '../model/constraints';

export const transformUnits: [string, DataTransformCoercion][] = [
    ['米转千米', 'm-to-km'], ['千米转米', 'km-to-m'], ['秒转毫秒', 's-to-ms'], ['毫秒转秒', 'ms-to-s'],
    ['摄氏转华氏', 'c-to-f'], ['华氏转摄氏', 'f-to-c'], ['比例转百分数', 'ratio-to-percent'],
];
export const transformCoercionOptions = [
    { value: 'none', label: '保留原值' }, { value: 'number', label: '转为数字' },
    { value: 'text', label: '转为文本' }, { value: 'boolean', label: '转为布尔值' },
    ...transformUnits.map(([label, value]) => ({ label, value })),
];

export function transformSource(config: DataRecord, source?: DataResponse) {
    const paths = new Map<string, { value: string; label: string }>();
    if (getValueByPath(source?.response, 'data') !== undefined) paths.set('data', { value: 'data', label: 'data（默认）' });
    for (const option of buildDataPathOptions(source?.response)) if (!paths.has(option.value)) paths.set(option.value, option);
    const selected = config.extractPath ? getValueByPath(source?.response, String(config.extractPath)) : source?.data;
    const info = getRowsInfo(selected);
    return { paths: [...paths.values()], fields: collectFieldNames(info.rows, info.dimensions), rows: info.rows.length };
}

export function transformTargets(component?: ScreenComponent) {
    if (!component) return [];
    const key = component.key || String(component.chartConfig?.key || '');
    const channels = key === 'ScatterLogarithmicRegression' ? modelVisualChannels(component) : component.chartConfig?.visualChannels ?? findComponent(key)?.metadata.visualChannels;
    if (Array.isArray(channels) && channels.length) return channels.map(item => ({ target: String(item.key), label: String(item.name || item.key) }));
    const dimensions = record(component.option.dataset).dimensions;
    if (Array.isArray(dimensions) && dimensions.length) return dimensions.map(item => ({ target: String(item), label: String(item) }));
    return Object.keys(component.option).filter(key => key.endsWith('Field')).map(key => ({ target: String(component.option[key] || key), label: key }));
}

export function guessTransformField(target: string, fields: string[]) {
    const normalize = (value: string) => String(value || '').toLowerCase().replace(/[\s_\-:：]/g, '');
    const name = normalize(target);
    return fields.find(field => normalize(field) === name) || fields.find(field => normalize(field).includes(name) || name.includes(normalize(field))) || '';
}

export function matchTransformFields(config: DataRecord, component: ScreenComponent | undefined, fields: string[]) {
    const mappings = (Array.isArray(config.fieldMapping) ? config.fieldMapping : []).map(record);
    const existing = new Set(mappings.map(item => item.target));
    const added: DataRecord[] = transformTargets(component).filter(item => !existing.has(item.target));
    return [...mappings, ...added].map(item => ({ ...item, source: item.source || guessTransformField(String(item.target || ''), fields) }));
}

export function transformSummary(config: DataRecord, filter = '') {
    const parts: string[] = [];
    if (config.enabled) {
        parts.push('取数 ' + (config.extractPath || 'data'));
        for (const [key, label] of [['filters', '过滤'], ['sort', '排序']] as const) if (Array.isArray(config[key]) && config[key].length) parts.push(`${label} ${config[key].length} 条`);
        if (typeof config.limit === 'number' && config.limit > 0) parts.push(`保留 ${config.limit} 条`);
        const matched = Array.isArray(config.fieldMapping) ? config.fieldMapping.filter(item => record(item).source).length : 0;
        if (matched) parts.push(`匹配 ${matched} 个字段`);
    }
    if (record(config.templateBinding).enabled) parts.push('模板装配');
    if (filter) parts.push('包含高级脚本');
    return parts.join(' / ') || '未启用规则';
}

export function clearedTransform(config: DataRecord) {
    return { ...config, enabled: false, applyToStatic: undefined, extractPath: '', filters: [], sort: [], limit: null, outputMode: undefined, fieldMapping: [], templateBinding: { ...record(config.templateBinding), enabled: false, bindings: [] } };
}

export function previewTransform(config: DataRecord, source: DataResponse, component?: ScreenComponent, filter = '') {
    const visual = applyDataTransform(structuredClone(source.data), structuredClone(source.response), config, { outputMode: resolveDataTransformOutputMode(component) });
    const result = filter.trim() ? new Function('data', 'res', filter)(structuredClone(visual), structuredClone(source.response)) as unknown : visual;
    return { visual, result, rows: getRowsInfo(visual).rows.length };
}
