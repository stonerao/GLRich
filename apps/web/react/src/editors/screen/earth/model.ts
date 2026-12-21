import { record, type DataRecord } from '@w3d/screen-core';

export interface EarthPoint { name: string; E: number; N: number }
export interface EarthRoute { start: EarthPoint; ends: EarthPoint[] }
export interface EarthData { routes: EarthRoute[]; invalid: number; points: number; flights: number }
export const earthRows = (value: unknown): DataRecord[] => (Array.isArray(value) ? value : Array.isArray(record(value).source) ? record(value).source as unknown[] : []).map(record);
export const replaceEarthRows = (value: unknown, rows: unknown[]) => !Array.isArray(value) && Array.isArray(record(value).source) ? { ...record(value), source: rows } : rows;
const coordinate = (value: unknown) => typeof value === 'number' || typeof value === 'string' && value.trim() ? Number(value) : NaN;
export function earthPoint(value: unknown): EarthPoint | null {
    const source = record(value), E = coordinate(source.E), N = coordinate(source.N);
    return Number.isFinite(E) && Number.isFinite(N) && Math.abs(N) <= 90 ? { name: String(source.name ?? ''), E, N } : null;
}
export function parseEarthData(value: unknown): EarthData {
    const routes: EarthRoute[] = []; let invalid = 0, points = 0, flights = 0;
    for (const row of earthRows(value)) {
        const start = earthPoint(row.startArray); if (!start) { invalid++; continue; }
        const ends: EarthPoint[] = [];
        for (const item of Array.isArray(row.endArray) ? row.endArray : []) { const point = earthPoint(item); if (point) ends.push(point); else invalid++; }
        routes.push({ start, ends }); points += 1 + ends.length; flights += ends.length;
    }
    return { routes, invalid, points, flights };
}
