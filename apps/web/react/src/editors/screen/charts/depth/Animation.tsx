import { FieldRow, InlineColorPicker, NumericField, Select, Switch } from '@w3d/ui';
import type { DataRecord } from '@w3d/screen-core';
import { ChartSection, CommitInput, type EditOption } from '../Fields';
import { readOriginalAnimation } from '../settings/legacy';

export const depthAnimationOptions = [
    { label: '线性', value: 'linear' }, { label: '无', value: 'none' }, { label: '反弹', value: 'bounce' },
    { label: '弹性', value: 'elastic' }, { label: '缓入', value: 'easeIn' }, { label: '缓出', value: 'easeOut' }, { label: '缓入缓出', value: 'easeInOut' }
];
export function DepthAnimationSettings({ optionData, configKey, edit, showCarousel = true }: { optionData: DataRecord; configKey: string; edit: EditOption; showCarousel?: boolean }) {
    const config = readOriginalAnimation(optionData, configKey), carousel = config.carousel;
    const set = (key: string, value: unknown) => edit(draft => { draft[configKey] = { ...readOriginalAnimation(draft, configKey), [key]: value }; });
    const setCarousel = (key: string, value: unknown) => edit(draft => {
        const current = readOriginalAnimation(draft, configKey);
        draft[configKey] = { ...current, carousel: { ...current.carousel, [key]: value } };
    });
    return <>
        <ChartSection title="入场动画"><div className="chart-config-fields">
            <FieldRow label="动画类型"><Select label={configKey + ' 动画类型'} value={config.animation} options={depthAnimationOptions} onValueChange={value => set('animation', value)} /></FieldRow>
            <FieldRow label="动画时长"><NumericField aria-label={configKey + ' 动画时长'} value={config.animationDuration} nullable min={1} max={100} unit="速率" onValueCommit={value => set('animationDuration', value)} /></FieldRow>
        </div></ChartSection>
        {showCarousel && <ChartSection title="轮播效果"><FieldRow label="启用轮播"><Switch aria-label={configKey + ' 启用轮播'} checked={carousel.enabled} onCheckedChange={value => setCarousel('enabled', value)} /></FieldRow>
            <fieldset className="chart-carousel-fields" disabled={!carousel.enabled}><div className="chart-config-fields">
                <FieldRow label="轮播间隔"><NumericField aria-label={configKey + ' 轮播间隔'} value={carousel.interval} nullable min={0.5} step={0.5} unit="秒" onValueCommit={value => setCarousel('interval', value)} /></FieldRow>
                <FieldRow label="高亮颜色"><CommitInput label={configKey + ' 高亮颜色'} value={carousel.highlightColor} placeholder="auto" onCommit={value => setCarousel('highlightColor', value)} /></FieldRow>
                <FieldRow label="标签颜色"><InlineColorPicker label={configKey + ' 标签颜色'} value={carousel.labelColor} disabled={!carousel.enabled} showAlpha onValueChange={value => setCarousel('labelColor', value)} /></FieldRow>
                <FieldRow label="标签字号"><NumericField aria-label={configKey + ' 标签字号'} value={carousel.labelFontSize} nullable min={8} max={48} onValueCommit={value => setCarousel('labelFontSize', value)} /></FieldRow>
            </div></fieldset>
        </ChartSection>}
    </>;
}
