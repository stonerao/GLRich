import { record } from '@w3d/screen-core';

export function radioDataset(dataset: unknown, remote: boolean): unknown {
    const container = record(dataset), wrapped = Array.isArray(container.source);
    if (!remote && !wrapped) return dataset;
    const rows = Array.isArray(dataset) ? dataset : wrapped ? container.source : container.records;
    if (!Array.isArray(rows)) return dataset;
    if (!rows.length) return [];
    const first = rows[0];
    if (!first || typeof first !== 'object') return [];
    const [label, second] = Object.keys(first), value = second || label;
    if (label === undefined) return [];
    return rows.map(row => {
        const item = row && typeof row === 'object' ? row as Record<string, unknown> : {};
        return { label: String(item[label] ?? ''), value: String(item[value] ?? '') };
    });
}
