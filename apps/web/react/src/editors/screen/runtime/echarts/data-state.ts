import { record, type DataRecord } from '@w3d/screen-core';
import { zeroFlowNoticeId } from './hybrids';
import { datasetRows } from '../../data/rows';

function coordinateValue(row: unknown, dimension: unknown, dimensions: unknown[], fallback: number) {
    const index = typeof dimension === 'number' ? dimension : dimensions.findIndex(item => item === dimension || record(item).name === dimension);
    if (Array.isArray(row)) return row[index];
    const name = typeof dimension === 'number' ? dimensions[dimension] : dimension;
    const key = typeof name === 'string' ? name : record(name).name || Object.keys(record(row))[index >= 0 ? index : fallback];
    return record(row)[String(key)];
}

export function chartHasData(option: DataRecord): boolean {
    if (option.__missingValue === true) return false;
    const graphics = Array.isArray(option.graphic) ? option.graphic : [option.graphic];
    if (graphics.some(item => typeof record(item).id === 'string' && String(record(item).id).startsWith(zeroFlowNoticeId))) return true;
    const series = Array.isArray(option.series) ? option.series : [option.series];
    const numeric = (value: unknown): boolean => typeof value === 'number' ? Number.isFinite(value) : typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value));
    if (series.some(item => record(item).type === 'graph')) return series.some(item => record(item).type === 'graph' && Array.isArray(record(item).data) && (record(item).data as unknown[]).length > 0);
    if (series.some(item => record(item).type === 'sankey')) return series.some(item => record(item).type === 'sankey' && Array.isArray(record(item).links) && (record(item).links as unknown[]).some(link => numeric(record(link).value)));
    if (series.some(item => record(item).type === 'heatmap')) return series.some(item => record(item).type === 'heatmap' && Array.isArray(record(item).data) && (record(item).data as unknown[]).some(cell => { const value = Array.isArray(cell) ? cell : record(cell).value; return Array.isArray(value) && numeric(value[2]); }));
    const datasets = Array.isArray(option.dataset) ? option.dataset : [option.dataset];
    if (series.length && series.every(item => ['scatter', 'effectScatter'].includes(String(record(item).type)))) return series.some(item => {
        const value = record(item), dataset = record(datasets[Number(value.datasetIndex || 0)]), dimensions = Array.isArray(dataset.dimensions) ? dataset.dimensions : [];
        const source = Array.isArray(value.data) ? value.data : Array.isArray(dataset.source) ? dataset.source : [];
        return source.some(entry => {
            const row = record(entry).value ?? entry;
            return ['x', 'y'].every((axis, index) => {
                const encoded = record(value.encode)[axis], dimension = Array.isArray(encoded) ? encoded[0] : encoded ?? index;
                const coordinate = coordinateValue(row, dimension, dimensions, index);
                const axes = Array.isArray(option[axis + 'Axis']) ? option[axis + 'Axis'] as unknown[] : [option[axis + 'Axis']];
                const type = record(axes[Number(value[axis + 'AxisIndex'] || 0)]).type;
                return type === 'category' ? coordinate !== null && coordinate !== undefined : type === 'time' && typeof coordinate === 'string' ? Number.isFinite(Date.parse(coordinate)) : numeric(coordinate);
            });
        });
    });
    const entryHasData = (value: unknown): boolean => numeric(value) || (Array.isArray(value) ? value.some(numeric) :
        Array.isArray(record(value).value) ? (record(value).value as unknown[]).some(numeric) : numeric(record(value).value) ||
        Array.isArray(record(value).children) && (record(value).children as unknown[]).some(entryHasData));
    const shapes = new Map<DataRecord, ReturnType<typeof datasetRows>>();
    const shape = (dataset: DataRecord) => {
        let value = shapes.get(dataset);
        if (!value) { value = datasetRows(dataset); shapes.set(dataset, value); }
        return value;
    };
    const unencoded = (dataset: DataRecord) => {
        const { rows, dimensions } = shape(dataset), fields = dimensions.slice(dimensions.length > 1 ? 1 : 0);
        return rows.some(row => fields.some(field => numeric(row[field])));
    };
    return series.map(record).some(item => {
        const dataset = record(item.datasetId !== undefined ? datasets.find(value => record(value).id === item.datasetId) : datasets[Number(item.datasetIndex ?? 0)]);
        const axis = (name: 'x' | 'y') => record(Array.isArray(option[name + 'Axis']) ? (option[name + 'Axis'] as unknown[])[Number(item[name + 'AxisIndex'] ?? 0)] : option[name + 'Axis']);
        const xAxis = axis('x'), yAxis = axis('y'), metricAxis = yAxis.type === 'category' && xAxis.type !== 'category' ? 'x' : 'y';
        const encode = record(item.encode), mapped = ['pie', 'funnel', 'treemap'].includes(String(item.type)) ? encode.value : encode[metricAxis];
        const dimension = Array.isArray(mapped) ? mapped[0] : mapped;
        const type = metricAxis === 'x' ? xAxis.type : yAxis.type;
        const metric = (value: unknown) => numeric(value) || type === 'time' && typeof value === 'string' && Number.isFinite(Date.parse(value));
        if (Array.isArray(item.data)) {
            if (typeof dimension !== 'string' && typeof dimension !== 'number') return item.data.some(entryHasData);
            const dimensions = Array.isArray(item.dimensions) ? item.dimensions : Array.isArray(dataset.dimensions) ? dataset.dimensions : [];
            return item.data.some(entry => {
                const value = record(entry).value ?? entry;
                return value !== null && typeof value === 'object' ? metric(coordinateValue(value, dimension, dimensions, 0)) : metric(value);
            });
        }
        if (!Array.isArray(dataset.source)) {
            return dataset.transform !== undefined || dataset.fromDatasetIndex !== undefined || dataset.fromDatasetId !== undefined ? datasets.some(value => unencoded(record(value))) : false;
        }
        if (item.seriesLayoutBy === 'row') {
            const source = dataset.source as unknown[];
            if (typeof dimension !== 'string' && typeof dimension !== 'number') return source.some(row => Array.isArray(row) && row.slice(row.length > 1 ? 1 : 0).some(metric));
            const declared = Array.isArray(dataset.dimensions) ? dataset.dimensions : [];
            const index = typeof dimension === 'number' ? dimension : declared.length ? declared.findIndex(value => (typeof value === 'string' ? value : record(value).name) === dimension) : source.findIndex(row => Array.isArray(row) && row[0] === dimension);
            const row = source[index]; if (!Array.isArray(row)) return false;
            const first = source.slice(0, 10).map(value => Array.isArray(value) ? value[0] : undefined).filter(value => value !== null && value !== undefined && value !== '-');
            const header = dataset.sourceHeader, offset = typeof header === 'number' ? Math.max(0, Math.floor(header)) : header === true ? 1 : header === false ? 0 : first.length && first.every(value => typeof value === 'string') ? 1 : 0;
            return row.slice(offset).some(metric);
        }
        if (typeof dimension !== 'string' && typeof dimension !== 'number') return unencoded(dataset);
        const { rows, dimensions } = shape(dataset), field = typeof dimension === 'number' ? dimensions[dimension] : dimension;
        return rows.some(row => metric(row[field]));
    });
}
