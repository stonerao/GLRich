export { datasetHeaderCount, datasetRows } from '@w3d/screen-core';

export function isDatasetCollection(value: unknown): value is Record<string, unknown>[] {
    return Array.isArray(value) && value.length > 0 && value.every(item => {
        if (!item || typeof item !== 'object' || Array.isArray(item)) return false;
        const source = item.source;
        const transform = item.transform;
        return !Object.hasOwn(item, 'value') && (
            source !== null && typeof source === 'object' ||
            transform !== null && typeof transform === 'object' ||
            typeof item.fromDatasetIndex === 'number' || typeof item.fromDatasetId === 'string'
        );
    });
}

export function chartRuntimeDataset(value: unknown): unknown {
    return Array.isArray(value) && !isDatasetCollection(value) ? { source: value, sourceHeader: false } : value;
}
