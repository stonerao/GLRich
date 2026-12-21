import { analysisNumeric } from '@w3d/screen-core';

export const numeric = (value: unknown) => analysisNumeric(value) ?? NaN;
export function finiteExtent(groups: readonly (readonly number[])[]): { min: number; max: number } | null {
    let min = Infinity, max = -Infinity;
    for (const values of groups) for (const value of values) if (Number.isFinite(value)) {
        min = Math.min(min, value); max = Math.max(max, value);
    }
    return min === Infinity ? null : { min, max };
}
export function finiteSegments<T extends { x: number; y: number }>(points: T[]): T[][] {
    const segments: T[][] = []; let current: T[] = [];
    for (const point of points) {
        if (Number.isFinite(point.x) && Number.isFinite(point.y)) current.push(point);
        else if (current.length) { segments.push(current); current = []; }
    }
    if (current.length) segments.push(current);
    return segments;
}
