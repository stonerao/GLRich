import { record, type DataRecord } from '@w3d/screen-core';
import { pieLabelExtensions } from '../labels/model';
import { pieLegendDefaults } from '../legend/model';

export const defaultPieAppearance = {
    radius: 120, innerRadius: 40, depth: 25, angle: 45, startAngle: -90, centerX: '40%', centerY: '50%',
    roseType: false, pieStyle: 'pie', sectorGap: 0, maxSectors: 30, variableDepth: false, animation: 'linear', animationDuration: 10,
    title: { show: false, text: '2.5D饼图', position: 'left', color: '#bcd3eb', fontSize: 24, fontWeight: 'normal', left: 30, top: 15 },
    tooltip: { show: true, trigger: 'hover', backgroundColor: 'rgba(0, 0, 0, 0.85)', borderWidth: 1, borderColor: '#000000', padding: 5, textColor: '#ffffff', fontSize: 12 },
    border: { show: false, color: 'rgba(255, 255, 255, 0.3)', width: 1 },
    carousel: { enabled: false, interval: 2, highlightColor: 'auto', labelColor: '#36383c', labelFontSize: 12 }
};
export const defaultPieColors = {
    selected: '#1890ff', text: '#bcd3eb', line: '#666666',
    auxiliary: [['#5470c6', '#3a4d8f'], ['#91cc75', '#6b9a54'], ['#fac858', '#c29a3e'], ['#ee6666', '#b84d4d']].map(([start, end]) => ({ type: 'linear', angle: 90, colorStops: [{ offset: 0, color: start }, { offset: 1, color: end }] }))
};

export function readPieColors(value: unknown) {
    const colors = { ...record(value) };
    for (const key of ['selected', 'text', 'line'] as const) if (colors[key] === undefined) colors[key] = defaultPieColors[key];
    colors.auxiliary = Array.isArray(value) ? [...value] : Array.isArray(colors.auxiliary) ? [...colors.auxiliary] : structuredClone(defaultPieColors.auxiliary);
    return colors as DataRecord & { selected: string | null; text: string | null; line: string | null; auxiliary: unknown[] };
}

export function readPieAppearance(value: unknown): DataRecord {
    const stored = record(value), pie = { ...stored };
    for (const [key, fallback] of Object.entries(defaultPieAppearance)) if (pie[key] === undefined) pie[key] = structuredClone(fallback);
    for (const key of ['title', 'tooltip', 'border', 'carousel'] as const) {
        const group = { ...record(pie[key]) };
        for (const [field, fallback] of Object.entries(defaultPieAppearance[key])) if (group[field] === undefined) group[field] = fallback;
        pie[key] = group;
    }
    pie.colors = readPieColors(stored.colors);
    pie.pieStyle = stored.pieStyle ?? (stored.roseType ? 'rose' : 'pie');
    pie.roseType = pie.pieStyle === 'rose';
    return pie;
}

export function setPieStyle(option: DataRecord, style: string) {
    option.pie25D = { ...record(option.pie25D), pieStyle: style, roseType: style === 'rose' };
}

export function pieAppearanceExtensions(value: unknown): DataRecord {
    const stored = record(value), extra = { ...stored };
    for (const key of [...Object.keys(defaultPieAppearance), ...Object.keys(pieLegendDefaults), 'colors', 'label', 'tools']) delete extra[key];
    for (const key of ['title', 'tooltip', 'border', 'carousel'] as const) {
        const group = Object.fromEntries(Object.entries(record(stored[key])).filter(([field]) => !Object.hasOwn(defaultPieAppearance[key], field)));
        if (Object.keys(group).length) extra[key] = group;
    }
    const colors = Object.fromEntries(Object.entries(record(stored.colors)).filter(([key]) => !Object.hasOwn(defaultPieColors, key)));
    if (Object.keys(colors).length) extra.colors = colors;
    const label = pieLabelExtensions(stored.label);
    if (Object.keys(label).length) extra.label = label;
    const tools = Object.fromEntries(Object.entries(record(stored.tools)).filter(([key]) => !['exportImage', 'zoomPreview', 'backgroundColor'].includes(key)));
    if (Object.keys(tools).length) extra.tools = tools;
    return extra;
}
