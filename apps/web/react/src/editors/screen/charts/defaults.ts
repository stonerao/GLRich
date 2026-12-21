import globalTheme from '../runtime/echarts/global-theme.json';
import { mergeChartValues } from '../runtime/echarts/values';
import barCommonData from './data/BarCommon.json';
import barCrossrangeData from './data/BarCrossrange.json';
import barStackedData from './data/BarStacked.json';
import type { DataRecord } from '@w3d/screen-core';
import { barSeriesTemplate } from './families/bar';

export function barDefaults(key: 'BarCommon' | 'BarCrossrange' | 'BarStacked'): DataRecord {
    const horizontal = key === 'BarCrossrange', stacked = key === 'BarStacked';
    const dataset = { BarCommon: barCommonData, BarCrossrange: barCrossrangeData, BarStacked: barStackedData }[key];
    const series = barSeriesTemplate(key);
    return mergeChartValues({ legend: globalTheme.legend, grid: globalTheme.grid, xAxis: globalTheme.xAxis, yAxis: globalTheme.yAxis }, {
        backgroundColor: 'rgba(0,0,0,0)', tooltip: { show: true, trigger: 'axis', axisPointer: { show: true, type: 'shadow' } },
        xAxis: { show: true, type: horizontal ? 'value' : 'category' }, yAxis: { show: true, type: horizontal ? 'category' : 'value' },
        dataset, series: Array.from({ length: dataset.dimensions.length - 1 }, () => structuredClone(series)),
        ...(stacked ? { mixed25D: { topN: 0, colors: { selected: '#1890ff', text: '#bcd3eb', line: '#666666', auxiliary: ['#5470c6', '#91cc75', '#fac858', '#ee6666', '#73c0de', '#3ba272', '#fc8452', '#9a60b4'] } } } : {})
    }) as DataRecord;
}
