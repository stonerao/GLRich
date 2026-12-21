import type { DataRecord } from '@w3d/screen-core';
import { ChartFields, ChartSection, type EditOption } from '../../Fields';
import { color, number, text, toggle } from '../../schema';
import { readOriginalAnimation } from '../../settings/legacy';

export const barEffectFields = [toggle('enabled', '自动轮播', false), { ...number('interval', '轮播间隔', 2, 0.5), nullable: true, step: 0.5 }, text('highlightColor', '高亮颜色', 'auto'), { ...color('labelColor', '标签颜色', '#36383c'), solidOnly: true }, { ...number('labelFontSize', '标签字号', 12, 8), nullable: true }];
export function BarEffects({ option, edit }: { option: DataRecord; edit: EditOption }) {
    const bar = readOriginalAnimation(option, 'bar25D'), view = { ...option, bar25D: bar }, prefix = ['bar25D', 'carousel'];
    return <div role="group" aria-label="柱图特效配置"><ChartSection title="轮播">
        <ChartFields option={view} edit={edit} prefix={prefix} fields={barEffectFields.slice(0, 1)} />
        <fieldset className="chart-carousel-fields" disabled={!bar.carousel.enabled}><ChartFields option={view} edit={edit} prefix={prefix} fields={barEffectFields.slice(1)} /></fieldset>
    </ChartSection></div>;
}
