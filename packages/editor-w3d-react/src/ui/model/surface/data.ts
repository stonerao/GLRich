import { asRecord, type Config } from '../../../core/index.js';

export const surfaceRuleKeys = ['rules', 'whiteBuildingNames', 'whiteBuildingSurfaces'] as const;
export function surfaceDraft(config: Config): Config {
    const raw = asRecord(config.surfaceProfile);
    return { enabled: false, preset: 'alumina', rules: null, whiteBuildingNames: null, whiteBuildingSurfaces: null, ...structuredClone(raw), grassTextures: { color: '', normal: '', roughness: '', ...structuredClone(asRecord(raw.grassTextures)) } };
}
export function surfaceRulesText(draft: Config): string { return JSON.stringify(Object.fromEntries(surfaceRuleKeys.map(key => [key, draft[key]])), null, 2); }
export function applySurfaceRules(draft: Config, text: string): Config {
    const value: unknown = JSON.parse(text);
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('规则 JSON 必须为对象');
    const next = { ...draft };
    for (const key of surfaceRuleKeys) if (Object.hasOwn(value, key)) next[key] = asRecord(value)[key];
    return next;
}
export const materialStateName = (value: unknown): string => ({ ready: '就绪', loading: '加载中', disabled: '未启用', idle: '未应用', error: '加载失败' }[String(value)] || '等待模型');
