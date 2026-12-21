import { createComponentMetadata, type ComponentConfigField } from '@w3d/components/catalog';
import { asRecord, mergeConfig, type Config } from '../../core/index.js';

export type PostProcessingSdk = typeof import('@w3d/components/PostProcessing').PostProcessing;
export const effectMeta = {
    gtao: { label: 'GTAO', description: '高质量环境光遮蔽，层次感更强' },
    ssao: { label: 'SSAO', description: '轻量环境光遮蔽，成本低于 GTAO / SAO' },
    sao: { label: 'SAO', description: '屏幕空间环境光遮蔽，效果更厚重' },
    ssr: { label: 'SSR', description: '屏幕空间反射，适合地面和金属反射' },
    bloom: { label: 'Bloom', description: '泛光，高亮区域发光扩散' },
    dof: { label: 'DOF', description: '景深虚化，基于焦点距离控制清晰范围' },
    sobel: { label: 'Sobel', description: '边缘检测，适合轮廓强化' },
    pixel: { label: 'Pixel', description: '像素化，降低采样精度形成颗粒风格' },
    fxaa: { label: 'FXAA', description: '快速抗锯齿，适合作为尾部平滑' }
};
export type EffectType = keyof typeof effectMeta;
export const effectTypes = Object.keys(effectMeta) as EffectType[];
export const visualPresets = [{ label: '原始', value: 'original' }, { label: '中性', value: 'neutral' }, { label: '日光', value: 'daylight' }] as const;
export const renderFields = [{ key: 'samples', label: '多重采样', max: 8 }, { key: 'overlayLayer', label: '业务层', max: 31 }, { key: 'dynamicLayer', label: '动态水面层', max: 31 }, { key: 'backgroundLayer', label: '天空层', max: 31 }];
export const gradingFields = [{ key: 'warmth', label: '冷暖', min: -1, max: 1, default: 0 }, { key: 'saturation', label: '饱和度', min: 0, max: 2, default: 1 }, { key: 'contrast', label: '对比度', min: 0, max: 2, default: 1 }];
export const effectFields = (type: EffectType): ComponentConfigField[] => (createComponentMetadata('PostProcessing')?.configSchema || []).filter(field => !(field as { hidden?: boolean }).hidden && field.key.startsWith(type + '.'));
export const effectiveConfig = (sdk: PostProcessingSdk, config: Config): Config => sdk.normalizeConfig(config) as Config;
export const effectOrder = (sdk: PostProcessingSdk, config: Config) => (effectiveConfig(sdk, config).pipeline as string[]).filter((type): type is EffectType => Object.hasOwn(effectMeta, type));

export interface PipelineDraft { baseline: Config; order: EffectType[]; enabled: Record<EffectType, boolean>; params: Partial<Record<EffectType, Config>> }
export function createPipelineDraft(sdk: PostProcessingSdk, config: Config): PipelineDraft {
    const resolved = effectiveConfig(sdk, config);
    return { baseline: config, order: effectOrder(sdk, config), enabled: Object.fromEntries(effectTypes.map(type => [type, asRecord(resolved[type]).enabled === true])) as Record<EffectType, boolean>, params: {} };
}
export function moveEffect(order: EffectType[], index: number, offset: number): EffectType[] {
    const next = [...order], target = index + offset;
    if (target < 0 || target >= next.length) return next;
    const [type] = next.splice(index, 1); next.splice(target, 0, type); return next;
}
export function assertEffectFresh(current: Config, baseline: Config, type: EffectType): void {
    if (current[type] !== baseline[type] || (type === 'gtao' && current.ao !== baseline.ao)) throw new Error(effectMeta[type].label + ' 已被其他操作修改，请重新打开后编辑');
}
export function pipelinePatch(sdk: PostProcessingSdk, current: Config, draft: PipelineDraft): Config {
    if (current.pipeline !== draft.baseline.pipeline) throw new Error('后期顺序已被其他操作修改，请重新打开后编辑');
    const before = effectiveConfig(sdk, draft.baseline), now = effectiveConfig(sdk, current);
    for (const type of effectTypes) {
        if (asRecord(before[type]).enabled !== asRecord(now[type]).enabled) throw new Error('后期开关已被其他操作修改，请重新打开后编辑');
        if (Object.keys(draft.params[type] || {}).length) assertEffectFresh(current, draft.baseline, type);
    }
    return { pipeline: ['render', ...draft.order, 'output'], ...Object.fromEntries(effectTypes.map(type => [type, mergeConfig(draft.params[type] || {}, { enabled: draft.enabled[type] })])) };
}
