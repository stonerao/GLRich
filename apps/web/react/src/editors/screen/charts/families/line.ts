import { record, type DataRecord, type ScreenComponent } from '@w3d/screen-core';
import { cloneRuntime } from '../../runtime/scripts/clone';
import { automaticDatasetDimensions, hasIndependentSeriesSource } from '../settings/series-source';

export const lineSeries = {
    type: 'line', smooth: false, symbolSize: 5,
    label: { show: true, position: 'top', color: '#fff', fontSize: 12 },
    itemStyle: { color: null, borderRadius: 0 }, lineStyle: { type: 'solid', width: 3, color: null }
};

export function syncLegacyLineSeries(component: ScreenComponent, option: DataRecord) {
    const mode = Number(record(component.request).requestDataType ?? 0), dimensions = automaticDatasetDimensions(option.dataset, [1, 2, 4].includes(mode));
    if ((component.key || component.chartConfig?.key) !== 'LineCommon' || component.option.comparisonMode === 'period' || mode === 3 || !Array.isArray(dimensions)) return;
    const series = Array.isArray(option.series) ? option.series : option.series ? [option.series] : [];
    if (series.some(item => hasIndependentSeriesSource(item) || record(item).type && record(item).type !== 'line')) return;
    option.series = dimensions.slice(1).map((_, index) => series[index] || cloneRuntime(lineSeries));
}
