import { asRecord, vector3, type CanvasSubSelection, type Config, type W3DComponent, type W3DSession } from '../../core/index.js';
import { markerContextTypes, type CanvasHit, type CanvasPick } from '../../runtime/canvas/picking.js';

export interface CanvasContext { componentId: string; componentType: string; pointId: string; meshName: string; meshMeta: CanvasHit['meshMeta']; worldPoint: number[] | null }
export function canvasContext(pick: CanvasPick, components: W3DComponent[], selectedId: string | null, subSelection: CanvasSubSelection | null): { context: CanvasContext | null; candidates: CanvasHit[] } {
    const selected = components.find(item => item.id === selectedId), first = pick.hits[0], hit = components.find(item => item.id === first?.componentId);
    const capable = (component: W3DComponent | undefined) => component && (component.type === 'ModelLoader' || markerContextTypes.includes(component.type));
    const component = selected && markerContextTypes.includes(selected.type) && (!hit || hit.id === selected.id || ['ModelLoader', 'GaussianSplatLoader'].includes(hit.type)) ? selected : capable(hit) ? hit : capable(selected) ? selected : null;
    const stored = subSelection?.componentId === component?.id && subSelection?.targetType === 'marker-point' ? subSelection.targetId : '';
    return { context: component ? { componentId: component.id, componentType: component.type, pointId: first?.componentId === component.id ? first.pointId : stored, meshName: first?.componentId === component.id ? first.meshName : '', meshMeta: first?.componentId === component.id ? first.meshMeta : null, worldPoint: pick.worldPoint } : null,
        candidates: pick.hits.filter((hit, index, hits) => hits.findIndex(item => item.componentId === hit.componentId) === index) };
}
export function quickMarkerPoint(component: W3DComponent, position: number[]): Config {
    const points = Array.isArray(component.config.points) ? component.config.points as Config[] : [], camera = component.type === 'CameraPointManager';
    const names = new Set(points.map(point => String(point?.name || '').toLowerCase())), base = camera ? '摄像头点位' + (points.length + 1) : '点位 ' + (points.length + 1);
    let name = base, suffix = 1; while (names.has(name.toLowerCase())) name = base + suffix++;
    const xyz = vector3(position).map(value => Math.round(value * 10000) / 10000), types = Array.isArray(component.config.types) ? component.config.types : [];
    const fallback = String(asRecord(types[0]).id || 'default');
    return camera ? { id: crypto.randomUUID(), name, position: xyz, type: Object.keys(asRecord(component.config.typeStyles))[0] || fallback, vendor: 'generic', videoUrl: '', videoFormat: 'hls', videoInfo: [] }
        : { id: crypto.randomUUID(), name, position: xyz, typeId: fallback, scale: null, offset: null, color: null, visible: true };
}
export function changeContextPoint(session: W3DSession, context: CanvasContext, action: 'add' | 'delete'): string | null {
    const component = session.getSnapshot().document.components.find(item => item.id === context.componentId);
    if (!component || !markerContextTypes.includes(component.type)) throw new Error('点位组件已移除');
    const points = Array.isArray(component.config.points) ? component.config.points : [];
    if (action === 'add') {
        if (!context.worldPoint) throw new Error('未获取到有效坐标，无法新增点位');
        const point = quickMarkerPoint(component, context.worldPoint);
        session.execute({ type: 'update_component', id: component.id, config: { points: [...points, point] } });
        session.setCanvasSubSelection({ componentId: component.id, targetType: 'marker-point', targetId: String(point.id) });
        return String(point.id);
    }
    const next = points.filter(point => String(asRecord(point).id ?? '') !== context.pointId);
    if (!context.pointId || next.length === points.length) throw new Error('点位不存在或已被删除');
    session.execute({ type: 'update_component', id: component.id, config: { points: next } });
    session.setCanvasSubSelection(null); session.select(component.id); return null;
}
