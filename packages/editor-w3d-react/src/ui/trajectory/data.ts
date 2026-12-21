import { asRecord } from '../../core/index.js';

export const defaultRoute = () => [{ x: 0, y: 0, z: 0 }, { x: -50, y: 50, z: 100 }];
export const routePoints = (value: unknown): unknown[] => Array.isArray(value) ? value : [];
export const routeVector = (point: unknown): number[] => [0, 1, 2].map((index) => Number(Array.isArray(point) ? point[index] ?? 0 : asRecord(point)[['x', 'y', 'z'][index]] ?? 0));
export function setRouteAxis(point: unknown, axis: number, value: number): unknown {
    if (Array.isArray(point)) { const next = [...point]; next[axis] = value; return next; }
    return { ...asRecord(point), [['x', 'y', 'z'][axis]]: value };
}
export function moveRoutePoint(points: unknown[], index: number, direction: number): unknown[] {
    const next = [...points], target = index + direction;
    [next[index], next[target]] = [next[target], next[index]];
    return next;
}
