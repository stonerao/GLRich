import { record, type DataRecord } from '@w3d/screen-core';

export type BasicColumnRowSpanMode = 'source' | 'equal' | 'disabled';
export const basicEqualRowSpan = Symbol('basic-equal-row-span');

export function basicColumnRowSpanMode(value: unknown, key: string): BasicColumnRowSpanMode {
    const modes = record(value), mode = Object.hasOwn(modes, key) ? modes[key] : undefined;
    return mode === 'equal' || mode === 'disabled' ? mode : 'source';
}

export function setBasicColumnRowSpanMode(option: DataRecord, key: string, mode: BasicColumnRowSpanMode) {
    const modes = { ...record(option.columnRowSpan) };
    if (mode === 'source') delete modes[key];
    else Object.defineProperty(modes, key, { value: mode, enumerable: true, configurable: true, writable: true });
    if (Object.keys(modes).length) option.columnRowSpan = modes; else delete option.columnRowSpan;
}

export function basicColumnRowSpan(key: string, dimension: DataRecord, value: unknown): DataRecord {
    const mode = basicColumnRowSpanMode(value, key);
    if (mode === 'source') return dimension;
    const { rowSpan: _rowSpan, ...rest } = dimension;
    return mode === 'equal' ? { ...rest, [basicEqualRowSpan]: key } : rest;
}

export function hasLegacyColumnSpan(dimensions: DataRecord[]): boolean {
    return dimensions.some(column => typeof column.colSpan === 'function' || typeof column.colSpan === 'string' && column.colSpan.trim() !== '');
}
