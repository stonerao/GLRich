import { record, type DataRecord } from '@w3d/screen-core';
import { readPath, writePath, type FieldPath } from '../schema';
import { legendLineIcon } from '../../runtime/echarts/legend';

export { legendLineIcon } from '../../runtime/echarts/legend';
export function readLegendConfig(value: unknown): DataRecord {
    const legend = { ...record(value) };
    if (legend.itemWidth === undefined) legend.itemWidth = 25;
    if (legend.itemHeight === undefined) legend.itemHeight = 14;
    if (!legend.textStyle) legend.textStyle = { color: '#ffffff', fontSize: 12 };
    return legend;
}
export function autoLegendData(option: DataRecord): DataRecord[] {
    const dimensions = record(option.dataset).dimensions;
    return (Array.isArray(option.series) ? option.series : option.series ? [option.series] : []).map((value, index) => {
        const series = record(value), dimension = Array.isArray(dimensions) ? dimensions[index + 1] : undefined;
        return { name: series.name || record(dimension).name || dimension || '系列' + (index + 1), icon: series.type === 'line' ? legendLineIcon : 'rect' };
    });
}
export function isAutoLegend(legend: DataRecord, option: DataRecord) {
    const data = legend.data, expected = autoLegendData(option);
    return Array.isArray(data) && data.length > 0 && data.length === expected.length && expected.every((row, index) => record(data[index]).name === row.name && record(data[index]).icon === row.icon);
}
export function legendIconMode(legend: DataRecord, option: DataRecord): string {
    return isAutoLegend(legend, option) ? 'auto' : legend.icon === legendLineIcon ? 'line' : String(legend.icon || 'auto');
}
export function setLegendIcon(option: DataRecord, prefix: FieldPath, mode: string) {
    const legend = { ...record(readPath(option, prefix)) };
    legend.icon = mode === 'auto' ? undefined : mode === 'line' ? legendLineIcon : mode;
    legend.data = mode === 'auto' ? autoLegendData(option) : undefined;
    writePath(option, prefix, legend);
    for (const value of Array.isArray(option.series) ? option.series : option.series ? [option.series] : []) if (record(value).type === 'line') record(value).symbol = mode === 'auto' || mode === 'line' ? 'circle' : mode;
    const tooltips = Array.isArray(option.tooltip) ? option.tooltip : [option.tooltip];
    for (const value of tooltips) if (typeof record(value).formatter === 'function') delete record(value).formatter;
}
export function refreshAutoLegends(next: DataRecord, before: DataRecord) {
    const legends = Array.isArray(next.legend) ? next.legend : next.legend ? [next.legend] : [];
    const previous = Array.isArray(before.legend) ? before.legend : [before.legend];
    for (const [index, value] of legends.entries()) if (isAutoLegend(record(previous[index]), before) && isAutoLegend(record(value), before)) {
        const data = record(value).data as unknown[];
        record(value).data = autoLegendData(next).map((row, at) => ({ ...record(data[at]), ...row }));
    }
}
