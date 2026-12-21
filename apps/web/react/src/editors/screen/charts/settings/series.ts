import { record, type DataRecord } from '@w3d/screen-core';
import { setAutomaticGradientColor } from '../families/gradient/colors';
import { hasIndependentSeriesSource } from './series-source';

export const seriesConfigKeys = new Set(['BarLine', 'BarCommon', 'BarStacked', 'BarCrossrange', 'BarComparative', 'LineCommon']);
export const pieSeriesKeys = new Set(['PieCommon', 'Pie25D', 'PieCircle']);
export const defaultSeriesLabel = { show: true, position: 'top', color: '#fff', fontSize: 12 };
export const defaultBarSeries = { type: 'bar', barWidth: 15, yAxisIndex: 0, label: defaultSeriesLabel, itemStyle: { color: null, borderRadius: 2 } };
export const defaultLineSeries = { type: 'line', symbol: 'circle', smooth: false, yAxisIndex: 1, label: defaultSeriesLabel, symbolSize: 5, itemStyle: { borderWidth: 1 }, lineStyle: { type: 'solid', width: 3, color: null } };

export function syncDatasetSeries(option: DataRecord, dimensions: unknown, previousCount: number, componentKey: string) {
    if (pieSeriesKeys.has(componentKey) || !Array.isArray(dimensions) || dimensions.length === previousCount || !Array.isArray(option.series)) return;
    const series = option.series;
    if ((!series.length && componentKey !== 'BarLine') || series.some(item => !['bar', 'line'].includes(String(record(item).type)) || hasIndependentSeriesSource(item))) return;
    const count = componentKey === 'BarLine' ? Math.max(0, dimensions.length - 1) : Math.max(1, dimensions.length - 1);
    option.series = Array.from({ length: count }, (_, index) => {
        if (series[index]) return series[index];
        const next = structuredClone(componentKey === 'BarLine' ? defaultBarSeries : series[series.length - 1]);
        if (Object.hasOwn(next, 'id')) next.id = crypto.randomUUID();
        delete next.name;
        if (componentKey === 'LineGradientSingle') setAutomaticGradientColor(record(next), index, option);
        return next;
    });
}
export function readSeriesConfig(key: string, value: unknown): DataRecord {
    const source = record(value);
    if (pieSeriesKeys.has(key)) return { ...source, type: 'pie' };
    if (!seriesConfigKeys.has(key) && key !== 'LineGradientSingle') return source;
    const series = { ...source };
    if (!series.label) series.label = { ...defaultSeriesLabel, position: key === 'BarCrossrange' ? 'right' : key === 'BarStacked' ? 'inside' : 'top' };
    if (series.type === 'line' || key === 'LineCommon' || key === 'LineGradientSingle') {
        if (!series.lineStyle) series.lineStyle = { ...defaultLineSeries.lineStyle };
    } else if (!series.itemStyle) series.itemStyle = { color: null, borderRadius: ['BarStacked', 'BarCrossrange'].includes(key) ? 0 : 2 };
    return series;
}

export function normalizePieSeriesOption(option: DataRecord, key: string): DataRecord {
    if (!pieSeriesKeys.has(key) || !option.series) return option;
    const series = Array.isArray(option.series) ? option.series.map(item => readSeriesConfig(key, item)) : readSeriesConfig(key, option.series);
    return { ...option, series };
}

export function assertPieSeriesCount(next: DataRecord, before: DataRecord, key: string) {
    if (!pieSeriesKeys.has(key)) return;
    const previousCount = Array.isArray(before.series) ? before.series.length : Number(Boolean(before.series));
    const series = Array.isArray(next.series) ? next.series : next.series == null ? [] : [next.series];
    if (series.length !== previousCount || series.some(item => !item || typeof item !== 'object' || Array.isArray(item))) {
        throw new Error('饼图只能修改现有系列，请保留原有系列数量。');
    }
}
export function switchMixedSeriesType(series: DataRecord, type: string) {
    const label = structuredClone(series.label || defaultSeriesLabel), yAxisIndex = series.yAxisIndex, smooth = series.smooth;
    const defaults = type === 'line' ? defaultLineSeries : defaultBarSeries;
    for (const [key, value] of Object.entries(defaults)) series[key] = value && typeof value === 'object' ? { ...record(series[key]), ...structuredClone(value) } : value;
    series.label = label;
    if (yAxisIndex !== undefined) series.yAxisIndex = yAxisIndex;
    if (type === 'line' && smooth !== undefined) series.smooth = smooth;
}
export function readGlobalBar(option: DataRecord, key: string) {
    const series = Array.isArray(option.series) ? option.series : option.series ? [option.series] : [];
    const first = series.map(record).find(item => key === 'BarLine' ? item.type !== 'line' : item.type === 'bar' || !item.type);
    return { width: first?.barWidth ?? (key === 'BarCrossrange' ? null : 15), gap: first?.barGap ?? '30%', visible: key !== 'LineCommon' && (key !== 'BarLine' || series.some(item => record(item).type !== 'line')) };
}
export function setGlobalBar(option: DataRecord, key: string, field: 'barWidth' | 'barGap', value: unknown) {
    const next = field === 'barWidth' ? key === 'BarCrossrange' ? value : value ?? 15 : value || '30%';
    for (const item of Array.isArray(option.series) ? option.series : option.series ? [option.series] : []) if (key !== 'BarLine' || record(item).type !== 'line') record(item)[field] = next;
}
export function applyComparativeDirection(option: DataRecord) {
    const horizontal = option.direction === 'horizontal';
    for (const name of ['xAxis', 'yAxis']) {
        const value = Array.isArray(option[name]) ? (option[name] as unknown[])[0] : option[name];
        const axis = { ...record(value), axisLabel: { ...record(record(value).axisLabel), margin: horizontal ? 0 : name === 'xAxis' ? 50 : 10, padding: horizontal ? 20 : 0 } };
        option[name] = Array.isArray(option[name]) ? [axis, ...(option[name] as unknown[]).slice(1)] : axis;
    }
    const series = Array.isArray(option.series) ? option.series : [];
    if (series.length > 1) for (const index of [0, 1]) record(series[index]).label = { ...record(record(series[index]).label), position: horizontal ? index ? 'left' : 'right' : index ? 'bottom' : 'top' };
}
