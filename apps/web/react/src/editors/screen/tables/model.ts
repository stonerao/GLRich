import { analysisNumeric, datasetRows, record, type AnalysisRow, type DataRecord, type ScreenComponent } from '@w3d/screen-core';
import type { CellConditionalRule, ColumnConfig } from './types';
import { modelFieldName } from '../data/model/field-names';
import { isPausedTableSample } from '../data/source-state';
import { basicColumnKey, basicLeafColumns } from './basic/columns';
import { basicTitleFallback } from './basic/column-titles';
import { visualDataMapping } from '../data/access/fixed';

const names = (value: unknown) => (Array.isArray(value) ? value : [value]).filter((item): item is string => typeof item === 'string' && Boolean(item));
export function tableData(component: ScreenComponent, columns: ColumnConfig[] = [], getValue: (row: AnalysisRow, field: string) => unknown = (row, field) => row[field]) {
    const dataset = component.option.dataset, config = isPausedTableSample(component) ? null : visualDataMapping(component.request), modelSource = Boolean(config);
    const mapping = record(config?.encodeMapping), aliases = record(config?.fieldAliasMap), source = Array.isArray(dataset) ? dataset : record(dataset).source;
    const first = Array.isArray(source) ? source[0] : undefined, meta = record(dataset), basic = (component.key || component.chartConfig?.key) === 'TablesBasic';
    const configuredDimensions = Array.isArray(meta.dimensions) ? meta.dimensions : [], leaves = basic ? basicLeafColumns(configuredDimensions) : configuredDimensions;
    const grouped = leaves.length !== configuredDimensions.length || leaves.some((column, index) => column !== configuredDimensions[index]);
    const projected = datasetRows(basic && grouped ? { ...meta, dimensions: leaves } : dataset, modelSource);
    const header = projected.headerCount > 0, input = Array.isArray(source) ? projected.sourceIndices.map(index => source[index]) : [];
    const arrayRows = input.some(Array.isArray) || header, current = new Map(columns.map(column => [column.key, column]));
    const mapped = names(mapping.columns), dimensions = leaves.length ? leaves : projected.headerCount === 1 && Array.isArray(first) ? first : [];
    const fixed = (component.key || component.chartConfig?.key) === 'TableScrollBoardPro' && Boolean(component.option.filterFields || component.option.selectionMode === 'records');
    const dimensionKeys = dimensions.map((field, index) => basic ? basicColumnKey(field, index) : typeof field === 'string' ? field : String(record(field).key ?? record(field).name ?? index));
    const dimensionIndex = (field: string) => dimensionKeys.indexOf(modelFieldName(dataset, field, String(aliases[field] ?? field), name => dimensionKeys.includes(name)));
    const fallback = Array.isArray(input[0]) ? input[0].map((_, index) => (component.key || component.chartConfig?.key) === 'TableList' && index < 2 ? ['name', 'value'][index] : String(index)) : Object.keys(projected.rows[0] || {});
    const configured = fixed && columns.length > 0;
    const mappedFields = [...mapped];
    if (basic && mapped.length) dimensions.forEach((dimension, index) => {
        if (!['selection', 'expand'].includes(String(record(dimension).type))) return;
        const key = dimensionKeys[index]; if (mappedFields.includes(key)) return;
        const next = mappedFields.findIndex(field => dimensionIndex(field) > index);
        if (next < 0) mappedFields.push(key); else mappedFields.splice(next, 0, key);
    });
    const fields = configured ? columns.map(column => column.key) : mapped.length ? mappedFields : dimensionKeys.length ? dimensionKeys : columns.length && arrayRows ? columns.map(column => column.key) : fallback;
    const dimensionMetadata = fields.map(field => record(dimensions[dimensionIndex(field)]));
    const resolved = fields.map((field, index) => ({ key: field, title: basic ? basicTitleFallback(dimensionMetadata[index].title, String(aliases[field] ?? current.get(field)?.title ?? field)) : String(dimensionMetadata[index].title ?? aliases[field] ?? current.get(field)?.title ?? field), width: 100, align: 'center' as const, textColor: '#ffffff', fontSize: 14, ellipsis: true, ...current.get(field) }));
    const value = (row: AnalysisRow, field: string) => getValue(row, modelFieldName(dataset, field, String(aliases[field] ?? field), name => Object.hasOwn(row, name)));
    const projectArrays = dimensionKeys.length > 0 && (mapped.length > 0 || configured && fields.some(field => dimensionIndex(field) >= 0));
    const cells: unknown[][] = input.map((row, index) => Array.isArray(row) ? projectArrays ? fields.map(field => row[dimensionIndex(field)]) : [...row] : resolved.map(column => value(projected.rows[index], column.key)));
    return { columns: resolved, dimensionMetadata, cells, rows: cells.map((row, index) => ({ ...(Array.isArray(input[index]) ? {} : projected.rows[index]), ...Object.fromEntries(resolved.flatMap((column, columnIndex) => basic && ['selection', 'expand'].includes(String(dimensionMetadata[columnIndex].type)) ? [] : [[column.key, row[columnIndex]]])) })), sourceRecords: projected.rows, sourceIndices: projected.sourceIndices, header, headerCount: projected.headerCount };
}
export function rankRows(component: ScreenComponent) {
    const request = record(component.request), config = Number(request.requestDataType) === 3 && !isPausedTableSample(component) ? record(request.dataModelConfig) : {}, mapping = record(config.encodeMapping), aliases = record(config.fieldAliasMap);
    const field = (row: AnalysisRow, name: string) => { const key = names(mapping[name])[0] || name; return row[modelFieldName(component.option.dataset, key, String(aliases[key] ?? key), alias => Object.hasOwn(row, alias))]; };
    const data = tableData(component), rows = data.rows.map((row, index) => { const value = field(row, 'value'); return { row: { ...row, name: field(row, 'name'), value, originalIndex: data.sourceIndices[index] }, numeric: analysisNumeric(value) }; });
    if (component.option.sort) rows.sort((a, b) => a.numeric === null ? b.numeric === null ? 0 : 1 : b.numeric === null ? -1 : b.numeric - a.numeric);
    let minimum = Infinity, maximum = -Infinity;
    for (const item of rows) if (item.numeric !== null) { minimum = Math.min(minimum, item.numeric); maximum = Math.max(maximum, item.numeric); }
    const scale = minimum === Infinity ? 0 : Math.max(Math.abs(minimum), Math.abs(maximum)), baseline = scale ? Math.abs(minimum) / scale : 0, total = scale ? maximum / scale + baseline : 0;
    return rows.map(({ row, numeric }, index) => ({ ...row, ranking: index + 1, percent: numeric === null ? null : total ? Math.max(0, Math.min(100, (numeric / scale + baseline) / total * 100)) : 0 }));
}
export function conditionalRule(value: unknown, column: number, rules: CellConditionalRule[]) {
    for (const rule of rules) {
        if (!rule.enabled || rule.column !== column) continue;
        const parsed = typeof value === 'string' ? parseFloat(value) : typeof value === 'number' ? value : NaN, numeric = Number.isFinite(parsed) ? parsed : null;
        const matches = rule.operator === 'contains' ? String(value).includes(String(rule.value)) : rule.operator === 'eq' ? String(value) === String(rule.value) : rule.operator === 'neq' ? String(value) !== String(rule.value) : numeric !== null && (rule.operator === 'gte' ? numeric >= Number(rule.value) : rule.operator === 'gt' ? numeric > Number(rule.value) : rule.operator === 'lte' ? numeric <= Number(rule.value) : numeric < Number(rule.value));
        if (matches) return rule;
    }
    return null;
}
export const tableText = (value: unknown) => value === null || value === undefined ? '—' : typeof value === 'object' ? JSON.stringify(value) : String(value);
export const background = (color: string, image: string) => image ? `url(${JSON.stringify(image)}) center/cover no-repeat` : color;
export function recordColumns(value: unknown): DataRecord[] { return (Array.isArray(value) ? value : []).map(record).filter(column => column.field && column.visible !== false); }
