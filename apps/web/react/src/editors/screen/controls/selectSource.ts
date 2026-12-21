import { record, type ScreenComponent } from '@w3d/screen-core';

export function selectSourceDataset(component: ScreenComponent, remote: boolean): unknown {
    const option = component.option, dataset = option.dataset;
    if (option.filterOptionsFromPage || record(option.biQuery).enabled) return dataset;
    return selectDataset(dataset, Boolean(option.filterScope), remote);
}

export function selectDataset(dataset: unknown, grouped: boolean, remote: boolean): unknown {
    const object = record(dataset);
    if (!remote && !Array.isArray(object.source) && !Array.isArray(object.records)) return dataset;
    const rows = Array.isArray(dataset) ? dataset : Array.isArray(object.source) ? object.source : Array.isArray(object.records) ? object.records : [];
    const first = rows[0], fields = first && typeof first === 'object' ? Object.keys(first) : [];
    if (!fields.length) return [];
    const labelField = fields[0], valueField = fields[1] || fields[0];
    return rows.map(value => {
        const row = value && typeof value === 'object' ? value as Record<string, unknown> : {};
        return { label: String(row[labelField] ?? ''), value: grouped ? row[valueField] : String(row[valueField] ?? '') };
    });
}
