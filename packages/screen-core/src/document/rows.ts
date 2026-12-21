import { record } from './tree.js';
import type { DataRecord } from './types.js';

export function datasetHeaderCount(dataset: unknown, modelSource = false): number {
    const meta = record(dataset), source = Array.isArray(dataset) ? dataset : meta.source;
    if (Array.isArray(dataset) || !Array.isArray(source) || !Array.isArray(source[0])) return 0;
    const header = meta.sourceHeader;
    if (typeof header === 'number') return Math.max(0, Math.min(source.length, Math.floor(header)));
    if (header === true || header === false) return header ? 1 : 0;
    if (header == null && modelSource) return 0;
    let detected = false;
    for (const value of source[0].slice(0, 10)) {
        if (value == null || value === '-') continue;
        if (typeof value !== 'string') return 0;
        detected = true;
    }
    return detected ? 1 : 0;
}

export function datasetRows(dataset: unknown, modelSource = false) {
    const meta = record(dataset), source = Array.isArray(dataset) ? dataset : meta.source;
    const input: unknown[] = Array.isArray(source) ? source : [], headerCount = datasetHeaderCount(dataset, modelSource);
    const first = input.find((value, index) => index >= headerCount && value !== null && typeof value === 'object'), header = input[0];
    const rawDimensions = Array.isArray(meta.dimensions) && meta.dimensions.length ? meta.dimensions : headerCount === 1 && Array.isArray(header) ? header.map(value => value == null ? '' : String(value)) : [];
    const dimensions = rawDimensions.length ? rawDimensions.map((dimension, index) => typeof dimension === 'string' ? dimension : String(record(dimension).name ?? record(dimension).key ?? index))
        : Array.isArray(first) ? first.map((_, index) => String(index)) : Object.keys(record(first));
    const rows: DataRecord[] = [], sourceIndices: number[] = [];
    input.slice(headerCount).forEach((value, index) => {
        if (!value || typeof value !== 'object') return;
        rows.push(Array.isArray(value) ? Object.fromEntries(dimensions.map((field, column) => [field, value[column]])) : record(value));
        sourceIndices.push(index + headerCount);
    });
    return { rows, dimensions, sourceIndices, headerCount };
}
