import { record, type DataRecord } from '@w3d/screen-core';

const verticalThresholds = new Set(['BarCommon', 'BarStacked', 'BarLine', 'LineCommon', 'LineGradientSingle', 'Waterfall']);

export function defaultThresholdAxis(componentKey: string, option: DataRecord): 'x' | 'y' {
    if (componentKey === 'BarCrossrange') return 'x';
    if (componentKey === 'BarComparative') return option.direction === 'horizontal' ? 'x' : 'y';
    if (verticalThresholds.has(componentKey)) return 'y';
    const xAxis = record(Array.isArray(option.xAxis) ? option.xAxis[0] : option.xAxis);
    return xAxis.type === 'value' ? 'x' : 'y';
}
