import type { DataRecord } from '@w3d/screen-core';
import { chartAxisTabs, originalChartHosts } from './axisTabs';

const hiddenBasic = new Set(['CapsuleChart', 'Dial']);
const forcedSeries = new Set(['Area25D', 'Bar25D', 'Bar3D', 'Mixed25D', 'LineGradientSingle', 'DynamicWordCloud', 'Surface3D', 'Pie25D', 'CapsuleChart', 'Waterfall', 'PieCircle', 'TriangleBar']);
const forcedLegend = new Set(['Area25D', 'Bar25D', 'Mixed25D', 'LineGradientSingle', 'Waterfall']);
const hiddenLegend = new Set(['Bar3D', 'CapsuleChart', 'Dial', 'DynamicWordCloud', 'Surface3D', 'TreeMap', 'WaterPolo', 'Pie25D', 'PieCircle']);
const forcedGrid = new Set(['Area25D', 'Bar25D', 'Mixed25D', 'LineGradientSingle', 'KLine']);
const hiddenGrid = new Set(['Bar3D', 'CapsuleChart', 'Dial', 'DynamicWordCloud', 'Funnel', 'Radar', 'Surface3D', 'TreeMap', 'WaterPolo', 'Pie25D', 'PieCircle', 'PieCommon', 'RingGroup']);
const hiddenTooltip = new Set(['Area25D', 'Bar25D', 'CapsuleChart', 'Dial', 'Mixed25D', 'LineGradientSingle', 'Waterfall', 'KLine', 'WaterPolo', 'Pie25D', 'BubbleCommon']);
const hiddenTitle = new Set([...hiddenTooltip, 'Bar3D', 'Surface3D']);

export function originalHostTabs(componentKey: string, option: DataRecord, keepEmptySeries = false): { key: string; label: string }[] | undefined {
    if (!originalChartHosts.has(componentKey)) return undefined;
    const hasSeries = Array.isArray(option.series) ? option.series.length > 0 : Boolean(option.series);
    const series = forcedSeries.has(componentKey) || componentKey !== 'RingGroup' && (keepEmptySeries || hasSeries);
    const legend = forcedLegend.has(componentKey) || !hiddenLegend.has(componentKey) && option.legend !== undefined;
    const grid = forcedGrid.has(componentKey) || !hiddenGrid.has(componentKey) && option.grid !== undefined;
    return [
        ...!hiddenBasic.has(componentKey) ? [{ key: 'basic', label: '基础' }] : [],
        ...series ? [{ key: 'series', label: '度量' }] : [],
        ...legend ? [{ key: 'legend', label: '图例' }] : [],
        ...chartAxisTabs(componentKey, option),
        ...grid ? [{ key: 'grid', label: '内边距' }] : [],
        ...!hiddenTooltip.has(componentKey) ? [{ key: 'tooltip', label: '提示框' }] : [],
        ...!hiddenTitle.has(componentKey) ? [{ key: 'title', label: '标题' }] : []
    ];
}
