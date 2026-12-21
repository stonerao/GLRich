import { cliRuntimeCameraSchema, cliRuntimeObservedCameraSchema, type CliRuntimeCamera, type CliRuntimeCameraFocusResult, type CliRuntimeCameraInspectResult } from '@w3d/contracts/schemas';
import { Frustum, MathUtils, Matrix4, Sphere, Vector3 } from 'three';
import { asRecord } from '../../core/index.js';
import type { W3DRuntime } from '../../runtime/scene.js';

export function requirePreviewScene(runtime: W3DRuntime) {
    const scene = runtime.getScene();
    if (!scene?.isInitialized || !scene.isRunning || scene.options.isRendering === false || scene.renderer.instance.getContext().isContextLost()) {
        throw new Error('三维场景渲染尚未就绪');
    }
    return scene;
}

export function applyPreviewCamera(runtime: W3DRuntime, preset: CliRuntimeCamera): CliRuntimeCamera {
    const scene = requirePreviewScene(runtime);
    const { projection, lookAt, ...camera } = cliRuntimeCameraSchema.parse(preset);
    const [x, y, z] = lookAt;
    scene.camera.updateConfig({ ...camera, lookAt, type: projection });
    scene.controls.updateConfig({ target: { x, y, z } });
    scene.controls.instance.update();
    scene.renderOnce();
    return readPreviewCamera(runtime);
}

function readPreviewCamera(runtime: W3DRuntime) {
    const measured = asRecord(runtime.captureCamera().camera);
    return cliRuntimeCameraSchema.parse({
        projection: measured.type, position: measured.position, lookAt: measured.lookAt,
        zoom: measured.zoom, fov: measured.fov, orthographicSize: measured.orthographicSize,
    });
}

export function inspectPreviewCamera(runtime: W3DRuntime): CliRuntimeCameraInspectResult {
    const scene = requirePreviewScene(runtime);
    const camera = scene.camera.instance;
    const pose = {
        position: camera.getWorldPosition(new Vector3()).toArray(),
        lookAt: scene.controls.instance.target.toArray(),
        direction: camera.getWorldDirection(new Vector3()).toArray(),
        zoom: camera.zoom,
    };
    const observed = cliRuntimeObservedCameraSchema.safeParse('getEffectiveFOV' in camera
        ? { ...pose, projection: 'perspective', fov: camera.fov }
        : { ...pose, projection: 'orthographic', orthographicSize: camera.top - camera.bottom });
    return observed.success ? { ok: true, camera: observed.data } : { ok: false };
}

export function focusPreviewComponent(runtime: W3DRuntime, componentId: string): CliRuntimeCameraFocusResult {
    const scene = requirePreviewScene(runtime);
    const bounds = runtime.getPreviewComponentBounds(componentId);
    if (!bounds) return { ok: false };
    const sphere = bounds.getBoundingSphere(new Sphere());
    const camera = scene.camera.instance;
    const controls = scene.controls.instance;
    const radius = Math.max(sphere.radius, 0.01) * 1.15;
    const previous = readPreviewCamera(runtime);
    let distance = Math.max(controls.minDistance, camera.near + radius);
    const pose = { ...previous, lookAt: sphere.center.toArray() };
    if ('getEffectiveFOV' in camera) {
        const halfFov = MathUtils.degToRad(camera.getEffectiveFOV()) / 2;
        const halfAngle = Math.atan(Math.tan(halfFov) * Math.min(1, camera.aspect));
        distance = Math.max(distance, radius / Math.sin(halfAngle));
    } else {
        const aspect = (camera.right - camera.left) / (camera.top - camera.bottom);
        pose.orthographicSize = 2 * radius * camera.zoom / Math.min(1, aspect);
    }
    if (distance > controls.maxDistance || distance + radius >= camera.far) return { ok: false };
    pose.position = sphere.center.clone().addScaledVector(scene.camera.getDirection(), -distance).toArray();
    const planned = cliRuntimeCameraSchema.safeParse(pose);
    if (!planned.success) return { ok: false };

    const measured = applyPreviewCamera(runtime, planned.data);
    camera.updateMatrixWorld();
    const frustum = new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    // 控制器约束或场景回调可能调整请求的姿态，按渲染相机确认整个目标范围。
    if (!measured.projection || !frustum.planes.every(plane => plane.distanceToPoint(sphere.center) >= sphere.radius)) {
        applyPreviewCamera(runtime, previous);
        return { ok: false };
    }
    return { ok: true, camera: { ...measured, projection: measured.projection } };
}
