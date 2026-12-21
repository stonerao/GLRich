import type { Scene } from '@w3d/engine';
import type { W3DActionHandlers } from '@w3d/agent';
import type { RuntimeActionOptions } from './runtime-actions.js';

export interface RuntimeCameraRequest {
    type: 'update_camera';
    config: { position?: [number, number, number]; lookAt?: [number, number, number] };
}

function vector(value: unknown): [number, number, number] {
    const values = Array.isArray(value) ? value : value && typeof value === 'object'
        ? [(value as Record<string, unknown>).x, (value as Record<string, unknown>).y, (value as Record<string, unknown>).z] : [];
    if (values.length !== 3 || !values.every((item) => typeof item === 'number' && Number.isFinite(item))) {
        throw new Error('相机坐标必须包含三个有限数字');
    }
    return [values[0] as number, values[1] as number, values[2] as number];
}

export function createRuntimeCameraHandlers(scene: Scene, options: RuntimeActionOptions): W3DActionHandlers {
    return {
        update_camera: async ({ position, lookAt }) => {
            const camera = scene.camera;
            const controls = scene.controls;
            if (!scene.isInitialized || !camera) return { success: false, message: '场景相机尚未初始化' };
            const config: RuntimeCameraRequest['config'] = {};
            if (position !== undefined) config.position = vector(position);
            if (lookAt !== undefined) config.lookAt = vector(lookAt);
            if (!Object.keys(config).length) return { success: false, message: '请提供 position 或 lookAt' };
            if (await options.authorizeMutation?.({ type: 'update_camera', config: structuredClone(config) }) !== true) {
                return { success: false, message: '宿主未授权相机变更' };
            }
            if (!scene.isInitialized || scene.camera !== camera || scene.controls !== controls) {
                return { success: false, stale: true, message: '场景相机或控制器已变化' };
            }
            camera.updateConfig(config);
            if (config.lookAt && controls) {
                const [x, y, z] = config.lookAt;
                controls.updateConfig({ target: { x, y, z } });
                controls.instance?.update?.();
            }
            return { success: true, data: camera.getConfig() };
        }
    };
}
