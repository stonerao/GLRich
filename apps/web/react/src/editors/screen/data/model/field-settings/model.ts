import { record, type DataRecord } from '@w3d/screen-core';

export type ModelFieldKind = 'dimensions' | 'metrics' | 'series';
export const modelFieldName = (value: unknown) => typeof value === 'string' ? value : String(record(value).field || '');
export const modelFieldList = (value: unknown) => Array.isArray(value) ? value : [];

export function readModelField(config: DataRecord, kind: ModelFieldKind, field: string): DataRecord {
    const mapping = record(config.fieldMapping), item = kind === 'series' ? mapping.series : modelFieldList(mapping[kind]).find(item => modelFieldName(item) === field);
    const aggregation = kind === 'metrics' ? modelFieldList(config.aggregations).find(item => record(item).field === field) : undefined;
    return { ...record(item), ...(aggregation ? { aggregation: { function: record(aggregation).function, ...record(record(item).aggregation) } } : {}), field, alias: record(config.fieldAliasMap)[field] ?? record(item).alias ?? '' };
}

export function changeModelFieldMapping(config: DataRecord, mapping: DataRecord) {
    const next: DataRecord = { ...config, fieldMapping: mapping, selectFields: undefined };
    if (config.modelType === 'AGGREGATION') {
        if (Array.isArray(config.groupBy)) next.groupBy = [...new Set([...modelFieldList(mapping.dimensions), mapping.series].map(modelFieldName).filter(Boolean))];
        if (Array.isArray(config.aggregations)) next.aggregations = modelFieldList(mapping.metrics).map(item => {
            const field = modelFieldName(item), previous = record(modelFieldList(config.aggregations).find(item => record(item).field === field));
            return { ...previous, field, function: record(record(item).aggregation).function ?? previous.function };
        }).filter(item => item.field && item.function && item.function !== 'NONE');
    }
    return next;
}

export function channelModelConfig(config: DataRecord, channels: { key: string; type: string }[]) {
    const mapping = record(config.fieldMapping), encode = record(config.encodeMapping);
    const selected = (value: unknown): string[] => (Array.isArray(value) ? value : [value]).filter((item): item is string => typeof item === 'string' && Boolean(item));
    const role = (kind: 'dimensions' | 'metrics') => [...new Set(channels.filter(channel => channel.key !== 'seriesName' && (kind === 'metrics' ? channel.type === 'metric' : channel.type !== 'metric')).flatMap(channel => selected(encode[channel.key])))].map(field => modelFieldList(mapping[kind]).find(item => modelFieldName(item) === field) || { field, alias: record(config.fieldAliasMap)[field] || '' });
    const series = selected(encode.seriesName)[0];
    return { ...config, fieldMapping: { ...mapping, dimensions: role('dimensions'), metrics: role('metrics'), series: series ? { ...record(mapping.series), field: series } : undefined } };
}

export function mappedDimensionValue(value: unknown, definition: DataRecord) {
    const mapping = record(definition.valueMapping);
    if (record(definition.transform).type !== 'unescape') return Object.hasOwn(mapping, String(value)) ? mapping[String(value)] : value;
    const matches = Object.entries(mapping).filter(([, mapped]) => String(mapped) === String(value));
    if (matches.length > 1) throw Error('反向值映射不唯一，请修正字段 ' + definition.field);
    return matches.length ? matches[0][0] : value;
}

export function commitModelField(config: DataRecord, kind: ModelFieldKind, field: string, settings: DataRecord) {
    const mapping = record(config.fieldMapping), alias = String(settings.alias || '').trim(), aliases = { ...record(config.fieldAliasMap) };
    const others = [...modelFieldList(mapping.dimensions), ...modelFieldList(mapping.metrics), mapping.series].filter(item => modelFieldName(item) !== field);
    const used = [...others.map(item => record(item).alias), ...Object.entries(aliases).filter(([name]) => name !== field).map(([, value]) => value)].map(value => String(value || '').trim());
    if (alias && !/^c\d+$/i.test(alias) && used.includes(alias)) throw Error('别名已存在 ' + alias);
    if (record(settings.transform).type === 'unescape') for (const value of Object.values(record(settings.valueMapping))) mappedDimensionValue(value, { ...settings, field });
    const item: DataRecord = { ...readModelField(config, kind, field), ...structuredClone(settings), field, alias };
    const previous = modelFieldList(mapping[kind]), found = previous.some(value => modelFieldName(value) === field);
    const next = kind === 'series' ? { ...mapping, series: item } : { ...mapping, [kind]: found ? previous.map(value => modelFieldName(value) === field ? item : value) : [...previous, item] };
    delete aliases[field];
    if (alias && !/^c\d+$/i.test(alias)) aliases[field] = alias;
    const result: DataRecord = { ...config, fieldMapping: next, fieldAliasMap: aliases };
    if (kind === 'metrics' && config.modelType === 'AGGREGATION' && Array.isArray(config.aggregations) && record(item.aggregation).function !== record(readModelField(config, kind, field).aggregation).function) {
        const aggregation = record(item.aggregation).function;
        const previous = config.aggregations.find(item => record(item).field === field);
        result.aggregations = [...config.aggregations.filter(item => record(item).field !== field), ...(aggregation && aggregation !== 'NONE' ? [{ ...record(previous), field, function: aggregation }] : [])];
    }
    return result;
}
