import { datasetHeaderCount, datasetRows, modelFieldName, record, type DataRecord, type ScreenComponent } from '@w3d/screen-core';
import type { ScreenTableColumn } from './defaults';

const selectedFields = (value: unknown) => (Array.isArray(value) ? value : [value]).filter((field): field is string => typeof field === 'string' && Boolean(field));

export function screenTableData(component: ScreenComponent) {
    const option = component.option, request = record(component.request), requestType = Number(request.requestDataType ?? 0), modelSource = requestType === 3, remoteSource = requestType !== 0 && !modelSource;
    const nested = record(record(option.dataset).dataset), incoming = remoteSource && Array.isArray(nested.source) ? nested : option.dataset;
    const incomingMeta = record(incoming), incomingSource = Array.isArray(incoming) ? incoming : incomingMeta.source;
    // 旧接口的数组行默认都是数据，只有显式声明时才跳过表头。
    const dataset = remoteSource && !Array.isArray(incoming) && Array.isArray(incomingSource) && Array.isArray(incomingSource[0]) && incomingMeta.sourceHeader == null
        ? { ...incomingMeta, sourceHeader: false } : incoming;
    const meta = record(dataset), columns = Array.isArray(option.columns) ? option.columns as ScreenTableColumn[] : [];
    const config = record(request.dataModelConfig), aliases = record(config.fieldAliasMap);
    const selected = modelSource ? selectedFields(record(config.encodeMapping).columns) : [];
    const source = Array.isArray(dataset) ? dataset : meta.source, dimensions = Array.isArray(meta.dimensions) ? meta.dimensions : [];
    const fallbackFields = selected.length ? selected : columns.map(column => column.key);
    const missingDimensions = Array.isArray(source) && Array.isArray(source[0]) && !dimensions.length && !datasetHeaderCount(dataset, modelSource);
    const input = missingDimensions && fallbackFields.length ? { ...meta, source, dimensions: fallbackFields, sourceHeader: false } : dataset;
    const rows = datasetRows(input, modelSource).rows, existing = new Map(columns.map(column => [column.key, column]));
    const build = (field: string): ScreenTableColumn => {
        const current = existing.get(field);
        return { key: field, title: current?.title || String(aliases[field] || field), width: current?.width || 140,
            align: current?.align || 'left', unit: current?.unit || '', valueColor: current?.valueColor, unitColor: current?.unitColor };
    };
    const order = new Map(columns.map((column, index) => [column.key, index]));
    // 模型决定可用字段，已保存的列配置决定展示顺序。
    const fields = selected.length ? selected.map((field, index) => ({ field, index }))
        .sort((a, b) => (order.get(a.field) ?? columns.length) - (order.get(b.field) ?? columns.length) || a.index - b.index)
        .map(item => item.field) : columns.map(column => column.key);
    if (!selected.length && rows.length) for (const field of Object.keys(rows[0])) {
        if (!fields.includes(field) && !fields.some(key => aliases[key] === field)) fields.push(field);
    }
    const resolved = selected.length || fields.length !== columns.length ? fields.map(build) : columns;
    const value = (row: DataRecord, key: string) => {
        const alias = typeof aliases[key] === 'string' ? aliases[key] : key;
        const field = modelSource ? modelFieldName(dataset, key, alias, name => Object.hasOwn(row, name)) : Object.hasOwn(row, key) ? key : alias;
        return row[field];
    };
    return { rows, columns: resolved, value };
}
