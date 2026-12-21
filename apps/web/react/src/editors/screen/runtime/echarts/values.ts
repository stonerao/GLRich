import { isCanonicalModelDataset, markCanonicalModelDataset, record } from '@w3d/screen-core';

export function mergeChartValues(base: unknown, patch: unknown): unknown {
    if (!patch || typeof patch !== 'object') return patch;
    if (Array.isArray(patch)) {
        const result = patch.map((value, index) => mergeChartValues(Array.isArray(base) ? base[index] : undefined, value));
        return isCanonicalModelDataset(patch) ? markCanonicalModelDataset(result) : result;
    }
    const result = { ...record(base) };
    for (const [key, value] of Object.entries(patch)) result[key] = value && typeof value === 'object' ? mergeChartValues(result[key], value) : value;
    return isCanonicalModelDataset(patch) ? markCanonicalModelDataset(result) : result;
}
