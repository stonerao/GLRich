import { record, type DataRecord } from '@w3d/screen-core';

const forcedAxes = new Set(['Area25D', 'Bar25D', 'Mixed25D', 'LineGradientSingle']);
const hiddenAxes = new Set(['Bar3D', 'CapsuleChart', 'Dial', 'DynamicWordCloud', 'Funnel', 'KLine', 'Radar', 'Surface3D', 'TreeMap', 'WaterPolo', 'Pie25D', 'PieCircle', 'PieCommon', 'RingGroup']);
const detectedAxes = new Set(['BarCommon', 'BarComparative', 'BarCrossrange', 'BarStacked', 'BarLine', 'TriangleBar', 'Waterfall', 'LineCommon', 'BubbleCommon']);
const rightAxisHosts = new Set(['Mixed25D', 'LineGradientSingle', 'BarLine', 'Bar3D', 'Surface3D', 'RingGroup']);
export const originalChartHosts = new Set([...forcedAxes, ...hiddenAxes, ...detectedAxes]);

export interface ChartAxisTab {
    key: string;
    label: string;
    name: 'xAxis' | 'yAxis';
    axisIndex?: number;
}

export function chartAxisTabs(componentKey: string, option: DataRecord): ChartAxisTab[] {
    const originalHost = originalChartHosts.has(componentKey);
    const showAxis = (name: 'xAxis' | 'yAxis') => forcedAxes.has(componentKey) || !hiddenAxes.has(componentKey) && option[name] !== undefined;
    const series = Array.isArray(option.series) ? option.series : option.series ? [option.series] : [];
    const hasRight = Array.isArray(option.yAxis) && option.yAxis.length >= 2 && series.some(item => record(item).yAxisIndex === 1);
    return [
        ...showAxis('xAxis') ? [{ key: 'xAxis', label: 'X 轴', name: 'xAxis' as const }] : [],
        ...showAxis('yAxis') ? [{ key: 'yAxis', label: originalHost && hasRight ? 'Y 轴左' : 'Y 轴', name: 'yAxis' as const, axisIndex: originalHost ? 0 : undefined }] : [],
        ...originalHost && rightAxisHosts.has(componentKey) && hasRight ? [{ key: 'yAxisRight', label: 'Y 轴右', name: 'yAxis' as const, axisIndex: 1 }] : []
    ];
}
