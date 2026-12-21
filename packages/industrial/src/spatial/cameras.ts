export interface SpatialCamera {
    ref: string;
    position: readonly number[];
    range: number;
    linkedEntityIds: readonly string[];
    protocol: string;
    connection: string;
    url: string;
}

export interface SpatialObject {
    id: string;
    entityId?: string;
    type: string;
    position: readonly number[];
    size?: readonly number[];
    offline?: boolean;
    complete?: boolean;
    status?: string;
}

export const cameraPlayable = (point: SpatialCamera): boolean => point.connection !== 'offline' && (point.protocol === 'simulation' || Boolean(point.url));

export function cameraAssociatedObjects<T extends SpatialObject>(point: SpatialCamera, objects: readonly T[]): T[] {
    if (point.linkedEntityIds.length) return objects.filter(item => point.linkedEntityIds.includes(item.entityId || item.id));
    return objects.filter(item => {
        if (['drone', 'robot'].includes(item.type)) return false;
        const dx = Math.max(0, Math.abs(point.position[0] - item.position[0]) - (item.size?.[0] || 0) / 2);
        const dz = Math.max(0, Math.abs(point.position[2] - item.position[2]) - (item.size?.[1] || 0) / 2);
        return Math.hypot(dx, dz) <= point.range;
    });
}

/** 源巡视规则：XZ 平面距离，45 进入 / 65 退出，至少近 12 才切换。 */
export function nearbyCameraSelection<T extends SpatialCamera>(object: SpatialObject, points: readonly T[], currentRef = '', manualRef = '') {
    const rows = object.offline || object.complete || object.status === '待命' ? [] : points
        .map(point => ({ point, distance: Math.hypot(point.position[0] - object.position[0], point.position[2] - object.position[2]) }))
        .filter(row => row.distance <= (row.point.ref === currentRef ? 65 : 45))
        .sort((a, b) => a.distance - b.distance);
    const manual = rows.find(row => row.point.ref === manualRef);
    if (manual) return { rows, selectedRef: manual.point.ref, manualRef };
    const current = rows.find(row => row.point.ref === currentRef);
    const nearest = rows.find(row => cameraPlayable(row.point)) || rows[0];
    const retain = current && (!nearest || (cameraPlayable(current.point) && !cameraPlayable(nearest.point))
        || (cameraPlayable(current.point) === cameraPlayable(nearest.point) && current.distance - nearest.distance < 12));
    return { rows, selectedRef: (retain ? current : nearest)?.point.ref || '', manualRef: '' };
}
