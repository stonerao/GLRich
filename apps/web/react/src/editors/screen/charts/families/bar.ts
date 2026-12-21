import { record, type DataRecord, type ScreenComponent } from '@w3d/screen-core';
import { automaticDatasetDimensions, hasIndependentSeriesSource } from '../settings/series-source';

type BarKey = 'BarCommon' | 'BarCrossrange' | 'BarStacked';

export function barSeriesTemplate(key: BarKey): DataRecord {
    const horizontal = key === 'BarCrossrange', stacked = key === 'BarStacked';
    return { type: 'bar', barWidth: horizontal ? null : 15, ...(stacked ? { stack: 'total' } : {}),
        label: { show: true, position: horizontal ? 'right' : stacked ? 'inside' : 'top', color: '#ffffff', fontSize: 12 },
        itemStyle: { color: null, borderRadius: key === 'BarCommon' ? 2 : 0 } };
}

export function syncRemoteBarSeries(component: ScreenComponent, option: DataRecord) {
    const key = component.key || component.chartConfig?.key, mode = Number(record(component.request).requestDataType ?? 0);
    if (!['BarCommon', 'BarCrossrange', 'BarStacked'].includes(String(key)) || ![1, 2, 4].includes(mode)) return;
    const dimensions = automaticDatasetDimensions(option.dataset, true);
    if (!Array.isArray(dimensions) || dimensions.length < 2) return;
    const series = (Array.isArray(option.series) ? option.series : option.series ? [option.series] : []).map(record);
    if (series.some(item => hasIndependentSeriesSource(item) || item.type && item.type !== 'bar')) return;
    option.series = Array.from({ length: dimensions.length - 1 }, (_, index) => series[index] || barSeriesTemplate(key as BarKey));
}
