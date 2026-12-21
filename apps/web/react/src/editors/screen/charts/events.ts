import type { DataRecord } from '@w3d/screen-core';

export const cartesianEventKeys = new Set(['BarCommon', 'BarCrossrange', 'BarStacked', 'LineCommon', 'LineGradientSingle']);
export const legendEventKeys = new Set(['BarCommon', 'BarComparative', 'BarStacked', 'TriangleBar', 'LineCommon', 'KLine', 'PieCommon']);

export function cartesianEventValue(value: unknown, seriesIndex: number, seriesName: string) {
    if (value === null || typeof value !== 'object') return value;
    if (Array.isArray(value)) {
        const index = Number.isFinite(seriesIndex) ? seriesIndex + 1 : 1;
        return value.length > index ? value[index] : value.length > 1 ? value[1] : value[0];
    }
    const row = value as Record<string, unknown>;
    if (seriesName && row[seriesName] !== undefined) return row[seriesName];
    if (row.value !== undefined) return row.value;
    if (row.y !== undefined) return row.y;
    const keys = Object.keys(row);
    if (Number.isFinite(seriesIndex)) return row[keys[seriesIndex + 1] ?? keys[1] ?? keys[0]];
    const values = Object.values(row);
    return values[1] ?? values[0];
}

export function cartesianPointValue(point: DataRecord, horizontal: boolean) {
    const value = point.value ?? point.data, encode = point.encode && typeof point.encode === 'object' ? point.encode as DataRecord : {};
    const mapped = encode[horizontal ? 'x' : 'y'], dimension = Array.isArray(mapped) ? mapped[0] : mapped;
    const names = Array.isArray(point.dimensionNames) ? point.dimensionNames : [];
    const index = typeof dimension === 'number' ? dimension : typeof dimension === 'string' ? names.indexOf(dimension) : -1;
    if (Array.isArray(value) && index >= 0 && index < value.length) return value[index];
    if (value && typeof value === 'object' && !Array.isArray(value)) {
        const field = typeof dimension === 'string' ? dimension : names[index];
        if (typeof field === 'string' && Object.hasOwn(value, field)) return (value as DataRecord)[field];
    }
    return cartesianEventValue(value, typeof point.seriesIndex === 'number' ? point.seriesIndex : 0, String(point.seriesName || ''));
}
