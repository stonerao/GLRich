import { createComponentMetadata } from '@w3d/components/catalog';
import { mergeConfig, type Config } from '../../core/index.js';

export interface WeatherDraft { visualPreset: string; visual: Config }
export function createWeatherDraft(config: Config): WeatherDraft {
    const merged = mergeConfig(createComponentMetadata('WeatherLighting')?.defaultConfig || {}, config);
    return structuredClone({ visualPreset: String(merged.visualPreset), visual: merged.visual as Config });
}
export function assertWeatherFresh(current: Config, baseline: Config): void {
    if (current.visualPreset !== baseline.visualPreset || current.visual !== baseline.visual) throw new Error('视觉配置已被其他操作修改，请重新载入当前配置后编辑');
}
export const visualModes = createComponentMetadata('WeatherLighting')?.configSchema?.find(field => field.key === 'visualPreset')?.options?.map(option => ({ label: option.label, value: String(option.value) })) || [];
export const visualStates: Record<string, string> = { idle: '常规气象模式', waiting: '等待资源', loading: '应用中', ready: '已就绪', error: '应用失败' };
