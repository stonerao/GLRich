import { record, type DataRecord } from '@w3d/screen-core';

export const defaultPieLabel = {
    show: true, showLine: true, lineLength: 20, layout: 'vertical',
    dimension: { show: true, fontSize: 12, color: 'auto', fontWeight: 'normal' },
    value: { show: false, fontSize: 12, color: 'auto', fontWeight: 'normal' },
    percent: { show: true, fontSize: 12, color: 'auto', fontWeight: 'normal' }
};
export const pieLabelParts = ['dimension', 'value', 'percent'] as const;

export function readPieLabel(value: unknown): DataRecord {
    const label = { ...record(value) };
    for (const [key, fallback] of Object.entries(defaultPieLabel)) if (label[key] === undefined) label[key] = structuredClone(fallback);
    for (const key of pieLabelParts) {
        const part = { ...record(label[key]) };
        for (const [field, fallback] of Object.entries(defaultPieLabel[key])) if (part[field] === undefined) part[field] = fallback;
        label[key] = part;
    }
    return label;
}

export function pieLabelExtensions(value: unknown): DataRecord {
    const extra = { ...record(value) };
    for (const key of Object.keys(defaultPieLabel)) delete extra[key];
    for (const key of pieLabelParts) {
        const part = Object.fromEntries(Object.entries(record(record(value)[key])).filter(([field]) => !Object.hasOwn(defaultPieLabel[key], field)));
        if (Object.keys(part).length) extra[key] = part;
    }
    return extra;
}
