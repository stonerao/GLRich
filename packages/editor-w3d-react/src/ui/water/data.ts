import { resolveWaterConfig, waterPresets } from '@w3d/components/catalog';
import { asRecord, type Config } from '../../core/index.js';

export const waterNumbers = [{ key: 'width', label: '平面宽度', min: 1, step: 1 }, { key: 'height', label: '平面长度', min: 1, step: 1 }, { key: 'layer', label: '水面层', min: 0, max: 31, step: 1 }, { key: 'animationSpeed', label: '动画速度', min: 0, step: 0.1 }, { key: 'reflectionResolution', label: '反射尺寸', min: 128, max: 2048, step: 1 }, { key: 'reflectionInterval', label: '反射间隔（秒）', min: 0.01, step: 0.01 }, { key: 'reflectionUpdatesPerFrame', label: '每帧反射预算', min: 1, max: 8, step: 1 }];
export const ruleNumbers = [{ key: 'waveLength', label: '波长' }, { key: 'waveStrength', label: '波幅' }, { key: 'waveSpeed', label: '波速' }, { key: 'rippleContrast', label: '涟漪对比度' }, { key: 'flowSpeed', label: '流速' }, { key: 'roughness', label: '粗糙度' }, { key: 'turbidity', label: '浑浊度' }, { key: 'reflectionStrength', label: '反射强度' }, { key: 'refractionStrength', label: '折射强度' }];
export const presetOptions = [{ value: 'pool', label: '池塘' }, { value: 'flow', label: '流渠' }, { value: 'clear', label: '清水' }];
export const resolvedWater = (config: Config): Config => resolveWaterConfig(config) as Config;
export const parseMaterialNames = (text: string) => text.trim() ? text.split(/[,，]/).map(value => value.trim()).filter(Boolean) : null;
export interface WaterRule { key: string; value: Config }
export function prepareRules(value: unknown): WaterRule[] {
    if (value === null || value === undefined) return [];
    if (!Array.isArray(value) || value.some(item => !item || typeof item !== 'object' || Array.isArray(item))) throw new Error('水面规则必须是对象数组，请先修正高级 JSON');
    return value.map(item => ({ key: crypto.randomUUID(), value: structuredClone(item) as Config }));
}
export function ruleOverride(rule: Config, key: string, value: unknown): Config {
    const config = { ...asRecord(rule.config) }; if (value === null) delete config[key]; else config[key] = value; return { ...rule, config };
}
export function ruleColor(config: Config, global: Config): string {
    return String(config.color ?? resolvedWater({ ...global, ...config }).color ?? waterPresets.pool.color);
}
