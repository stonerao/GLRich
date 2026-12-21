import { createTrafficGeoCoordinateTransformer } from '@w3d/components/createTrafficGeoCoordinateTransformer';
import { normalizeTrafficCoordinateSystemConfig } from '@w3d/components/normalizeTrafficCoordinateSystemConfig';
import { asRecord, mergeConfig, type Config } from '../../../core/index.js';

export { createTrafficGeoCoordinateTransformer, normalizeTrafficCoordinateSystemConfig };
export const fitMethods = [
    { value: 'none', label: '不拟合，仅 ENU 原点' },
    { value: 'similarity2d', label: '2D 四参数' },
    { value: 'similarity3d', label: '3D 七参数' },
    { value: 'affine', label: '仿射' }
];

export interface ControlPoint extends Config { id: string; name: string; model: number[]; geo: number[] | null; valid: boolean }

export function rounded(value: number, digits = 4): number {
    const factor = 10 ** digits;
    return Math.round(value * factor) / factor;
}

export function fitMetric(value: unknown): string {
    const number = Number(value);
    return Number.isFinite(number) ? rounded(number).toFixed(4) : '--';
}

export function coordinatePoints(value: unknown): ControlPoint[] {
    const raw = asRecord(value), fitting = asRecord(raw.fitting);
    const originals = Array.isArray(fitting.controlPoints) ? fitting.controlPoints : [];
    const normalized = normalizeTrafficCoordinateSystemConfig(raw).fitting.controlPoints as ControlPoint[];
    return normalized.map((point, index) => ({ ...asRecord(originals[index]), ...point }));
}

export function coordinatePatch(value: unknown, patch: Config): Config {
    const raw = asRecord(value), normalized = normalizeTrafficCoordinateSystemConfig(raw);
    const controlPoints = coordinatePoints(raw).map(point => {
        const row: Config = { ...point };
        delete row.valid;
        return row;
    });
    return mergeConfig(mergeConfig(raw, { ...normalized, fitting: { ...normalized.fitting, controlPoints } }), patch);
}

export function editableControlPoint(value: unknown = {}, index = 0): Config {
    const point = asRecord(value);
    const numbers = (items: unknown) => Array.isArray(items) ? items.map(value => Number.isFinite(Number(value)) ? Number(value) : 0) : [0, 0, 0];
    const result: Config = { ...point, id: point.id || crypto.randomUUID(), name: point.name || `CP${index + 1}`, model: numbers(point.model), geo: numbers(point.geo) };
    delete result.valid;
    return result;
}

export function parseControlPoints(text: string): unknown[] {
    if (!text.trim()) return [];
    const value: unknown = JSON.parse(text);
    if (Array.isArray(value)) return value;
    const points = asRecord(value).controlPoints;
    if (Array.isArray(points)) return points;
    throw new Error('控制点 JSON 必须是数组，或包含 controlPoints 数组字段');
}

export function serializeControlPoints(points: unknown[]): string {
    return JSON.stringify(points, null, 2);
}
