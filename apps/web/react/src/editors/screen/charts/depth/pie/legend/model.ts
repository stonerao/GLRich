import { record, type DataRecord } from '@w3d/screen-core';

export const pieLegendDefaults = {
    legendLayout: 'vertical', legendItemsPerRow: 4, legendRowGap: 10, legendColGap: 10,
    legendMaxChars: 10, legendShowValue: false, legendShowPercent: true, legendPercentChars: 10
};
export const pieLegendRootDefaults = { show: true, left: 'right', top: 'center', textStyle: { color: '#ffffff', fontSize: 12, fontWeight: 'normal' } };

export function pieLegendSelectionMode(value: unknown): string {
    return value === false ? 'none' : value === 'single' ? 'single' : 'multiple';
}

export function readPieLegend(option: DataRecord) {
    const pie = { ...record(option.pie25D) }, legend = { ...record(option.legend) }, textStyle = { ...record(legend.textStyle) };
    for (const [key, value] of Object.entries(pieLegendDefaults)) if (pie[key] === undefined) pie[key] = value;
    for (const key of ['show', 'left', 'top'] as const) if (legend[key] === undefined) legend[key] = pieLegendRootDefaults[key];
    for (const [key, value] of Object.entries(pieLegendRootDefaults.textStyle)) if (textStyle[key] === undefined) textStyle[key] = value;
    return { ...option, pie25D: pie, legend: { ...legend, textStyle, selectedMode: pieLegendSelectionMode(legend.selectedMode) } };
}
