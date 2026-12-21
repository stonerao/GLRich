import { asRecord, type Config } from '../../core/index.js';
import { pointCoordinate, replaceCoordinates, updateCoordinate, type AreaPoint } from '../areas/data.js';
import type { PointAdapter } from '../areas/Points.js';

export type PathKind = 'migration' | 'multi';
export interface PathRow { key: string; value: Config }
export const pathField = (kind: PathKind) => kind === 'migration' ? 'lines' : 'paths';
export const pointsField = (kind: PathKind) => kind === 'migration' ? 'points' : 'data';
const positionOf = (point: AreaPoint): AreaPoint => !Array.isArray(point) && point.position && typeof point.position === 'object' ? point.position as AreaPoint : point;
const withPosition = (point: AreaPoint, next: AreaPoint): AreaPoint => positionOf(point) === point ? next : { ...point, position: next };
export const pathPointAdapter: PointAdapter = {
    coordinate: (point, axis) => pointCoordinate(positionOf(point), axis),
    update: (point, axis, value) => withPosition(point, updateCoordinate(positionOf(point), axis, value)),
    replace: (point, position) => withPosition(point, replaceCoordinates(positionOf(point), position)),
    append: (points, copyLast) => {
        const reference = copyLast ? points.at(-1) : points[0], source = reference ? positionOf(reference) : null;
        const coordinates = copyLast && reference ? [0, 1, 2].map(axis => pathPointAdapter.coordinate(reference, axis)) : [0, 0, 0];
        const next = Array.isArray(source) ? coordinates : { x: coordinates[0], y: coordinates[1], z: coordinates[2] };
        return [...points, reference && positionOf(reference) !== reference ? { position: next } : next];
    }
};
export function nextPathId(rows: Config[], kind: PathKind): string { const ids = new Set(rows.map(row => String(row.id))), prefix = kind === 'migration' ? 'line_' : 'path_'; let index = 1; while (ids.has(prefix + index)) index++; return prefix + index; }
export function newPath(rows: Config[], kind: PathKind): Config { return { id: nextPathId(rows, kind), [pointsField(kind)]: kind === 'migration' ? [{ x: 0, y: 0, z: 0 }, { x: 5, y: 0, z: 0 }] : [[0, 0, 0], [5, 0, 0]] }; }
const parseSource = (value: unknown): unknown => typeof value === 'string' ? JSON.parse(value) as unknown : value;
export function preparePaths(value: unknown, kind: PathKind): PathRow[] {
    if (kind === 'migration' && typeof value === 'string') throw new Error('迁徙线数据需要线条数组，请检查原始数据');
    const source = parseSource(value), raw = asRecord(source), pointKey = pointsField(kind);
    let rows: Config[];
    if (source === null || source === undefined) rows = [];
    else if (Array.isArray(source)) rows = source as Config[];
    else if (kind === 'multi' && Array.isArray(raw.data)) rows = [raw];
    else if (kind === 'multi' && Array.isArray(raw.points)) rows = [{ ...raw, data: raw.points }];
    else throw new Error('路径数据格式无效，请检查原始数据');
    const used = structuredClone(rows);
    return structuredClone(rows).map(item => {
        const row = asRecord(item), id = row.id === null || row.id === undefined || row.id === '' ? nextPathId(used, kind) : row.id;
        if (id !== row.id) used.push({ id });
        const points = Array.isArray(row[pointKey]) ? row[pointKey] as AreaPoint[] : [];
        while (points.length < 2) points.push(kind === 'migration' ? { x: points.length * 5, y: 0, z: 0 } : [points.length * 5, 0, 0]);
        return { key: crypto.randomUUID(), value: { ...row, id, [pointKey]: points } };
    });
}
export function serializePaths(source: unknown, rows: PathRow[], kind: PathKind): unknown {
    const original = parseSource(source), raw = asRecord(original), values = rows.map(row => row.value);
    let value: unknown = values;
    if (kind === 'multi' && !Array.isArray(original) && values.length === 1) {
        if (Array.isArray(raw.data)) value = values[0];
        else if (Array.isArray(raw.points)) { const { data, ...rest } = values[0]; value = { ...rest, points: data }; }
    }
    return typeof source === 'string' ? JSON.stringify(value) : value;
}
export function validatePaths(rows: PathRow[], kind: PathKind): void {
    const ids = new Set<string>();
    for (const { value } of rows) {
        const id = String(value.id ?? '').trim(); if (!id) throw new Error('路径 ID 不能为空'); if (ids.has(id)) throw new Error('路径 ID 重复：' + id); ids.add(id);
        const points = value[pointsField(kind)];
        if (!Array.isArray(points) || points.length < 2) throw new Error('每条路径至少需要两个点：' + id);
        for (const point of points as AreaPoint[]) { const position = positionOf(point); if (![0, 1, 2].every(axis => Number.isFinite(Array.isArray(position) ? position[axis] ?? 0 : position[['x', 'y', 'z'][axis]] ?? 0))) throw new Error('路径坐标必须为有限数值：' + id); }
        if (kind === 'migration') {
            if (value.type && !['meshline', 'shader', 'particle', 'process'].includes(String(value.type))) throw new Error('未知迁徙线渲染模式：' + String(value.type));
            if (value.pathMode && !['curve', 'polyline'].includes(String(value.pathMode))) throw new Error('未知路径插值：' + String(value.pathMode));
        }
    }
}
export function pathOverride(value: Config, key: string, next: string): Config { const updated = { ...value }; if (next === 'inherit') delete updated[key]; else updated[key] = next; return updated; }
