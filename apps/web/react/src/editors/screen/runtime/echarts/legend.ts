import { record } from '@w3d/screen-core';

export const legendLineIcon = 'path://M0,8 L10,8 M10,4 A4,4 0 1,1 10,12 A4,4 0 1,1 10,4 M10,8 L20,8';
const list = (value: unknown) => Array.isArray(value) ? value : value ? [value] : [];
const iconFor = (series: unknown) => record(series).type === 'line' ? legendLineIcon : 'rect';

export function legendWithData(legend: unknown, data: unknown[], context?: { sourceLegend: unknown; sourceSeries: unknown; series: unknown }): unknown {
    if (Array.isArray(legend) || legend === null) return legend;
    const original = record(context?.sourceLegend ?? legend).data, templates = list(context?.sourceSeries), series = list(context?.series);
    const automatic = Array.isArray(original) && original.length > 0 && original.length === templates.length && original.every((item, index) => Object.hasOwn(record(item), 'name') && record(item).icon === iconFor(templates[index]));
    if (!automatic || !series.length) return { ...record(legend), data };
    const names = data.map(value => typeof value === 'string' || typeof value === 'number' ? value : record(value).name), used = new Set<number>();
    const matches = names.map(name => {
        const index = original.findIndex((item, position) => !used.has(position) && Object.is(record(item).name, name));
        if (index >= 0) used.add(index);
        return index;
    });
    const generated = data.map((value, index) => {
        let position = matches[index];
        if (position < 0) { position = index < original.length && !used.has(index) ? index : original.findIndex((_, at) => !used.has(at)); if (position >= 0) used.add(position); }
        return { ...record(original[position]), ...record(value), name: names[index], icon: iconFor(series[index] ?? series[0]) };
    });
    return { ...record(legend), data: generated };
}
