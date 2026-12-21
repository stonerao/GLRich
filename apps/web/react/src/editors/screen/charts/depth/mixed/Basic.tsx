import type { DataRecord } from '@w3d/screen-core';
import { ChartFields, ChartSection, type EditOption } from '../../Fields';
import { ColorSchemeSettings } from '../../settings/ColorScheme';
import { barColorDefaults } from '../bar/appearance/model';
import { mixedBasicFields } from './fields';
import { readMixedConfig } from './model';

export function MixedBasic({ option, edit }: { option: DataRecord; edit: EditOption }) {
    const view = { ...option, mixed25D: readMixedConfig(option.mixed25D) };
    return <div role="group" aria-label="混合图基础配置">
        <ColorSchemeSettings optionData={option} colorKey="mixed25D" fallback={barColorDefaults} edit={edit} />
        <ChartSection title="标题"><ChartFields option={view} edit={edit} prefix={['mixed25D', 'title']} fields={mixedBasicFields.title} /></ChartSection>
        <ChartSection title="通用"><ChartFields option={view} edit={edit} prefix={['mixed25D']} fields={mixedBasicFields.general} /></ChartSection>
        <ChartSection title="提示框"><ChartFields option={view} edit={edit} prefix={['mixed25D', 'tooltip']} fields={mixedBasicFields.tooltip} /></ChartSection>
    </div>;
}
