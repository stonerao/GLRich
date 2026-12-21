import { asRecord, type Config, type W3DComponent, type W3DSession } from '../../../core/index.js';

export interface MarkerType extends Config { id: string; name: string; resourceType: string; resourceUrl: string; color: string; size: number; scale: number; offset: number[]; visible: boolean }
export interface MarkerPoint extends Config { id: string; name: string; typeId: string; position: number[]; scale: number | null; offset: number[] | null; color: string | null; visible: boolean }
export const markerNumber = (value: unknown, fallback = 0): number => Number.isFinite(Number(value)) ? Number(value) : fallback;
export const markerRows = (value: unknown): unknown[] => Array.isArray(value) ? value : [];
export function markerVector(value: unknown, fallback = [0, 0, 0]): number[] {
    const raw = asRecord(value);
    return ['x', 'y', 'z'].map((key, index) => markerNumber(Array.isArray(value) ? value[index] : raw[key], fallback[index]));
}
export function normalizeMarkerType(value: unknown, index = 0): MarkerType {
    const raw = asRecord(value);
    return { ...raw, id: String(raw.id || `type_${index + 1}`), name: String(raw.name || `类型 ${index + 1}`), resourceType: raw.resourceType === 'model' ? 'model' : 'image', resourceUrl: String(raw.resourceUrl || ''), color: String(raw.color || '#07a6ff'), size: markerNumber(raw.size, 2), scale: markerNumber(raw.scale, 1), offset: markerVector(raw.offset), visible: raw.visible !== false };
}
export function normalizeMarkerPoint(value: unknown, index = 0, fallbackTypeId = 'default'): MarkerPoint {
    const raw = asRecord(value);
    const hasScale = raw.scale !== null && raw.scale !== undefined && String(raw.scale).trim() !== '';
    return { ...raw, id: String(raw.id || `point_${index + 1}`), name: String(raw.name || `点位 ${index + 1}`), typeId: String(raw.typeId || fallbackTypeId), position: markerVector(raw.position), scale: hasScale ? markerNumber(raw.scale, 1) : null, offset: raw.offset === null || raw.offset === undefined ? null : markerVector(raw.offset), color: raw.color ? String(raw.color) : null, visible: raw.visible !== false };
}
export const markerTypes = (config: Config): MarkerType[] => markerRows(config.types).map(normalizeMarkerType);
export function markerPoints(config: Config): MarkerPoint[] {
    const fallback = markerTypes(config)[0]?.id || 'default';
    return markerRows(config.points).map((row, index) => normalizeMarkerPoint(row, index, fallback));
}
export function markerTarget(session: W3DSession, id: string): W3DComponent {
    const component = session.getSnapshot().document.components.find(item => item.id === id);
    if (!component || component.type !== 'PointTypeMarkerManager') throw new Error('多类型点位组件已移除');
    if (component.locked) throw new Error('请先解锁多类型点位组件');
    return component;
}
export function saveMarkerType(session: W3DSession, componentId: string, id: string, draft: Config, expected: unknown): string {
    const component = markerTarget(session, componentId), types = markerTypes(component.config), index = types.findIndex(row => row.id === id);
    if (index < 0) throw new Error('类型已移除');
    if (markerRows(component.config.types)[index] !== expected) throw new Error('类型已被其他操作修改，请重新打开');
    const current = types[index], nextId = String(draft.id || '').trim() || id;
    if (types.some(row => row.id === nextId && row.id !== id)) throw new Error('类型 ID 已存在');
    const next = normalizeMarkerType({ ...current, ...draft, id: nextId, name: String(draft.name || current.name || id), resourceUrl: String(draft.resourceUrl || '').trim(), size: markerNumber(draft.size, 1), scale: markerNumber(draft.scale, 1) });
    const rawTypes = markerRows(component.config.types).map((row, at) => at === index ? next : row) as Config[];
    const currentPoints = markerPoints(component.config);
    const points = markerRows(component.config.points).map((row, at) => currentPoints[at].typeId === id && nextId !== id ? { ...asRecord(row), typeId: nextId } : row) as Config[];
    const typeStateStyles = { ...asRecord(component.config.typeStateStyles) };
    if (id !== nextId && Object.hasOwn(typeStateStyles, id)) { typeStateStyles[nextId] = typeStateStyles[id]; delete typeStateStyles[id]; }
    session.execute({ type: 'update_marker_types', id: componentId, types: rawTypes, points, typeStateStyles });
    return nextId;
}
export function removeMarkerType(session: W3DSession, componentId: string, id: string): void {
    const component = markerTarget(session, componentId), types = markerTypes(component.config), points = markerPoints(component.config);
    const fallback = types.find(row => row.id !== id)?.id || 'default';
    session.execute({ type: 'update_marker_types', id: componentId,
        types: markerRows(component.config.types).filter((_, index) => types[index].id !== id) as Config[],
        points: markerRows(component.config.points).map((row, index) => points[index].typeId === id ? { ...asRecord(row), typeId: fallback } : row) as Config[],
        typeStateStyles: asRecord(component.config.typeStateStyles) });
}
export function saveMarkerPoint(session: W3DSession, componentId: string, id: string, draft: Config, expected: unknown): string {
    const component = markerTarget(session, componentId), points = markerPoints(component.config), index = points.findIndex(row => row.id === id);
    if (index < 0) throw new Error('点位已移除');
    if (markerRows(component.config.points)[index] !== expected) throw new Error('点位已被其他操作修改，请重新打开');
    const current = points[index], nextId = String(draft.id || '').trim() || id, nextTypeId = String(draft.typeId || '').trim() || current.typeId;
    if (points.some(row => row.id === nextId && row.id !== id)) throw new Error('点位 ID 已存在');
    if (!markerTypes(component.config).some(row => row.id === nextTypeId)) throw new Error('点位类型不存在');
    const next = normalizeMarkerPoint({ ...current, ...draft, id: nextId, name: String(draft.name || '').trim() || current.name, typeId: nextTypeId, color: String(draft.color || '').trim() || null });
    session.execute({ type: 'update_component', id: componentId, config: { points: markerRows(component.config.points).map((row, at) => at === index ? next : row) } });
    return nextId;
}
export function updateMarkerPosition(session: W3DSession, componentId: string, id: string, change: (position: number[]) => number[]): void {
    const component = markerTarget(session, componentId), points = markerPoints(component.config), index = points.findIndex(row => row.id === id);
    if (index < 0) throw new Error('点位已移除');
    session.execute({ type: 'update_component', id: componentId, config: { points: markerRows(component.config.points).map((row, at) => at === index ? { ...asRecord(row), position: change(points[index].position) } : row) } });
}
export function supportedMarkerImage(url: string): boolean {
    const path = url.trim().toLowerCase().split('?')[0].split('#')[0];
    return /\.(jpg|jpeg|png|webp|gif|bmp|svg)$/.test(path);
}
export function sortedMarkerPoints(points: MarkerPoint[], keyword: string, sort: string): MarkerPoint[] {
    const query = keyword.trim().toLowerCase();
    const rows = points.filter(row => !query || [row.id, row.name, row.typeId].some(value => value.toLowerCase().includes(query)));
    const key = sort.startsWith('id_') ? 'id' : 'name', direction = sort.endsWith('_desc') ? -1 : 1;
    return rows.sort((a, b) => direction * a[key].localeCompare(b[key], 'zh-CN'));
}
