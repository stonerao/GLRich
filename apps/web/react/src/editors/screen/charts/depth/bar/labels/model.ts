import { record } from '@w3d/screen-core';
import { DEFAULT_LABEL_CONFIG } from '../../canvas/bar/utils';

export const barLabelDefaults = DEFAULT_LABEL_CONFIG;
export function readBarLabel(value: unknown) {
    const label = { ...record(value) };
    for (const [key, fallback] of Object.entries(barLabelDefaults)) if (label[key] === undefined) label[key] = fallback;
    return label;
}
export const barLabelKeys = ['showValue', 'valueFontSize', 'valueColor', 'valueFontWeight', 'valueFormatter', 'valueOffsetX', 'valueOffsetY', 'showPercent', 'percentBase', 'percentDigits', 'percentFontSize', 'percentColor', 'percentFontWeight', 'percentFormatter', 'percentOffsetX', 'percentOffsetY'];
export function barLabelExtensions(value: unknown) {
    return Object.fromEntries(Object.entries(record(value)).filter(([key]) => !barLabelKeys.includes(key)));
}
