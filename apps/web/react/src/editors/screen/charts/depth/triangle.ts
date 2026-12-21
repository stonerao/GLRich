import { record, type DataRecord, type ScreenComponent } from '@w3d/screen-core';
import { format } from 'echarts/core';
import { chartData, display, list, numberOf } from '../standard/data';
import { datasetRows, isDatasetCollection } from '../../data/rows';
import { hasIndependentSeriesSource } from '../settings/series-source';
import { readTriangleSeries, readTriangleThreshold } from './triangle/model';
import { legendWithData } from '../../runtime/echarts/legend';

export function triangle(component: ScreenComponent, option: DataRecord, origins?: WeakMap<object, number>): DataRecord {
    const templates = list(option.series), dataset = record(option.dataset), independent = templates.some(hasIndependentSeriesSource) || isDatasetCollection(option.dataset) || dataset.transform !== undefined || dataset.fromDatasetIndex !== undefined || dataset.fromDatasetId !== undefined, data = chartData(component, option.dataset, origins), mapped = data.channels.y, category = data.channel('x', 0), metrics = (Array.isArray(mapped) ? mapped : [mapped]).filter((field): field is string => typeof field === 'string' && Boolean(field)), fields = metrics.length ? metrics : data.dimensions.slice(1);
    const source = Array.isArray(option.dataset) ? option.dataset : dataset.source;
    const sourceIndices = !independent && templates.some(item => typeof record(item.label).formatter === 'function') ? datasetRows(option.dataset, Number(record(component.request).requestDataType) === 3).sourceIndices : [];
    const series: DataRecord[] = independent ? templates.map(item => ({ ...item })) : fields.map((field, index) => {
        const template = readTriangleSeries(templates[index] || templates[0]), label = record(template.label), formatter = label.formatter;
        const mappedLabel = typeof formatter === 'function' ? { ...label, formatter: (input: unknown) => {
            const params = record(input), row = record(record(params.data).row), raw = Array.isArray(source) ? source[sourceIndices[Number(params.dataIndex)]] : row;
            const x = data.dimensions.indexOf(data.key(row, category)), y = data.dimensions.indexOf(data.key(row, field));
            return formatter({ ...params, data: raw, value: raw, dimensionNames: data.dimensions, encode: { ...record(params.encode), x: [x], y: [y] } });
        } } : typeof formatter === 'string' && formatter.includes('{@') ? { ...label, formatter: (input: unknown) => {
            const params = record(input), row = record(record(params.data).row);
            return format.formatTpl(formatter, { ...params, $vars: ['seriesName', 'name', 'value'] }).replace(/\{@([^}]+)\}/g, (_match, dimension: string) => {
                const column = /^\[\d+\]$/.test(dimension) ? data.dimensions[Number(dimension.slice(1, -1))] : dimension;
                const value = column ? data.value(row, column) : undefined;
                return value === null || value === undefined ? '' : String(value);
            });
        } } : label;
        return { ...template, type: 'pictorialBar', name: data.label(field), encode: undefined, label: mappedLabel, data: data.rows.map((row, index) => ({ name: display(data.value(row, category)), rawName: data.value(row, category), value: numberOf(data.value(row, field)), rawValue: data.value(row, field), row, originalIndex: data.sourceIndices[index] })) };
    });
    const threshold = readTriangleThreshold(option), lines = Array.isArray(threshold.lines) ? threshold.lines.map(record).filter(line => numberOf(line.value) !== null) : [];
    if (threshold.show && lines.length && series.length) Object.assign(series[series.length - 1], { markLine: { silent: true, label: { show: false }, symbol: ['none', 'none'], data: lines.map(line => ({ yAxis: line.value, lineStyle: { color: line.color || '#ff4d4f', type: line.type || 'solid', width: line.width ?? 2 } })) } });
    return independent ? { ...option, series } : { ...option, dataset: undefined, xAxis: { ...list(option.xAxis)[0], type: 'category', data: data.rows.map(row => display(data.value(row, category))) }, yAxis: { ...list(option.yAxis)[0], type: 'value' }, legend: legendWithData(option.legend, series.map(item => item.name), { sourceLegend: component.option.legend, sourceSeries: component.option.series, series }), series };
}
