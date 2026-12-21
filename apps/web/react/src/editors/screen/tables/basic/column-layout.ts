import { record, type DataRecord } from '@w3d/screen-core';

export function basicColumnLayout(key: string, dimension: DataRecord, value: unknown): DataRecord {
    const layouts = record(value), override = Object.hasOwn(layouts, key) ? record(layouts[key]) : {};
    return { ...dimension, ...(Object.hasOwn(override, 'fixed') ? { fixed: override.fixed } : {}), ...(Object.hasOwn(override, 'width') ? { width: override.width } : {}), ...(typeof override.resizable === 'boolean' ? { resizable: override.resizable } : {}) };
}

export function setBasicColumnLayout(option: DataRecord, key: string, patch: { fixed?: unknown; width?: unknown; resizable?: boolean } | null) {
    const layouts = { ...record(option.columnLayout) };
    if (patch === null) delete layouts[key];
    else {
        const current = Object.hasOwn(layouts, key) ? record(layouts[key]) : {}, next = { ...current };
        for (const [field, value] of Object.entries(patch)) {
            if (field === 'resizable' && value === undefined) delete next[field]; else next[field] = value ?? null;
        }
        if (Object.keys(next).length) Object.defineProperty(layouts, key, { value: next, enumerable: true, configurable: true, writable: true });
        else delete layouts[key];
    }
    if (Object.keys(layouts).length) option.columnLayout = layouts; else delete option.columnLayout;
}
