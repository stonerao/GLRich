import type { DataRecord } from '@w3d/screen-core';
import { ChartFields, ChartSection, type EditOption } from '../../Fields';
import { mixedEffectFields } from './fields';
import { readMixedConfig } from './model';

export function MixedEffects({ option, edit }: { option: DataRecord; edit: EditOption }) {
    const config = readMixedConfig(option.mixed25D), view = { ...option, mixed25D: config };
    const carousel = config.carousel as DataRecord, particle = config.particle as DataRecord;
    return <div role="group" aria-label="混合图特效配置">
        <ChartSection title="轮播"><ChartFields option={view} edit={edit} prefix={['mixed25D', 'carousel']} fields={mixedEffectFields.carousel.slice(0, 1)} />
            <fieldset className="chart-carousel-fields" disabled={!carousel.enabled}><ChartFields option={view} edit={edit} prefix={['mixed25D', 'carousel']} fields={mixedEffectFields.carousel.slice(1)} /></fieldset>
        </ChartSection>
        <ChartSection title="粒子效果"><ChartFields option={view} edit={edit} prefix={['mixed25D', 'particle']} fields={mixedEffectFields.particle.slice(0, 1)} />
            {Boolean(particle.enabled) && <ChartFields option={view} edit={edit} prefix={['mixed25D', 'particle']} fields={mixedEffectFields.particle.slice(1)} />}
        </ChartSection>
    </div>;
}
