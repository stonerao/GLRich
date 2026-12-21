import { analysisNumeric, record, type DataRecord, type ScreenComponent } from '@w3d/screen-core';
import { modelChannels } from '../../data/model/binding';
import { modelFieldName } from '../../data/model/field-names';
import { datasetRows } from '../../data/rows';
import { visualDataMapping } from '../../data/access/fixed';

export const numberOf = analysisNumeric;
export const list = (value: unknown): DataRecord[] => (Array.isArray(value) ? value : value ? [value] : []).map(record);
export const display = (value: unknown) => value === null || value === undefined ? '—' : String(value);
export const escapeHtml = (value: unknown) => display(value).replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]!);
const fields = (value: unknown): string[] => (Array.isArray(value) ? value : [value]).filter((item): item is string => typeof item === 'string' && Boolean(item));

export function chartData(component: ScreenComponent, dataset: unknown = component.option.dataset, origins?: WeakMap<object, number>) {
    const mapping = visualDataMapping(component.request), config = mapping ?? record(record(component.request).dataModelConfig), channels = modelChannels(config), aliases = record(config.fieldAliasMap);
    const { rows, dimensions, sourceIndices } = datasetRows(dataset, Boolean(mapping)), source = Array.isArray(dataset) ? dataset : record(dataset).source;
    const originalIndices = origins && Array.isArray(source) ? sourceIndices.map(index => { const row = source[index]; return row && typeof row === 'object' ? origins.get(row) ?? index : index; }) : sourceIndices;
    const channel = (name: string, fallback: number | string) => fields(channels[name])[0] || (typeof fallback === 'number' ? dimensions[fallback] : fallback) || '';
    const key = (row: DataRecord, field: string) => modelFieldName(dataset, field, String(aliases[field] ?? field), name => Object.hasOwn(row, name));
    const value = (row: DataRecord, field: string) => row[key(row, field)];
    return { rows, dimensions, sourceIndices: originalIndices, channels, channel, key, value, label: (field: string) => String(aliases[field] ?? field) };
}

export function scalarCell(component: ScreenComponent): { value: number | null; path: (string | number)[] | null; requestDependent: boolean } {
    const dataset = component.option.dataset;
    if (dataset === null || dataset === undefined || typeof dataset !== 'object') return { value: numberOf(dataset), path: ['dataset'], requestDependent: false };
    const data = chartData(component), row = data.rows[0] || record(dataset), mapped = fields(data.channels.value)[0];
    const source = Array.isArray(dataset) ? dataset : record(dataset).source, index = data.sourceIndices[0] ?? -1;
    const pieCircle = (component.key || component.chartConfig?.key) === 'PieCircle';
    if (!mapped && pieCircle && Array.isArray(dataset)) {
        const position = dataset.findIndex(item => typeof item === 'number' && Number.isFinite(item));
        if (position >= 0) return { value: dataset[position] as number, path: ['dataset', position], requestDependent: false };
    }
    if (!mapped && Array.isArray(source) && source.length) {
        const value = numberOf(source[0]);
        if (value !== null) return { value, path: Array.isArray(dataset) ? ['dataset', 0] : ['dataset', 'source', 0], requestDependent: false };
    }
    const prefix: (string | number)[] = index >= 0 ? Array.isArray(dataset) ? ['dataset', index] : ['dataset', 'source', index] : ['dataset'];
    const path = (key: string) => {
        if (!Array.isArray(source) || !Array.isArray(source[index])) return [...prefix, key];
        const column = data.dimensions.indexOf(key);
        return column < 0 ? null : [...prefix, column];
    };
    if (mapped) {
        const key = data.key(row, mapped);
        return { value: numberOf(data.value(row, mapped)), path: index >= 0 || Object.hasOwn(row, key) ? path(key) : null, requestDependent: true };
    }
    for (const key of ['value', 'data', 'val', 'num', ...data.dimensions]) if (Object.hasOwn(row, key)) {
        const value = numberOf(row[key]); if (value !== null) return { value, path: path(key), requestDependent: false };
    }
    if (pieCircle && !Array.isArray(source)) {
        const values = Object.entries(record(dataset)).filter(([, value]) => typeof value === 'number' && Number.isFinite(value));
        const entry = values.find(([, value]) => value !== 0) || values[0];
        if (entry) return { value: entry[1] as number, path: ['dataset', entry[0]], requestDependent: false };
    }
    return { value: null, path: null, requestDependent: false };
}

export function scalarValue(component: ScreenComponent): number | null {
    return scalarCell(component).value;
}

export function namedValues(component: ScreenComponent) {
    const data = chartData(component);
    let name = data.channel('name', data.channel('itemName', data.channel('x', 0))), value = data.channel('value', data.channel('y', 1));
    if (!Object.keys(data.channels).some(key => fields(data.channels[key]).length) && typeof data.value(data.rows[0] || {}, name) === 'number' && typeof data.value(data.rows[0] || {}, value) === 'string') [name, value] = [value, name];
    return data.rows.map((row, index) => ({ name: data.value(row, name), value: numberOf(data.value(row, value)), rawValue: data.value(row, value), row, dataIndex: data.sourceIndices[index] }));
}
