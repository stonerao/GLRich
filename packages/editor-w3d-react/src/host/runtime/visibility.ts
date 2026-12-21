import type { CliRuntimeLayerResult, CliRuntimeLayerVisibility } from '@w3d/contracts/schemas';
import type { W3DRuntime } from '../../runtime/scene.js';
import { requirePreviewScene } from './camera.js';

export function applyPreviewComponentVisibility(runtime: W3DRuntime, { componentId, visible }: CliRuntimeLayerVisibility): CliRuntimeLayerResult {
    const scene = requirePreviewScene(runtime);
    if (!runtime.setPreviewComponentVisibility(componentId, visible)) return { ok: false };
    scene.renderOnce();
    return { ok: true, visible, mounted: true };
}

export function readPreviewComponentVisibility(runtime: W3DRuntime, componentId: string): CliRuntimeLayerResult {
    requirePreviewScene(runtime);
    const state = runtime.inspectPreviewComponentVisibility(componentId);
    return state ? { ok: true, ...state } : { ok: false };
}
