import { configureModelSurface, configureProduction, configureVegetation, configureWalk, createComponentMetadata, validateBakedLightingConfig, validateCameraPointNames, validateCameraPoints, validateIndustrialTracking, validateSkyConfig, validateVisualConfig, type ComponentConfigField } from '@w3d/components/catalog';
import { asRecord, mergeConfig, readPath } from './document.js';
import type { Config, W3DComponent } from './types.js';

function touches(patch: Config, path: string): boolean {
    let value: unknown = patch;
    for (const key of path.split('.')) {
        if (!value || typeof value !== 'object' || Array.isArray(value)) return true;
        if (!Object.hasOwn(value, key)) return false;
        value = (value as Config)[key];
    }
    return true;
}

export function validatePropertyValue(field: ComponentConfigField, value: unknown): void {
    const label = field.label || field.key;
    if (field.type === 'points2d' && (!Array.isArray(value) || value.length < 3)) throw new Error('轮廓点至少需要 3 个点');
    if (value === undefined || value === null || value === '') {
        if (field.required) throw new Error(label + ' 是必填项');
        return;
    }
    const type = field.type;
    const validType = type === 'number' ? typeof value === 'number' && !Number.isNaN(value)
        : type === 'array' ? Array.isArray(value)
            : type === 'object' ? typeof value === 'object' && !Array.isArray(value)
                : ['string', 'boolean', 'function'].includes(type) ? typeof value === type : true;
    if (!validType) throw new Error(label + ' 类型错误，期望 ' + type);
    const size = typeof value === 'number' ? value : typeof value === 'string' || Array.isArray(value) ? value.length : undefined;
    const unit = typeof value === 'string' ? '长度' : Array.isArray(value) ? '数量' : '';
    if (size !== undefined && field.min !== undefined && size < field.min) throw new Error(label + ' ' + unit + '不能小于 ' + field.min);
    if (size !== undefined && field.max !== undefined && size > field.max) throw new Error(label + ' ' + unit + '不能大于 ' + field.max);
    if (field.validator) {
        const result = field.validator(value, { [field.key]: value });
        if (result !== true) throw new Error(typeof result === 'string' && result ? result : label + ' 验证失败');
    }
}

export function validatedComponentConfig(component: W3DComponent, patch: Config): Config {
    const metadata = createComponentMetadata(component.type);
    const base = { ...component.config };
    const transforms = ['position', 'rotation', 'scale'].filter(key => Object.hasOwn(patch, key));
    for (const key of transforms) {
        if (!Object.hasOwn(base, key) && Array.isArray(metadata?.defaultConfig?.[key])) base[key] = metadata.defaultConfig[key];
    }
    const next = mergeConfig(base, patch);
    for (const key of transforms) {
        const value = next[key];
        if (!Array.isArray(base[key]) && !Array.isArray(metadata?.defaultConfig?.[key])) continue;
        if (key === 'scale' && typeof value === 'number' && Number.isFinite(value)) continue;
        if (!Array.isArray(value) || value.length !== 3 || !value.every(axis => typeof axis === 'number' && Number.isFinite(axis))) {
            throw new Error(key + ' 必须包含三个有限的坐标值');
        }
    }
    for (const field of metadata?.configSchema || []) {
        if (!['position', 'rotation', 'scale'].includes(field.key) && touches(patch, field.key)) validatePropertyValue(field, readPath(next, field.key));
    }
    // 与旧属性面板一样，仅在编辑晴空约束字段时校验完整的候选配置。
    if (component.type === 'WeatherClouds' && (touches(patch, 'sky.pmrem') || touches(patch, 'sky.pixelRatioMode'))) {
        validateSkyConfig(mergeConfig(metadata?.defaultConfig || {}, next).sky);
    }
    if (component.type === 'WeatherLighting' && (touches(patch, 'visual') || touches(patch, 'visualPreset'))) {
        validateVisualConfig(mergeConfig(metadata?.defaultConfig || {}, next));
    }
    if (component.type === 'FirstPersonControls' && touches(patch, 'walk')) configureWalk(asRecord(mergeConfig(metadata?.defaultConfig || {}, next).walk));
    if (component.type === 'InstancedVegetation') configureVegetation(next);
    if (component.type === 'ProductionFlow') configureProduction(next);
    if (component.type === 'ModelLoader' && ['surfaceProfile', 'replaceMaterial'].some(path => touches(patch, path))) configureModelSurface(mergeConfig(metadata?.defaultConfig || {}, next));
    if (component.type === 'ModelLoader' && touches(patch, 'bakedLighting')) validateBakedLightingConfig(mergeConfig(asRecord(metadata?.defaultConfig?.bakedLighting), asRecord(next.bakedLighting)), asRecord(patch.bakedLighting));
    if (component.type === 'RealtimeEntityTracker' && touches(patch, 'industrial')) validateIndustrialTracking(asRecord(mergeConfig(metadata?.defaultConfig || {}, next).industrial));
    if (component.type === 'CameraPointManager') {
        if (touches(patch, 'points')) validateCameraPointNames(Array.isArray(next.points) ? next.points as Config[] : []);
        if (asRecord(next.industrial).enabled && ['points', 'cad', 'industrial'].some(path => touches(patch, path))) validateCameraPoints(next.points, String(asRecord(next.cad).sourceHash || ''));
    }
    return next;
}
