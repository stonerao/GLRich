import { asRecord, type Config, type W3DSession } from '../../core/index.js';
import { buildingPointId, createBuildingPoint, getBuildingPoints, identifiedBuildingPoints } from '../../ui/scene/points/model.js';

const finite = (value: unknown) => Number.isFinite(Number(value)) ? Number(value) : 0;
function normalizedPoint(raw: Config, fallback: Config): Config {
    const position = raw.position ?? fallback.position, object = asRecord(position), values = Array.isArray(position) ? position : [object.x, object.y, object.z];
    const lngLat = raw.lngLat ?? fallback.lngLat;
    return { ...fallback, ...raw, id: raw.id === undefined || raw.id === null || raw.id === '' ? buildingPointId(fallback) : String(raw.id), name: String(raw.name ?? fallback.name).trim() || String(fallback.name), position: [0, 1, 2].map(index => finite(values[index])), lngLat: Array.isArray(lngLat) && lngLat.length >= 2 ? [finite(lngLat[0]), finite(lngLat[1])] : null, alt: finite(raw.alt ?? fallback.alt) };
}
export function executeBuildingPointCommand(session: W3DSession, input: Config) {
    const points = identifiedBuildingPoints(getBuildingPoints(session)), coordinateSystem = asRecord(asRecord(session.getSnapshot().document.ui).buildingPointCoordinateSystem);
    const operation = String(input.operation || input.action || 'list').trim().toLowerCase();
    if (operation === 'list') return { success: true, data: { points, coordinateSystem } };
    const write = (list: Config[]) => session.executeMany([{ type: 'update_building_points', points: list }]);
    if (operation === 'set_coordinate_system') {
        if (!input.coordinateSystem || typeof input.coordinateSystem !== 'object') throw new Error('缺少 coordinateSystem 配置');
        const coordinateSystem = asRecord(input.coordinateSystem);
        return { success: true, changed: session.executeMany([{ type: 'update_building_points', coordinateSystem }]), persisted: false, data: coordinateSystem };
    }
    if (operation === 'add') {
        const raw = { ...Object.fromEntries(Object.entries(input).filter(([key]) => !['operation', 'action', 'point', 'pointId', 'projectId'].includes(key))), ...asRecord(input.point) }, point = normalizedPoint(raw, createBuildingPoint(points));
        if (points.some(item => buildingPointId(item) === point.id)) throw new Error('点位 ID 已存在');
        return { success: true, changed: write([...points, point]), persisted: false, data: point };
    }
    if (operation === 'replace') {
        if (!Array.isArray(input.points)) throw new Error('replace 操作需要 points 数组');
        const next = input.points.map((point, index) => normalizedPoint(asRecord(point), { ...createBuildingPoint(points), name: '点位' + (index + 1) }));
        if (new Set(next.map(buildingPointId)).size !== next.length) throw new Error('点位 ID 不能重复');
        return { success: true, changed: write(next), persisted: false, data: next };
    }
    const id = String(input.pointId ?? input.id ?? '').trim(), name = String(input.name || '').trim(), matches = points.filter(point => id ? buildingPointId(point) === id : name && String(point.name || '') === name);
    if (matches.length !== 1) throw new Error(matches.length > 1 ? '点位名称不唯一，请明确目标点位' : '目标点位不存在');
    const point = matches[0], index = points.indexOf(point);
    if (operation === 'update') {
        const patch = input.point ? asRecord(input.point) : Object.fromEntries(Object.entries(input).filter(([key]) => !['operation', 'action', 'pointId', 'projectId'].includes(key)));
        points[index] = normalizedPoint({ ...patch, id: point.id }, point);
        return { success: true, changed: write(points), persisted: false, data: points[index] };
    }
    if (operation === 'remove') { points.splice(index, 1); return { success: true, changed: write(points), persisted: false, data: point }; }
    throw new Error('未知点位操作，支持 list/add/update/remove/replace/set_coordinate_system');
}
