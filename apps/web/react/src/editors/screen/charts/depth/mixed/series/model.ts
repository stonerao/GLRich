import { record, type DataRecord } from '@w3d/screen-core';

export const mixedSeriesStyleDefaults = {
    barWidth: 20, barDepth: 15, borderType: 'solid', borderWidth: 0, borderColor: '#333333',
    lineWidth: 2, symbol: 'circle', symbolSize: 6, showArea: false,
    showLabel: false, labelColor: '#ffffff', labelFontSize: 12, labelFontWeight: 'normal', labelPosition: 'top',
    showThreshold: false, thresholdValue: 0, thresholdColor: '#ff4d4f',
    showParticle: false, particleStyle: 'circle', particleColor: '#ffff00', particleSize: 3, particleMinSpeed: 0.5, particleMaxSpeed: 2,
    valueSuffix: ''
};
export function readMixedSeriesStyle(value: unknown): DataRecord {
    return value ? { ...record(value) } : { ...mixedSeriesStyleDefaults };
}
export function prepareMixedSeriesStyle(option: DataRecord, index: number) {
    const series = option.series as DataRecord[], item = series[index];
    if (!item.seriesStyle) item.seriesStyle = { ...mixedSeriesStyleDefaults };
}
export function applyMixedUnit(option: DataRecord, index: number) {
    const series = option.series as DataRecord[];
    prepareMixedSeriesStyle(option, index);
    const suffix = record(series[index].seriesStyle).valueSuffix || '';
    series.forEach((item, index) => {
        prepareMixedSeriesStyle(option, index);
        item.seriesStyle = { ...record(item.seriesStyle), valueSuffix: suffix };
    });
}
export function mixedSeriesExtensions(value: unknown) {
    return (Array.isArray(value) ? value : []).map(entry => {
        const item = { ...record(entry) };
        delete item.type; delete item.yAxisIndex;
        const style = Object.fromEntries(Object.entries(record(item.seriesStyle)).filter(([key]) => !Object.hasOwn(mixedSeriesStyleDefaults, key)));
        if (Object.keys(style).length) item.seriesStyle = style;
        else delete item.seriesStyle;
        return item;
    });
}
