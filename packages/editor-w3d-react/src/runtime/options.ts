import { asRecord, mergeConfig, type Config } from '../core/index.js';
import { w3dBackgroundTransparent, w3dSceneDefaults } from '@w3d/contracts';
import { ACESFilmicToneMapping, CineonToneMapping, LinearToneMapping, NoToneMapping, ReinhardToneMapping } from 'three';

export const sceneDefaults: Config = w3dSceneDefaults;
const toneMappingAliases: Record<string, number> = { none: NoToneMapping, linear: LinearToneMapping, reinhard: ReinhardToneMapping, cineon: CineonToneMapping, aces: ACESFilmicToneMapping };
export function rendererOptions(config: Config) { return { ...config, outputColorSpace: config.outputColorSpace === 'linear' ? 'srgb-linear' : config.outputColorSpace,
    toneMapping: typeof config.toneMapping === 'string' ? toneMappingAliases[config.toneMapping] ?? config.toneMapping : config.toneMapping }; }
export function rendererContextKey(scene: Config, modelCacheEnabled = false) { const renderer = asRecord(scene.renderer), cache = asRecord(scene.indexedDB); return JSON.stringify([renderer.antialias !== false, renderer.alpha !== false, modelCacheEnabled && cache.enabled === true ? cache : null]); }
export function sceneBackgroundTransparent(scene: Config) { return w3dBackgroundTransparent(asRecord(scene.background)); }
export function sceneOptions(config: Config, modelCacheEnabled = false) {
    const merged = mergeConfig(sceneDefaults, config);
    const camera = asRecord(merged.camera);
    const lookAt = Array.isArray(camera.lookAt) ? camera.lookAt : [0, 0, 0];
    const cache = asRecord(merged.indexedDB);
    return { ...merged, renderer: rendererOptions(asRecord(merged.renderer)), lights: merged.lighting, isResize: false, indexedDB: modelCacheEnabled && cache.enabled === true ? cache : undefined,
        controls: { ...asRecord(merged.controls), target: { x: lookAt[0], y: lookAt[1], z: lookAt[2] } } };
}
