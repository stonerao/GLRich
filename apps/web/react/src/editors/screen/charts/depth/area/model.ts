import { record, type DataRecord, type ScreenComponent } from '@w3d/screen-core';
import { chartData } from '../../standard/data';

export const areaPalette = ['#4a90d9', '#52c41a', '#fadb14', '#ff4d4f', '#36cfc9', '#b37feb', '#4096ff', '#73d13d'];
export const areaTooltipDefaults = { show: true, backgroundColor: 'rgba(0, 0, 0, 0.85)', borderWidth: 1, borderColor: '#000000', padding: 8, textColor: '#ffffff', fontSize: 12, valueSuffix: '' };
export const areaBasicDefaults = { depth: 8, angle: 60, lineWidth: 2, smooth: true };
export const areaDimensionDefaults = { lineWidth: 2, showArea: true, areaOpacity: 0.5, showPoint: true, pointSize: 6, pointColor: '#4a90d9', pointStyle: 'circle', smooth: true };

export function readAreaBasic(value: unknown) {
    const stored = record(value), area = { ...stored }, tooltip = { ...record(stored.tooltip) };
    for (const [key, fallback] of Object.entries(areaBasicDefaults)) if (area[key] === undefined) area[key] = fallback;
    for (const [key, fallback] of Object.entries(areaTooltipDefaults)) if (tooltip[key] === undefined) tooltip[key] = fallback;
    return { ...area, tooltip };
}
export function areaDimensions(component: ScreenComponent) {
    const data = chartData(component);
    return data.dimensions.slice(1).map((field, index) => ({ field, index, name: data.label(field) }));
}
export function readAreaDimension(value: unknown, field: string, index: number, palette: unknown): DataRecord {
    const colors = Array.isArray(palette) ? palette : areaPalette, style = { ...record(value) };
    const defaults = { ...areaDimensionDefaults, pointColor: colors[index % colors.length], name: field };
    for (const [key, fallback] of Object.entries(defaults)) if (style[key] === undefined) style[key] = fallback;
    return style;
}
export function materializeAreaDimension(option: DataRecord, index: number, field: string) {
    const area = record(option.area25D), series = Array.isArray(area.series) ? [...area.series] : [];
    series[index] = readAreaDimension(series[index], field, index, area.colors);
    option.area25D = { ...area, series };
}
export function areaBasicExtensions(value: unknown) {
    const stored = record(value), extra = { ...stored };
    for (const key of [...Object.keys(areaBasicDefaults), 'colors', 'series', 'tooltip']) delete extra[key];
    const tooltip = Object.fromEntries(Object.entries(record(stored.tooltip)).filter(([key]) => !Object.hasOwn(areaTooltipDefaults, key)));
    if (Object.keys(tooltip).length) extra.tooltip = tooltip;
    const series = (Array.isArray(stored.series) ? stored.series : []).map(entry => Object.fromEntries(Object.entries(record(entry)).filter(([key]) => !Object.hasOwn(areaDimensionDefaults, key))));
    if (series.some(entry => Object.keys(entry).length)) extra.series = series;
    return extra;
}
