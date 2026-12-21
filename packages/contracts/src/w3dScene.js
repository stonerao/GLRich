import { w3dCameraDefaults } from './w3dCamera.js';

export const w3dGradientDefaults = { gradientTop: '#87ceeb', gradientBottom: '#ffffff' };

export const w3dSceneDefaults = {
    renderer: { antialias: true, alpha: true, outputColorSpace: 'srgb', maxPixelRatio: 2, shadowEnabled: true },
    camera: w3dCameraDefaults,
    controls: {
        enableDamping: true, dampingFactor: 0.05, enableZoom: true, enableRotate: true, enablePan: true,
        minDistance: 1, maxDistance: 1000, autoRotate: false, autoRotateSpeed: 2, screenSpacePanning: true,
        panSpeed: 1, zoomSpeed: 1, rotateSpeed: 1, minPolarAngle: 0, maxPolarAngle: Math.PI,
    },
    lighting: {
        ambient: { enabled: true, color: '#ffffff', intensity: 0.6 },
        directional: { enabled: true, color: '#ffffff', intensity: 0.8, position: [10, 10, 5], castShadow: true },
    },
    background: { type: 'color', color: '#151a2b' },
    helpers: { grid: { enabled: true, size: 200, divisions: 30, color: '#888888', hideInPreview: true }, axes: { enabled: false, size: 5 } },
    performance: { maxFPS: 60, pauseWhenHidden: true, backgroundFPS: 1 },
    loading: { enabled: true, effect: 'spinner', readinessTimeoutMs: 300000 },
};

/** @param {Record<string, unknown>} project */
export function w3dSceneStorageKey(project) {
    return project.scene == null && project.sceneConfig != null ? 'sceneConfig' : 'scene';
}

/** @param {Record<string, unknown>} background */
export function w3dBackgroundTransparent(background) {
    const type = String(background.type || '').toLowerCase();
    return type === 'transparent' || type === 'none' || background.transparent === true;
}
