import { asRecord, type Config, type W3DSession } from '../../../core/index.js';

const emptyPoints: Config[] = [], legacyPointIds = new WeakMap<Config, string>();
export function getBuildingPoints(session: W3DSession): Config[] {
    const points = asRecord(session.getSnapshot().document.ui).buildingPoints;
    return Array.isArray(points) ? points as Config[] : emptyPoints;
}
export function buildingPointId(point: Config): string {
    if (point.id !== undefined && point.id !== null && point.id !== '') return String(point.id);
    let id = legacyPointIds.get(point);
    if (!id) { id = crypto.randomUUID(); legacyPointIds.set(point, id); }
    return id;
}
export const identifiedBuildingPoints = (points: Config[]): Config[] => points.map(point => ({ ...point, id: buildingPointId(point) }));
export const createBuildingPoint = (points: Config[], position = [0, 0, 0]): Config => ({ id: crypto.randomUUID(), name: '点位' + (points.reduce((max, point) => Math.max(max, Number(String(point.name || '').match(/^点位(\d+)$/)?.[1]) || 0), 0) + 1), position, lngLat: null, alt: 0 });
