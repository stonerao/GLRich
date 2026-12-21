import type { Scene } from '@w3d/engine';
import type { TransformControls } from '@w3d/components/TransformControls';
import type { TrafficRoadsideDeviceManager } from '@w3d/components/TrafficRoadsideDeviceManager';
import { Euler, Matrix4, Quaternion, Vector3, type Object3D } from 'three';
import type { TransformControls as ThreeTransformControls } from 'three/addons/controls/TransformControls.js';
import { asRecord, type Config, type W3DComponent } from '../core/index.js';

export type TrafficTransformMode = 'translate' | 'rotate' | 'scale';
export interface TrafficTransform {
    componentId: string; config: Config;
    devices: { deviceId: string; xyz: number[]; rotation: number[]; scale: number }[];
}
export interface TrafficTarget { component: W3DComponent; instance: TrafficRoadsideDeviceManager; deviceId: string }

export function createTrafficTransform(scene: Scene, register: () => Promise<void>, resolve: () => TrafficTarget | null, commit: (value: TrafficTransform) => void, report: (message: string) => void) {
    let control: TransformControls | null = null;
    let loading: Promise<void> | null = null;
    let disposed = false;
    let mode: TrafficTransformMode = 'translate';
    const threeControl = () => control?.getControl() as unknown as ThreeTransformControls | null;
    const name = '__react_traffic_transform_' + crypto.randomUUID();
    type ObjectState = { deviceId: string; object: Object3D; position: Vector3; quaternion: Quaternion; scale: Vector3; matrix: Matrix4 };
    let drag: { target: TrafficTarget; states: ObjectState[] } | null = null;
    const matrixInRoot = (object: Object3D, root: Object3D) => {
        root.updateWorldMatrix(true, true);
        return new Matrix4().copy(root.matrixWorld).invert().multiply(object.matrixWorld);
    };
    const restore = (states: ObjectState[]) => {
        for (const state of states) {
            state.object.position.copy(state.position); state.object.quaternion.copy(state.quaternion); state.object.scale.copy(state.scale);
            state.object.updateMatrix();
        }
    };
    const cancel = () => {
        if (drag) restore(drag.states);
        drag = null;
        const activeControl = threeControl();
        if (activeControl) activeControl.dragging = false;
    };
    const changed = ({ dragging }: { dragging: boolean }) => {
        const target = resolve();
        if (dragging) {
            const selected = target?.instance.getDeviceObject(target.deviceId) as Object3D | null;
            if (!target || !selected) { cancel(); return; }
            const rows = Array.isArray(target.component.config.devices) ? target.component.config.devices : [];
            const states: ObjectState[] = [];
            for (const row of rows) {
                const deviceId = String(asRecord(row).id ?? '');
                const object = target.instance.getDeviceObject(deviceId) as Object3D | null;
                let ancestor = object;
                while (ancestor && ancestor !== selected) ancestor = ancestor.parent;
                if (!object || !ancestor) continue;
                states.push({ deviceId, object, position: object.position.clone(), quaternion: object.quaternion.clone(), scale: object.scale.clone(), matrix: matrixInRoot(object, target.instance.componentScene) });
            }
            drag = { target, states };
            return;
        }
        const pending = drag;
        drag = null;
        if (!pending) return;
        if (!target || target.instance !== pending.target.instance || target.deviceId !== pending.target.deviceId || target.component.config !== pending.target.component.config) {
            restore(pending.states); return;
        }
        const devices: TrafficTransform['devices'] = [];
        for (const state of pending.states) {
            const matrix = matrixInRoot(state.object, target.instance.componentScene);
            if (matrix.elements.every((value, index) => Math.abs(value - state.matrix.elements[index]) < 1e-8)) continue;
            const position = new Vector3(), quaternion = new Quaternion(), scale = new Vector3();
            matrix.decompose(position, quaternion, scale);
            const rotation = new Euler().setFromQuaternion(quaternion, 'XYZ');
            devices.push({ deviceId: state.deviceId, xyz: position.toArray(), rotation: [rotation.x, rotation.y, rotation.z].map(value => value * 180 / Math.PI), scale: scale.x });
        }
        try { if (devices.length) commit({ componentId: target.component.id, config: pending.target.component.config, devices }); }
        catch (reason) { restore(pending.states); report(reason instanceof Error ? reason.message : '设备变换保存失败'); }
    };
    const scaleChanged = () => {
        const active = threeControl();
        const object = control?.getAttachedObject() as Object3D | null;
        if (!drag || mode !== 'scale' || !active?.axis || !object) return;
        // 设备只保存统一缩放，任一轴手柄都同步到同一个比例。
        const axis = active.axis.includes('X') ? 'x' : active.axis.includes('Y') ? 'y' : 'z';
        object.scale.setScalar(object.scale[axis]);
        object.updateMatrix();
    };
    const refresh = () => {
        if (disposed) return;
        const target = resolve();
        if (drag && (!target || target.deviceId !== drag.target.deviceId || target.instance !== drag.target.instance || target.component.config !== drag.target.component.config)) cancel();
        const object = target?.instance.getDeviceObject(target.deviceId) as Object3D | null;
        if (!object) { control?.detach(); return; }
        if (control) { if (control.getAttachedObject() !== object) control.attach(object); return; }
        if (loading) return;
        loading = register().then(async () => {
            if (disposed) return;
            control = await scene.add('TransformControls', { name, mode, space: 'world', size: 0.8 }) as unknown as TransformControls;
            if (disposed) { scene.remove(name); control = null; return; }
            threeControl()?.getHelper().traverse((object: Object3D) => { object.userData.__editorIgnoreRaycast = true; });
            control.on('dragging-changed', changed);
            control.on('object-change', scaleChanged);
            refresh();
        }).catch(reason => { if (!disposed) report(reason instanceof Error ? reason.message : '设备变换控件加载失败'); }).finally(() => { loading = null; });
    };
    return {
        refresh,
        dragging: () => Boolean(threeControl()?.dragging),
        setMode(next: TrafficTransformMode) { cancel(); mode = next; control?.setMode(next); refresh(); },
        cancel,
        async dispose() {
            disposed = true; cancel();
            await loading;
            if (control) { control.off('dragging-changed', changed); control.off('object-change', scaleChanged); scene.remove(name); control = null; }
        }
    };
}
