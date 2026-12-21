import { record, type DataRecord } from '@w3d/screen-core';
import { buildDataQueryRequest, type ModelRequestConfig } from '@w3d/screen-core/data';
import { datasetHeaderCount } from './rows';
import { markCanonicalModelDataset } from './model/field-names';

export function modelRequest(config: DataRecord, shared: DataRecord = {}, componentId = ''): DataRecord {
    const modelId = String(config.modelId || '').trim();
    if (!modelId) throw Error('请先选择数据模型');
    const dynamic = record(config.dynamicParams);
    return { ...buildDataQueryRequest({ componentId, modelId, dataModelConfig: config as ModelRequestConfig['dataModelConfig'], sharedData: shared, parameterSource: { componentParams: dynamic, triggerContext: record(dynamic.triggerContext) } }).request };
}

export function modelDataset(response: unknown, aliases: DataRecord = {}, selectedAliases: DataRecord = {}): unknown {
    const body = record(response), dataset = record(body.dataset), metadata = record(body.fieldMetadata);
    const columns = Array.isArray(body.columns) ? body.columns.map(record) : [];
    const legacyRows = !Array.isArray(dataset.source) && Array.isArray(body.rows);
    const source = Array.isArray(dataset.source) ? dataset.source : Array.isArray(body.rows) ? body.rows : null;
    if (!source) throw Error('数据模型响应缺少 dataset.source 或 rows');
    const names = new Map<string, string>();
    for (const mapping of [aliases, selectedAliases]) for (const [original, alias] of Object.entries(mapping)) if (typeof alias === 'string' && alias !== original) names.set(alias, original);
    for (const [key, value] of Object.entries(metadata)) if (record(value).originalField) names.set(key, String(record(value).originalField));
    for (const col of columns) if (col.alias && col.field) names.set(String(col.alias), String(col.field));
    const dimensionNames = new Map(names);
    for (const col of columns) if (col.rowKey && col.field) dimensionNames.set(String(col.rowKey), String(col.field));
    const reportedDimensions = Array.isArray(dataset.dimensions) && dataset.dimensions.length ? dataset.dimensions : null;
    const dimensions = !reportedDimensions && columns.length ? columns.map(col => col.field) : (reportedDimensions ?? (datasetHeaderCount({ ...dataset, source }, true) === 1 && Array.isArray(source[0]) ? source[0].map(value => value == null ? '' : String(value)) : Object.keys(record(source[0]))))
        .map(value => {
            if (typeof value === 'string') return dimensionNames.get(value) || value;
            const dimension = record(value);
            return dimension.name || dimension.key ? { ...dimension,
                ...(dimension.name ? { name: dimensionNames.get(String(dimension.name)) || dimension.name } : {}),
                ...(dimension.key ? { key: dimensionNames.get(String(dimension.key)) || dimension.key } : {}) } : value;
        });
    const header = Array.isArray(source[0]) && dataset.sourceHeader == null ? { sourceHeader: false } : {};
    return markCanonicalModelDataset({ ...dataset, ...header, dimensions, source: source.map(row => {
        if (Array.isArray(row)) return structuredClone(row);
        if (row === null || typeof row !== 'object') return row;
        const sourceRow = record(row), entries = Object.entries(sourceRow).map(([key, value]) => [names.get(key) || key, value] as const);
        for (const col of columns) {
            const key = col.rowKey ?? (legacyRows ? col.field : undefined);
            if (col.field && key && Object.hasOwn(sourceRow, String(key)) && sourceRow[String(key)] !== undefined) entries.push([String(col.field), sourceRow[String(key)]]);
        }
        return Object.fromEntries(entries);
    }) });
}
