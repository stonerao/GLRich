import { record, type DataRecord } from '@w3d/screen-core';
import { applyBasicLegacySort } from './legacy-sort-migration';

export type BasicColumnSortMode = 'source' | 'default' | 'disabled';
export type BasicColumnSortIconMode = 'source' | 'default';

export function isBasicColumnSortKnown(value: unknown, key: string): boolean {
    const modes = record(value);
    return !Object.hasOwn(modes, key) || modes[key] === 'source' || modes[key] === 'default' || modes[key] === 'disabled';
}

export function basicColumnSortMode(value: unknown, key: string): BasicColumnSortMode {
    const modes = record(value), mode = Object.hasOwn(modes, key) ? modes[key] : undefined;
    return mode === 'default' || mode === 'disabled' ? mode : 'source';
}

export function setBasicColumnSortMode(option: DataRecord, key: string, mode: BasicColumnSortMode) {
    const modes = { ...record(option.columnSort) };
    if (mode === 'source') delete modes[key];
    else Object.defineProperty(modes, key, { value: mode, enumerable: true, configurable: true, writable: true });
    if (Object.keys(modes).length) option.columnSort = modes; else delete option.columnSort;
}

export function basicColumnSort(key: string, dimension: DataRecord, value: unknown, migrated?: unknown): DataRecord {
    const mode = basicColumnSortMode(value, key);
    if (mode === 'source') return isBasicColumnSortKnown(value, key) ? applyBasicLegacySort(dimension, key, migrated) : dimension;
    const { sortOrder: _controlledOrder, ...rest } = dimension;
    return { ...rest, sorter: mode === 'default' ? 'default' : false };
}

export function basicColumnSortIconMode(value: unknown, key: string): BasicColumnSortIconMode {
    const modes = record(value);
    return Object.hasOwn(modes, key) && modes[key] === 'default' ? 'default' : 'source';
}

export function setBasicColumnSortIconMode(option: DataRecord, key: string, mode: BasicColumnSortIconMode) {
    const modes = { ...record(option.columnSortIcon) };
    if (mode === 'source') delete modes[key];
    else Object.defineProperty(modes, key, { value: mode, enumerable: true, configurable: true, writable: true });
    if (Object.keys(modes).length) option.columnSortIcon = modes; else delete option.columnSortIcon;
}

export function basicColumnSortIcon(key: string, dimension: DataRecord, value: unknown): DataRecord {
    if (basicColumnSortIconMode(value, key) === 'source') return dimension;
    const { renderSorter: _renderSorter, renderSorterIcon: _renderSorterIcon, ...rest } = dimension;
    return rest;
}
