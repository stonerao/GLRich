import { asRecord, type Config } from '../../core/index.js';

export type AreaPoint = number[] | Config;
export interface AreaRow { key: string; value: Config }
export const pointCoordinate = (point: AreaPoint, index: number): number => { const value = Number(Array.isArray(point) ? point[index] ?? 0 : point[['x', 'y', 'z'][index]] ?? 0); return Number.isFinite(value) ? value : 0; };
export function updateCoordinate(point: AreaPoint, index: number, value: number): AreaPoint { if (Array.isArray(point)) { const next = [...point]; next[index] = value; return next; } return { ...point, [['x', 'y', 'z'][index]]: value }; }
export function replaceCoordinates(point: AreaPoint, position: number[]): AreaPoint { return position.reduce<AreaPoint>((current, value, index) => updateCoordinate(current, index, value), point); }
export function addPoint(points: AreaPoint[], copyLast = false): AreaPoint[] {
    const reference = copyLast ? points.at(-1) : points[0], position = copyLast && reference ? [0, 1, 2].map(index => pointCoordinate(reference, index)) : [0, 0, 0];
    return [...points, Array.isArray(reference) ? position : { x: position[0], y: position[1], z: position[2] }];
}
export function moveItem<T>(items: T[], index: number, delta: number): T[] { const next = [...items], target = index + delta; if (target < 0 || target >= items.length) return items; const [item] = next.splice(index, 1); next.splice(target, 0, item); return next; }
export function nextAreaId(areas: Config[]): string { const existing = new Set(areas.map(area => String(area.id))); let index = 1; while (existing.has('area_' + index)) index++; return 'area_' + index; }
export function createArea(areas: Config[], triangle = false): Config { return { id: nextAreaId(areas), points: (triangle ? [[0, 0, 0], [5, 0, 5], [10, 0, 0]] : [[-5, 0, -5], [5, 0, -5], [5, 0, 5], [-5, 0, 5]]).map(([x, y, z]) => ({ x, y, z })) }; }
export function prepareAreas(value: unknown): AreaRow[] {
    const originals = Array.isArray(value) ? structuredClone(value) as Config[] : [], used = originals.map(area => asRecord(area));
    return originals.map(item => {
        const area = asRecord(item), id = area.id === undefined || area.id === null || area.id === '' ? nextAreaId(used) : area.id;
        if (id !== area.id) used.push({ id });
        const points = Array.isArray(area.points) ? area.points.map(point => Array.isArray(point) || point !== null && typeof point === 'object' ? point as AreaPoint : { x: 0, y: 0, z: 0 }) : [];
        while (points.length < 3) points.push({ x: points.length * 5, y: 0, z: points.length === 1 ? 5 : 0 });
        return { key: crypto.randomUUID(), value: { ...area, id, points } };
    });
}
export function areaStyle(area: Config, key: string, value: unknown): Config { const next = { ...area }; if (value === '' || value === null || value === undefined) delete next[key]; else next[key] = value; return next; }
export function validateAreas(areas: Config[]): void {
    const ids = new Set<string>();
    for (const area of areas) { const id = String(area.id ?? '').trim(); if (!id) throw new Error('区域 ID 不能为空'); if (ids.has(id)) throw new Error('区域 ID 重复：' + id); ids.add(id); if (!Array.isArray(area.points) || area.points.length < 3) throw new Error('区域至少需要三个点：' + id); }
}
