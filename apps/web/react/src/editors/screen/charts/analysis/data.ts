export { rowsOf, numeric, aggregate, completeAggregate, labelOf, groupRows, dimensionAxis, quantile, timestamp, formatNumber, dayInZone } from '@w3d/screen-core/analysis';

import type { AnalysisRow } from './types';
import type { BIFilter } from '@w3d/contracts/schemas';

export function dimensionPick(label: string, path: ReadonlyArray<{ field: string; value: unknown }>) {
    return path.length ? { label, filters: path.map(({ field, value }) => ({
        field, operator: 'values' as const, values: [value as string | number | boolean | null],
    })) satisfies BIFilter[] } : null;
}

export function filterDimensionPath(rows: AnalysisRow[], path: ReadonlyArray<{ field: string; value: unknown }>) {
    if (!path.length) return rows;
    const keys = path.map(item => JSON.stringify([item.value ?? null]));
    return rows.filter(row => path.every((item, index) => JSON.stringify([row[item.field] ?? null]) === keys[index]));
}
