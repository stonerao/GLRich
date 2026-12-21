import { record, type DataRecord } from '@w3d/screen-core';

export const dynamicCloudDefaults = { animationType: 'sphere', animationSpeed: 500, minFontSize: 12, maxFontSize: 40, displayCount: 20, showTooltip: true, fontWeight: 'normal', fontFamily: 'Microsoft YaHei' };
export function dynamicCloudPalette(option: DataRecord, themeColors: unknown): unknown[] {
    const auxiliary = record(record(option.mixed25D).colors).auxiliary;
    if (Array.isArray(auxiliary) && auxiliary.length) return auxiliary;
    if (Array.isArray(themeColors) && themeColors.length) return themeColors;
    if (Array.isArray(option.colors) && option.colors.length) return option.colors;
    return ['#5470c6', '#91cc75', '#fac858', '#ee6666', '#73c0de'];
}
export function readDynamicCloudControls(option: DataRecord): DataRecord {
    return Object.fromEntries(Object.entries(dynamicCloudDefaults).map(([key, fallback]) => [key, key === 'showTooltip' ? option[key] !== false : option[key] || fallback]));
}
export function setDynamicCloudControl(option: DataRecord, field: string, value: unknown) {
    if (value === null && ['minFontSize', 'maxFontSize', 'displayCount'].includes(field)) return;
    option[field] = value;
}
