import { createTrafficGeoCoordinateTransformer } from '@w3d/components/createTrafficGeoCoordinateTransformer';
import { normalizeTrafficCoordinateSystemConfig } from '@w3d/components/normalizeTrafficCoordinateSystemConfig';
import { asRecord, mergeConfig, type Config } from '../../../core/index.js';

export { createTrafficGeoCoordinateTransformer, normalizeTrafficCoordinateSystemConfig };
export const methods = [{ value: 'similarity2d', label: '2D 四参数拟合' }, { value: 'similarity3d', label: '3D 七参数拟合' }, { value: 'affine', label: '仿射拟合' }];
export const requiredPoints = (method: string) => method === 'similarity2d' ? 2 : method === 'similarity3d' ? 3 : 4;
export const metric = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? value.toFixed(4) : '--';
export const round = (value: number, digits = 4) => Number(value.toFixed(digits));
export const nullableNumber = (value: string) => value.trim() && Number.isFinite(Number(value)) ? Number(value) : null;
export type CoordinateField = 'name' | 'lng' | 'lat' | 'alt' | 'x' | 'y' | 'z' | 'sourcePointId';
export interface ControlRow extends Record<CoordinateField, string> { id: string; original: Config }
export const coordinateFields = ['lng', 'lat', 'alt', 'x', 'y', 'z'] as const;
const text = (value: unknown, digits: number) => value === null || value === undefined || value === '' ? '' : Number.isFinite(Number(value)) ? String(round(Number(value), digits)) : '';
export function createRow(index: number, source: Config = {}, preserveId = false): ControlRow {
    const geo = Array.isArray(source.geo) ? source.geo : [], model = Array.isArray(source.model) ? source.model : [];
    return { id: preserveId && source.id ? String(source.id) : crypto.randomUUID(), original: source, name: String(source.name || '参考点' + (index + 1)),
        lng: text(geo[0] ?? source.lng, 8), lat: text(geo[1] ?? source.lat, 8), alt: text(geo[2] ?? source.alt ?? 0, 4),
        x: text(model[0] ?? source.x, 4), y: text(model[1] ?? source.y, 4), z: text(model[2] ?? source.z, 4), sourcePointId: String(source.sourcePointId || '') };
}
export const hasCoordinates = (row: ControlRow) => ['lng', 'lat', 'x', 'y', 'z'].some(key => row[key as CoordinateField].trim());
export function ensureRows(rows: ControlRow[], method: string) {
    const result = [...rows]; while (result.length < requiredPoints(method)) result.push(createRow(result.length)); return result;
}
export function buildCoordinateConfig(original: Config, origin: string[], method: string, rows: ControlRow[]) {
    const controlPoints = rows.flatMap(row => {
        const values = [row.lng, row.lat, row.x, row.y, row.z].map(nullableNumber);
        if (values.some(value => value === null)) return [];
        return [{ ...row.original, id: row.id, name: row.name.trim() || '参考点', sourcePointId: row.sourcePointId,
            model: [Number(row.x), Number(row.y), Number(row.z)], geo: [Number(row.lng), Number(row.lat), nullableNumber(row.alt) ?? 0] }];
    });
    return mergeConfig(original, { mode: 'geo', axis: 'xEast_yUp_zNorth', originLngLatAlt: origin.map((value, index) => round(nullableNumber(value) ?? 0, index < 2 ? 8 : 4)), fitting: { method, controlPoints } });
}
const aliases: Record<string, string[]> = {
    name: ['name', '名称', '名字', '点位', '参考点', 'point'], lng: ['lng', 'lon', 'longitude', '经度'], lat: ['lat', 'latitude', '纬度'],
    alt: ['alt', 'height', 'elevation', '高程', '高度', '海拔'], x: ['x', '模型x', '三维x', '坐标x'], y: ['y', '模型y', '三维y', '坐标y'], z: ['z', '模型z', '三维z', '坐标z']
};
const header = (value: string) => Object.entries(aliases).find(([, names]) => names.includes(value.trim().toLowerCase().replace(/[\s_()-（）]/g, '')))?.[0] || '';
function splitLine(line: string, delimiter: string) {
    const values: string[] = []; let current = '', quoted = false;
    for (let i = 0; i < line.length; i++) {
        const char = line[i];
        if (char === '"' && quoted && line[i + 1] === '"') { current += '"'; i++; }
        else if (char === '"') quoted = !quoted;
        else if (char === delimiter && !quoted) { values.push(current.trim()); current = ''; }
        else current += char;
    }
    values.push(current.trim()); return values;
}
export function parseControlRows(text: string) {
    const lines = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean); if (!lines.length) return [];
    const delimiter = lines[0].includes('\t') ? '\t' : lines[0].includes(',') ? ',' : lines[0].includes(';') ? ';' : ',';
    const columns = splitLine(lines[0], delimiter), hasHeader = columns.some(value => header(value));
    const fields = hasHeader ? columns.map(header) : columns.length >= 7 ? ['name', 'lng', 'lat', 'alt', 'x', 'y', 'z'] : columns.length === 5 ? ['lng', 'lat', 'x', 'y', 'z'] : nullableNumber(columns[0]) === null ? ['name', 'lng', 'lat', 'x', 'y', 'z'] : ['lng', 'lat', 'alt', 'x', 'y', 'z'];
    return (hasHeader ? lines.slice(1) : lines).flatMap((line, index) => {
        const source: Config = {}; splitLine(line, delimiter).forEach((value, i) => { if (fields[i]) source[fields[i]] = value; });
        return ['lng', 'lat', 'x', 'y', 'z'].every(field => String(source[field] ?? '').trim()) ? [createRow(index, source)] : [];
    });
}
export function pointPosition(point: Config): number[] {
    const value = point.position; return Array.isArray(value) ? value.map(Number) : ['x', 'y', 'z'].map(key => Number(asRecord(value)[key]) || 0);
}
