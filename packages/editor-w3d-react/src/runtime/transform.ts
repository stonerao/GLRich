import type { Scene, Component } from '@w3d/engine';
import type { TransformControls } from '@w3d/components/TransformControls';
import type { TransformControls as ThreeTransformControls } from 'three/addons/controls/TransformControls.js';
import { Euler, Matrix4, Object3D, Quaternion, Vector3 } from 'three';
import { scaleValue, vector3, type Config, type W3DComponent } from '../core/index.js';

export type ComponentTransformMode = 'translate' | 'rotate' | 'scale';
export const transformableTypes = ['ModelLoader', 'GaussianSplatLoader', 'Light', 'Camera', 'GridHelper', 'ParticleSystem', 'FireEffect', 'AreaBlock', 'PathAnimation', 'MultiPathAnimation', 'TrajectoryMove', 'InspectionPatrol', 'MigrationLine', 'Label3D', 'MarkArea', 'MarkLine', 'MarkPoint', 'Mesh', 'ExtrudedPolygon',
    'InstancedModel', 'StationTicketGates', 'StationDepartureBoards', 'StationServiceDesks'];
export interface ComponentTransform { componentId: string; config: Config; patch: Config }
export interface TransformTarget { component: W3DComponent; instance: Component; object: Object3D }
export function componentTransformRoot(instance: Component): Object3D | null {
    const target = instance as Component & { group?: Object3D; object3d?: Object3D; mesh?: Object3D };
    return target.componentScene?.children.length ? target.componentScene : target.group || target.object3d || target.mesh || (target.children?.length ? target : target.componentScene || target);
}
export function authorTransform(component: W3DComponent): { position: number[]; rotation: number[]; scale: number[]; uniform: boolean } {
    const scale = scaleValue(component.config.scale), uniform = typeof scale === 'number' || component.type === 'ModelLoader';
    return { position: vector3(component.config.position), rotation: vector3(component.config.rotation), scale: typeof scale === 'number' ? [scale, scale, scale] : uniform ? [scale[0], scale[0], scale[0]] : scale, uniform };
}
export function componentTransformPatch(component: W3DComponent, object: Object3D): Config {
    const before = authorTransform(component), patch: Config = {}, close = (a: number[], b: number[]) => a.every((value, index) => Math.abs(value - b[index]) <= 1e-5);
    const euler = new Euler().setFromQuaternion(object.quaternion, 'XYZ'), position = object.position.toArray(), rotation = [euler.x, euler.y, euler.z], scale = object.scale.toArray();
    if (!close(position, before.position)) patch.position = position;
    if (object.quaternion.angleTo(new Quaternion().setFromEuler(new Euler(before.rotation[0], before.rotation[1], before.rotation[2]))) > 1e-5) patch.rotation = rotation;
    if (!close(scale, before.scale)) patch.scale = before.uniform ? scale[0] : scale;
    return patch;
}
export function createComponentTransform(scene: Scene, register: () => Promise<void>, resolve: () => TransformTarget | null, commit: (value: ComponentTransform) => void, report: (message: string) => void, started: () => void) {
    const proxy = new Object3D(), name = '__react_component_transform_' + crypto.randomUUID();
    proxy.userData.__editorIgnoreRaycast = true;
    let control: TransformControls | null = null, loading: Promise<void> | null = null, disposed = false, mode: ComponentTransformMode = 'translate';
    let drag: { target: TransformTarget; matrix: Matrix4; proxy: Matrix4; position: Vector3; quaternion: Quaternion; scale: Vector3 } | null = null;
    const threeControl = () => control?.getControl() as unknown as ThreeTransformControls | null;
    const restore = (state: NonNullable<typeof drag>) => { state.target.object.position.copy(state.position); state.target.object.quaternion.copy(state.quaternion); state.target.object.scale.copy(state.scale); state.target.object.updateMatrix(); };
    const adopt = (target: TransformTarget) => {
        const config = authorTransform(target.component);
        proxy.position.fromArray(config.position); proxy.rotation.set(config.rotation[0], config.rotation[1], config.rotation[2]); proxy.scale.fromArray(config.scale); proxy.updateMatrix();
        if (proxy.parent !== target.object.parent) target.object.parent?.add(proxy);
    };
    const cancel = () => {
        const pending = drag; drag = null;
        if (pending) restore(pending);
        const active = threeControl(); if (active) active.dragging = false;
        const target = resolve(); if (target) adopt(target);
        scene.getRuntimeService('render').invalidate('component-transform-cancel');
    };
    const changed = ({ dragging }: { dragging: boolean }) => {
        const target = resolve();
        if (dragging) {
            if (!target) { cancel(); return; }
            target.object.updateMatrix(); proxy.updateMatrix();
            drag = { target, matrix: target.object.matrix.clone(), proxy: proxy.matrix.clone(), position: target.object.position.clone(), quaternion: target.object.quaternion.clone(), scale: target.object.scale.clone() };
            started(); return;
        }
        const pending = drag; drag = null;
        if (!pending) return;
        const valid = target && target.component.config === pending.target.component.config && target.object === pending.target.object;
        const patch = valid ? componentTransformPatch(target.component, proxy) : {};
        restore(pending);
        try { if (valid && Object.keys(patch).length) commit({ componentId: target.component.id, config: pending.target.component.config, patch }); }
        catch (reason) { report(reason instanceof Error ? reason.message : '组件变换保存失败'); }
        refresh();
    };
    const preview = () => {
        if (!drag) return;
        const active = threeControl();
        if (mode === 'scale' && authorTransform(drag.target.component).uniform && active?.axis) {
            const axis = active.axis.includes('X') ? 'x' : active.axis.includes('Y') ? 'y' : 'z'; proxy.scale.setScalar(proxy.scale[axis]);
        }
        proxy.updateMatrix();
        // 手柄使用作者变换；预览只把增量施加到运行根，避免 fit 缩放或子模型变换被重复保存。
        const matrix = new Matrix4().copy(proxy.matrix).multiply(new Matrix4().copy(drag.proxy).invert()).multiply(drag.matrix);
        matrix.decompose(drag.target.object.position, drag.target.object.quaternion, drag.target.object.scale); drag.target.object.updateMatrix();
        scene.getRuntimeService('render').invalidate('component-transform-preview');
    };
    const refresh = () => {
        if (disposed) return;
        const target = resolve();
        if (drag && (!target || target.component.config !== drag.target.component.config || target.object !== drag.target.object)) cancel();
        if (!target) { control?.detach(); proxy.removeFromParent(); return; }
        if (drag) return;
        adopt(target);
        if (control) { if (control.getAttachedObject() !== proxy) control.attach(proxy); return; }
        if (loading) return;
        loading = register().then(async () => {
            if (disposed) return;
            control = await scene.add('TransformControls', { name, mode, size: 1, space: 'world', disableOrbitOnDrag: true }) as unknown as TransformControls;
            if (disposed) { scene.remove(name); control = null; return; }
            threeControl()?.getHelper().traverse((object: Object3D) => { object.userData.__editorIgnoreRaycast = true; });
            control.on('dragging-changed', changed); control.on('object-change', preview); refresh();
        }).catch(reason => { if (!disposed) report(reason instanceof Error ? reason.message : '组件变换控件加载失败'); }).finally(() => { loading = null; });
    };
    return { refresh, dragging: () => Boolean(drag), cancel,
        setMode(next: ComponentTransformMode) { if (next === mode) return; cancel(); mode = next; control?.setMode(next); refresh(); },
        async dispose() { disposed = true; cancel(); proxy.removeFromParent(); await loading; if (control) { control.off('dragging-changed', changed); control.off('object-change', preview); scene.remove(name); control = null; } }
    };
}
