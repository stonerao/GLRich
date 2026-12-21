import { record, type DataRecord } from '@w3d/screen-core';
import { readLegendConfig } from './legend';
import { readAxisConfig } from './axes';

export const originalChartDefaults: Record<string, DataRecord> = {
    title: { show: false, text: '', subtext: '', left: 'center', top: 'top', itemGap: 10, textStyle: { color: '#ffffff', fontSize: 18, fontWeight: 'bold' }, subtextStyle: { color: '#aaaaaa', fontSize: 12, fontWeight: 'normal' } },
    tooltip: { show: true, trigger: 'axis', triggerOn: 'mousemove', backgroundColor: 'rgba(0, 0, 0, 0.85)', borderColor: '#333333', borderWidth: 1, padding: 5, textStyle: { color: '#ffffff', fontSize: 12 } },
    grid: { left: '8%', right: '15%', top: '60', bottom: '60' }
};
export function readOriginalChartRoot(name: string, value: unknown): DataRecord {
    if (name === 'legend') return readLegendConfig(value);
    if (name === 'xAxis' || name === 'yAxis') return readAxisConfig(name, value);
    const config = { ...record(value || structuredClone(originalChartDefaults[name])) };
    if (name === 'title') {
        if (!config.textStyle) config.textStyle = structuredClone(originalChartDefaults.title.textStyle);
        if (!config.subtextStyle) config.subtextStyle = structuredClone(originalChartDefaults.title.subtextStyle);
    }
    if (name === 'tooltip' && !config.textStyle) config.textStyle = structuredClone(originalChartDefaults.tooltip.textStyle);
    return config;
}

export const originalAnimationDefaults = { animation: 'linear', animationDuration: 10 };
export const originalCarouselDefaults = { enabled: false, interval: 2, highlightColor: 'auto', labelColor: '#36383c', labelFontSize: 12 };
type AnimationConfig = DataRecord & {
    animation: string;
    animationDuration: number | null;
    carousel: DataRecord & { enabled: boolean; interval: number | null; highlightColor: string; labelColor: string; labelFontSize: number | null };
};
export function readOriginalAnimation(option: DataRecord, configKey: string): AnimationConfig {
    const config = { ...record(option[configKey]) }, carousel = { ...record(config.carousel) };
    for (const [key, value] of Object.entries(originalAnimationDefaults)) if (config[key] === undefined) config[key] = value;
    for (const [key, value] of Object.entries(originalCarouselDefaults)) if (carousel[key] === undefined) carousel[key] = value;
    return { ...config, carousel } as AnimationConfig;
}
