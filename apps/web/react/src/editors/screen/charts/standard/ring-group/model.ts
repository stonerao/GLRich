import { record, type DataRecord } from '@w3d/screen-core';

export const ringGroupDefaults = {
    colors: ['#5470c6', '#91cc75', '#fac858', '#ee6666', '#73c0de', '#3ba272', '#fc8452', '#9a60b4'],
    backgroundColor: 'rgba(200,200,200,0.3)', showBackground: true,
    innerRadius: 60, outerRadius: 80, startAngle: 90, clockwise: true, centerX: 50, centerY: 45,
    showLabel: true, showName: true, showValue: true, showPercent: true,
    labelFontSize: 14, valueFontSize: 18, labelColor: '#ffffff', valueColor: '#ffffff', percentColor: '', percentDecimals: 1
};

export function readRingGroupConfig(option: DataRecord): DataRecord {
    return { ...structuredClone(ringGroupDefaults), ...structuredClone(record(option.ringGroup)) };
}

export function ringGroupPalette(option: DataRecord): unknown[] {
    const auxiliary = record(record(option.mixed25D).colors).auxiliary, colors = record(option.ringGroup).colors;
    return structuredClone(Array.isArray(auxiliary) && auxiliary.length ? auxiliary : Array.isArray(colors) && colors.length ? colors : ringGroupDefaults.colors);
}
