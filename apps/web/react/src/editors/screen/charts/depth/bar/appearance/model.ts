import { record, type DataRecord } from '@w3d/screen-core';
import { barDimensionExtensions } from '../series/model';
import { barLabelExtensions } from '../labels/model';
import { defaultBarParticle, defaultDepthTools } from '../../interaction/model';
import { originalCarouselDefaults } from '../../../settings/legacy';

export const barAppearanceDefaults = {
    title: { show: false, text: '2.5D柱状图', position: 'left', color: '#bcd3eb', fontSize: 24, fontWeight: 'normal', left: 30, top: 15 },
    direction: 'vertical', barWidth: 20, barGap: '', barStyle: 'cube', barWidthType: 'auto', categoryGap: 30,
    animation: 'linear', animationDuration: 10, depth: 15, angle: 45,
    tooltip: { show: true, type: 'all', trigger: 'hover', backgroundColor: 'rgba(0, 0, 0, 0.85)', borderWidth: 1, borderColor: '#000000', padding: 5, textColor: '#ffffff', fontSize: 12, valueSuffix: '' }
};
export const barColorDefaults = {
    selected: '#1890ff', text: '#bcd3eb', line: '#666666',
    auxiliary: ['#1890ff', '#36d399', '#ffef6d', '#ff6b6b', '#36cfc9', '#b37feb', '#4096ff', '#73d13d']
};
export function readBarColors(value: unknown, legacy?: unknown) {
    const colors = { ...record(value) };
    for (const key of ['selected', 'text', 'line'] as const) if (colors[key] === undefined) colors[key] = barColorDefaults[key];
    colors.auxiliary = [...(Array.isArray(colors.auxiliary) ? colors.auxiliary : Array.isArray(value) ? value : Array.isArray(legacy) ? legacy : barColorDefaults.auxiliary)];
    return colors as DataRecord & { selected: string | null; text: string | null; line: string | null; auxiliary: unknown[] };
}
export function readBarAppearance(value: unknown): DataRecord {
    const stored = record(value), bar = { ...stored };
    for (const [key, fallback] of Object.entries(barAppearanceDefaults)) if (bar[key] === undefined) bar[key] = structuredClone(fallback);
    for (const key of ['title', 'tooltip'] as const) {
        const group = { ...record(bar[key]) };
        for (const [field, fallback] of Object.entries(barAppearanceDefaults[key])) if (group[field] === undefined) group[field] = fallback;
        bar[key] = group;
    }
    bar.colors = readBarColors(stored.colors, stored.colorsArray);
    return bar;
}
export function barAppearanceExtensions(value: unknown): DataRecord {
    const stored = record(value), extra = { ...stored };
    for (const key of [...Object.keys(barAppearanceDefaults), 'colors', 'topN', 'useMultipleColors', 'dimensionStyles', 'label', 'carousel', 'particle', 'tools']) delete extra[key];
    for (const [key, defaults] of Object.entries({ title: barAppearanceDefaults.title, tooltip: barAppearanceDefaults.tooltip, colors: barColorDefaults, carousel: originalCarouselDefaults, particle: defaultBarParticle, tools: defaultDepthTools })) {
        const group = Object.fromEntries(Object.entries(record(stored[key])).filter(([field]) => !Object.hasOwn(defaults, field)));
        if (Object.keys(group).length) extra[key] = group;
    }
    const label = barLabelExtensions(stored.label), dimensions = barDimensionExtensions(stored.dimensionStyles);
    if (Object.keys(label).length) extra.label = label;
    if (dimensions.some(style => Object.keys(style).length)) extra.dimensionStyles = dimensions;
    return extra;
}
