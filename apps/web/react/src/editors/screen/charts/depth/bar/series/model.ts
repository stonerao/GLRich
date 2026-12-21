import { record, type DataRecord, type ScreenComponent } from '@w3d/screen-core';
import { chartData } from '../../../standard/data';

export const barDimensionDefaults = {
    showLabel: true, labelColor: '#ffffff', labelFontSize: 12, labelFontWeight: 'normal', labelPosition: 'top',
    borderType: 'solid', borderWidth: 0, borderColor: '#333333',
    showThreshold: false, thresholdValue: 0, thresholdColor: '#ff4d4f',
    showParticle: false, particleStyle: 'circle', particleColor: '#ffff00', particleSize: 2, particleMinSpeed: 0.5, particleMaxSpeed: 2,
    valueSuffix: ''
};
export const barDimensionKeys = ['showLabel', 'labelColor', 'labelFontSize', 'labelFontWeight', 'labelPosition', 'borderType', 'borderWidth', 'borderColor', 'showParticle', 'particleStyle', 'particleColor', 'particleSize', 'particleMinSpeed', 'particleMaxSpeed', 'valueSuffix'];
export const barThresholdDefault = { show: true, value: 100, color: '#ff4d4f', showLabel: true };
export function barDimensions(component: ScreenComponent) {
    const data = chartData(component);
    return data.dimensions.slice(1).map((field, index) => ({ field, index, name: data.label(field) }));
}
export function readBarDimension(value: unknown): DataRecord {
    const style = { ...record(value) };
    for (const [key, fallback] of Object.entries(barDimensionDefaults)) if (style[key] === undefined) style[key] = fallback;
    return style;
}
export function writeBarDimension(option: DataRecord, index: number, key: string, value: unknown) {
    const bar = record(option.bar25D), styles = Array.isArray(bar.dimensionStyles) ? [...bar.dimensionStyles] : [];
    styles[index] = { ...readBarDimension(styles[index]), [key]: value };
    option.bar25D = { ...bar, dimensionStyles: styles };
}
export function applyBarUnit(option: DataRecord, dimensions: { index: number }[], source: number) {
    const bar = record(option.bar25D), styles = Array.isArray(bar.dimensionStyles) ? [...bar.dimensionStyles] : [];
    const sourceStyle = readBarDimension(styles[source]), suffix = sourceStyle.valueSuffix || '';
    for (const dimension of dimensions) styles[dimension.index] = { ...(dimension.index === source ? sourceStyle : record(styles[dimension.index])), valueSuffix: suffix };
    option.bar25D = { ...bar, dimensionStyles: styles };
}
export function barDimensionExtensions(value: unknown) {
    return (Array.isArray(value) ? value : []).map(entry => {
        const style = record(entry), extra = Object.fromEntries(Object.entries(style).filter(([key]) => !barDimensionKeys.includes(key) && key !== 'thresholdLines'));
        const lines = (Array.isArray(style.thresholdLines) ? style.thresholdLines : []).map(line => Object.fromEntries(Object.entries(record(line)).filter(([key]) => !Object.hasOwn(barThresholdDefault, key))));
        if (lines.some(line => Object.keys(line).length)) extra.thresholdLines = lines;
        return extra;
    });
}
