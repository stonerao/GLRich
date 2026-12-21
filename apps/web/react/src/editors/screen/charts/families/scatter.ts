import { record, type DataRecord, type ScreenComponent } from '@w3d/screen-core';
import { cloneRuntime } from '../../runtime/scripts/clone';

export const scatterSeries = {
    type: 'scatter', emphasis: { focus: 'series' }, symbolSize: 12,
    markArea: { silent: true, itemStyle: { color: 'transparent', borderWidth: 1, borderType: 'dashed' },
        data: [[{ xAxis: 'min', yAxis: 'min' }, { xAxis: 'max', yAxis: 'max' }]] },
    markPoint: { symbol: 'pin', symbolSize: 50, data: [{ type: 'max', name: 'Max' }, { type: 'min', name: 'Min' }] }
};
export const bubbleSeries = { ...scatterSeries, encode: { x: 0, y: 1 }, symbolSize: 20, bubbleSizeRange: { min: 10, max: 100 } };

export function scatterDatasetSeries(component: ScreenComponent, option: DataRecord, bubble: boolean): DataRecord[] {
    const series = (Array.isArray(option.series) ? option.series : option.series ? [option.series] : []).map(record);
    const source = Number(record(component.request).requestDataType || 0), bound = record(component.variableBindings).dataset;
    if (!Array.isArray(option.dataset) || source === 3 || !(bound || source === 1 || source === 2) || series.length === option.dataset.length) return series;
    return option.dataset.map((_, index) => ({ ...cloneRuntime(series[index] || (bubble ? bubbleSeries : scatterSeries)), datasetIndex: index }));
}
