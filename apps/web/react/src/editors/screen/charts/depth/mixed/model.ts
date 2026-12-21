import { record, type DataRecord } from '@w3d/screen-core';
import { barAppearanceDefaults, barColorDefaults } from '../bar/appearance/model';
import { originalCarouselDefaults } from '../../settings/legacy';
import { defaultDepthTools } from '../interaction/model';

export const mixedBasicDefaults = { barStyle: 'cube', topN: 'none', barWidthType: 'auto', categoryGap: 30, animation: 'linear', animationDuration: 10 };
export const mixedParticleDefaults = { enabled: true, count: 30, size: 3, speed: 1, color: 'rgba(255, 255, 0, 0.9)' };
export const mixedGroups = {
    colors: barColorDefaults,
    title: { ...barAppearanceDefaults.title, text: '2.5D混合图' },
    line: { smooth: false }, tooltip: barAppearanceDefaults.tooltip,
    carousel: originalCarouselDefaults, particle: mixedParticleDefaults, tools: defaultDepthTools
};
export function readMixedConfig(value: unknown): DataRecord {
    const stored = record(value), config = { ...stored };
    for (const [key, fallback] of Object.entries(mixedBasicDefaults)) if (config[key] === undefined) config[key] = fallback;
    for (const [key, defaults] of Object.entries(mixedGroups)) {
        const group = { ...record(stored[key]) };
        for (const [field, fallback] of Object.entries(defaults)) if (group[field] === undefined) group[field] = structuredClone(fallback);
        config[key] = group;
    }
    return config;
}
export function mixedBasicExtensions(value: unknown): DataRecord {
    const stored = record(value), extra = { ...stored };
    for (const key of [...Object.keys(mixedBasicDefaults), 'barGap', ...Object.keys(mixedGroups)]) delete extra[key];
    for (const [key, defaults] of Object.entries(mixedGroups)) {
        const group = Object.fromEntries(Object.entries(record(stored[key])).filter(([field]) => !Object.hasOwn(defaults, field)));
        if (Object.keys(group).length) extra[key] = group;
    }
    return extra;
}
