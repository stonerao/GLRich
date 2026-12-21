import type { Component, Scene } from '@w3d/engine';
import { getModelHitIdentity } from '@w3d/engine';
import type { Intersection, Object3D } from 'three';
import { asRecord, type CanvasSubSelection, type W3DComponent } from '../../core/index.js';

export interface CanvasIntersection extends Intersection { pointId?: unknown; componentId?: string }
export interface CanvasHit { componentId: string; componentName: string; componentType: string; pointId: string; meshName: string; meshMeta: { meshName: string; nodePath: string; rawName: string } | null }
export interface CanvasPick { hits: CanvasHit[]; worldPoint: number[] | null }
export const markerContextTypes = ['CameraPointManager', 'PointTypeMarkerManager'];
export function visibleCanvasHit(object: Object3D | null): boolean {
    while (object) { if (!object.visible || object.userData.__editorIgnoreRaycast || object.userData.w3dManifestPickable === false) return false; object = object.parent; }
    return true;
}
export function canvasRaycast(scene: Scene, event: MouseEvent, entries: { id: string; instance: Component; visible: boolean }[], report?: (message: string) => void): CanvasIntersection[] {
    const regular = scene.eventSystem.raycaster.raycast(event).filter(hit => visibleCanvasHit(hit.object));
    const custom: CanvasIntersection[] = [], replaced = new Set<Object3D>();
    for (const entry of entries) {
        if (!entry.visible || !visibleCanvasHit(entry.instance.componentScene)) continue;
        const instance = entry.instance as unknown as { raycast?(event: MouseEvent): CanvasIntersection[] | undefined };
        let hits: CanvasIntersection[] | undefined;
        try { hits = instance.raycast?.(event); } catch (reason) { report?.(reason instanceof Error ? reason.message : '组件拾取失败'); continue; }
        if (!Array.isArray(hits) || !hits.length) continue;
        for (const hit of hits) if (hit.object && hit.point) custom.push({ ...hit, componentId: entry.id });
        replaced.add(entry.instance); replaced.add(entry.instance.componentScene);
    }
    return [...regular.filter(hit => { let object: Object3D | null = hit.object; while (object) { if (replaced.has(object)) return false; object = object.parent; } return true; }), ...custom].sort((a, b) => a.distance - b.distance);
}
function inheritedValue(object: Object3D | null, keys: string[]): string {
    while (object) {
        for (const key of keys) {
            const data = object.userData, value = key === 'cameraPoint' || key === 'point' ? asRecord(data[key]).id : data[key];
            if (value !== undefined && value !== null && String(value) !== '') return String(value);
        }
        object = object.parent;
    }
    return '';
}
export function describeCanvasHit(scene: Scene, hit: CanvasIntersection, component: W3DComponent): CanvasHit {
    const pointId = markerContextTypes.includes(component.type) ? String(hit.pointId ?? inheritedValue(hit.object, component.type === 'PointTypeMarkerManager' ? ['__w3dPointTypeMarkerPointId', 'pointId'] : ['__w3dCameraPointId', 'cameraPoint', 'point'])) : '';
    const resolved = scene.eventSystem.resolveIntersectEventTarget(hit), target = asRecord(resolved.modelTarget), identity = getModelHitIdentity(resolved.object);
    let meshName = component.type === 'ModelLoader' ? String(target.meshName || identity.meshName || '') : '';
    if (meshName.startsWith('Unnamed') || meshName.startsWith('__w3d_')) meshName = '';
    return { componentId: component.id, componentName: component.name || component.type || component.id, componentType: component.type, pointId, meshName, meshMeta: meshName ? { meshName, nodePath: String(target.nodePath || identity.nodePath || ''), rawName: String(target.rawName || identity.rawName || '') } : null };
}
export function hitSubSelection(hit: CanvasHit): CanvasSubSelection | null {
    return hit.pointId ? { componentId: hit.componentId, targetType: 'marker-point', targetId: hit.pointId } : hit.meshName ? { componentId: hit.componentId, targetType: 'mesh', targetId: hit.meshName, meshMeta: hit.meshMeta || undefined } : null;
}
