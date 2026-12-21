import { createSurfaceProfileConfig } from '../../../catalog/defaults/ModelLoaderSurfaces.js';

/** @typedef {Record<string, unknown> & { match: string, meshPattern?: string, meshNames?: string[], surface?: string, roughness?: number, metalness?: number, bakeTone?: { scale?: number, saturation?: number, strength?: number } }} SurfaceRule */

export function normalizeBakeTone(value = {}) {
    const tone = { scale: 2.25, saturation: 0.12, strength: 0.86, ...value };
    if (!Number.isFinite(tone.scale) || tone.scale < 0 || ![tone.saturation, tone.strength].every(item => Number.isFinite(item) && item >= 0 && item <= 1)) throw new Error('烘焙明暗必须为非负数，色彩与混合强度必须在 0—1 之间');
    return tone;
}

/** @param {Record<string, unknown>} config @param {Record<string, unknown>} [patch] */
export function validateBakedLightingConfig(config, patch = config) {
    if (config.mode === 'tone') normalizeBakeTone(config.tone && typeof config.tone === 'object' ? config.tone : {});
    if (config.enabled !== false && config.mode === 'dualAtlas') {
        const atlas = /** @type {Record<string, unknown>} */ (config.dualAtlas);
        if (!['manifestUrl', 'diffuseUrl', 'radianceUrl'].every(key => typeof atlas?.[key] === 'string' && atlas[key])) throw new Error('双图集烘焙需要清单和两组图集路径');
        if (typeof config.intensity !== 'number' || !Number.isFinite(config.intensity) || config.intensity < 0) throw new Error('烘焙强度必须为非负数');
    }
    if (patch.channel !== undefined && (typeof config.channel !== 'number' || !Number.isInteger(config.channel) || config.channel < 0 || config.channel > 3)) throw new Error('烘焙 UV 通道必须为 0—3');
    if (patch.colorSpace !== undefined && (typeof config.colorSpace !== 'string' || !['srgb', 'linear', 'none'].includes(config.colorSpace))) throw new Error('烘焙色彩空间无效');
}

/** @param {Record<string, unknown> & { rules?: SurfaceRule[] | null, whiteBuildingSurfaces?: SurfaceRule[] | null, whiteBuildingNames?: string[] | null, grassTextures?: Record<string, unknown> }} value */
export function normalizeSurfaceProfile(value = {}) {
    const config = { ...createSurfaceProfileConfig(), ...value, grassTextures: { ...createSurfaceProfileConfig().grassTextures, ...value.grassTextures } };
    if (!config.enabled) return config;
    if (config.preset !== 'alumina') throw new Error('未知工业表面预设');
    for (const rules of [config.rules, config.whiteBuildingSurfaces]) {
        if (rules !== null && !Array.isArray(rules)) throw new Error('表面规则必须为数组或 null');
        for (const rule of rules || []) {
            if (typeof rule.match !== 'string') throw new Error('材质匹配规则必须为正则字符串');
            new RegExp(rule.match);
            if (rule.meshPattern !== undefined) new RegExp(rule.meshPattern);
            if (rule.meshNames !== undefined && (!Array.isArray(rule.meshNames) || !rule.meshNames.every(name => typeof name === 'string'))) throw new Error('表面网格名称必须为字符串数组');
            if (rule.surface !== undefined && !['grass', 'asphalt', 'concrete'].includes(rule.surface)) throw new Error('不支持的地表着色策略');
            for (const key of /** @type {const} */ (['roughness', 'metalness'])) if (rule[key] !== undefined && (!Number.isFinite(rule[key]) || rule[key] < 0 || rule[key] > 1)) throw new Error('粗糙度和金属度必须在 0—1 之间');
            if (rule.bakeTone) normalizeBakeTone(rule.bakeTone);
        }
    }
    if (config.whiteBuildingNames !== null && (!Array.isArray(config.whiteBuildingNames) || !config.whiteBuildingNames.every(name => typeof name === 'string'))) throw new Error('白色建筑网格白名单必须为字符串数组或 null');
    return JSON.parse(JSON.stringify(config));
}

export function configureModelSurface(config) {
    const surface = normalizeSurfaceProfile(config.surfaceProfile);
    if (surface.enabled && config.replaceMaterial) throw new Error('工业表面策略不能与整体替换材质同时启用');
    return surface;
}

