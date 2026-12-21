import { asRecord, type Config } from '../../core/index.js';
import type { W3DRuntime } from '../../runtime/scene.js';
import { capturedView, vector } from '../scene/camera/views.js';

export function captureTourCamera(runtime: W3DRuntime): Config {
    const scene = runtime.getScene(); if (!scene?.camera?.instance || !scene.controls?.instance?.target) throw new Error('当前相机未就绪，无法读取视角');
    const snapshot = runtime.captureCamera(), camera = scene.camera.instance;
    return { ...snapshot, camera: { ...asRecord(snapshot.camera), near: camera.near, far: camera.far } };
}
export function capturedTourView(runtime: W3DRuntime, count: number): Config {
    const snapshot = captureTourCamera(runtime), camera = asRecord(snapshot.camera);
    return { ...capturedView(snapshot, count), near: camera.near, far: camera.far };
}
export function restoreTourCamera(runtime: W3DRuntime, snapshot: Config): void {
    const scene = runtime.getScene(); if (!scene) return;
    const camera = asRecord(snapshot.camera), target = asRecord(snapshot.controls).target ?? camera.lookAt;
    scene.camera.updateConfig(camera); const [x, y, z] = vector(target); scene.controls.instance.target.set(x, y, z); scene.controls.instance.update();
    scene.getRuntimeService('render').invalidate('camera-tour-preview');
}
