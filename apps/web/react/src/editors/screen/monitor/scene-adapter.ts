export interface SceneEntitySource { ref: string; name: string; type: string }
export interface SceneEntitySelection { featureRef: string; entityRef: string | null; clearedEntityRef?: string }
export function sceneComponentType(component: any): string {
    const registry: Map<string, unknown> | undefined = component?.scene?.componentManager?.registry;
    if (!registry) return '';
    const types = [...registry].filter(([, constructor]) => constructor === component.constructor).map(([type]) => type);
    return types.length === 1 ? types[0] : '';
}
export const sceneFeatureRef = (component: any) => String(component.config?.id || component.name);
export function supportsEntitySelection(component: any) { return ['RealtimeEntityTracker', 'PointTypeMarkerManager', 'CameraPointManager'].includes(sceneComponentType(component)); }
export function sceneEntities(scene: any): any[] { return [...(scene?.componentManager?.components || scene?.components || new Map()).values()].filter(supportsEntitySelection); }
export function sceneEntitySources(scene: any): SceneEntitySource[] { return sceneEntities(scene).map(component => ({ ref: sceneFeatureRef(component), name: component.name, type: sceneComponentType(component) })); }
export async function selectSceneEntity(scene: any, component: any, entityRef: string, focus: boolean) {
    const type = sceneComponentType(component); if (!supportsEntitySelection(component)) throw new Error('目标尚未提供实体选择适配');
    let target;
    if (type === 'RealtimeEntityTracker') {
        if (!component.getEntity(entityRef)) throw new Error('目标场景中没有此实体');
        if (!component.selectEntity(entityRef)) throw new Error('实体选择失败');
        if (!focus) return;
        target = component.entities.get(entityRef).group.getWorldPosition(scene.camera.instance.position.clone());
    } else if (type === 'CameraPointManager') {
        if (!component.getPoints().some((point: any) => String(point.id) === entityRef)) throw new Error('目标场景中没有此摄像头');
        if (focus && !await component.focusPoint(entityRef)) throw new Error('摄像头点位尚未就绪');
        return;
    } else {
        const point = component.getAllPoints().find((item: any) => String(item.id) === entityRef); if (!point) throw new Error('目标场景中没有此点位');
        if (!component.setPointState(entityRef, 'click', true)) throw new Error('点位选择失败'); if (!focus) return;
        const local = point.position; if (!Array.isArray(local) || local.length !== 3 || !local.every(Number.isFinite)) throw new Error('点位没有有效的场景坐标');
        component.componentScene.updateWorldMatrix(true, false); target = component.componentScene.localToWorld(scene.camera.instance.position.clone().fromArray(local));
    }
    const camera = scene.camera.instance, controls = scene.controls.instance, offset = camera.position.clone().sub(controls.target); camera.position.copy(target).add(offset); controls.target.copy(target); controls.update();
}
export function bindSceneEntitySelections(getScene: () => any, listener: (event: SceneEntitySelection) => void, options: { emitRepeated?: boolean; emitRemoval?: boolean } = {}) {
    const bindings = new Map<any, { off: () => void; selected?: string | null }>();
    const sync = () => {
        const current = new Set(sceneEntities(getScene()));
        for (const [component, binding] of bindings) if (!current.has(component)) {
            binding.off(); bindings.delete(component);
            if (options.emitRemoval) listener({ featureRef: sceneFeatureRef(component), entityRef: null });
        }
        for (const component of current) {
            if (bindings.has(component)) continue;
            const type = sceneComponentType(component), tracker = type === 'RealtimeEntityTracker', camera = type === 'CameraPointManager', event = tracker ? 'entitySelected' : camera ? 'cameraPointClick' : 'pointClick';
            const callback = (data: any) => {
                const id = tracker ? data?.id : data?.pointId, selected = tracker ? data?.entity !== null : camera || component._clickedPointIds.has(String(id));
                const entityRef = selected && id !== undefined && id !== null && String(id) !== '' ? String(id) : null, binding = bindings.get(component);
                if (!binding || binding.selected === entityRef && !options.emitRepeated) return;
                const clearedEntityRef = entityRef === null ? tracker ? binding.selected : id !== undefined && id !== null && String(id) !== '' ? String(id) : null : null;
                binding.selected = entityRef; listener({ featureRef: sceneFeatureRef(component), entityRef, ...(clearedEntityRef ? { clearedEntityRef } : {}) });
            };
            component.on(event, callback); bindings.set(component, { off: () => component.off(event, callback) });
        }
    };
    sync(); return { sync, dispose: () => { for (const binding of bindings.values()) binding.off(); bindings.clear(); } };
}
