import { record, type DataRecord } from '@w3d/screen-core';
import { ChartFields, ChartSection, type EditOption } from '../../../Fields';
import { ColorSchemeSettings } from '../../../settings/ColorScheme';
import { readBarAppearance, readBarColors } from './model';
import { barBasicFields } from './fields';

export function BarBasic({ option, edit }: { option: DataRecord; edit: EditOption }) {
    const stored = record(option.bar25D), view = { ...option, bar25D: readBarAppearance(stored) };
    return <div role="group" aria-label="柱图基础配置">
        <ColorSchemeSettings optionData={option} colorKey="bar25D" fallback={readBarColors(stored.colors, stored.colorsArray)} edit={edit} />
        <ChartSection title="标题"><ChartFields option={view} edit={edit} prefix={['bar25D', 'title']} fields={barBasicFields.title} /></ChartSection>
        <ChartSection title="布局"><ChartFields option={view} edit={edit} prefix={['bar25D']} fields={barBasicFields.layout} /></ChartSection>
        <ChartSection title="通用"><ChartFields option={view} edit={edit} prefix={['bar25D']} fields={barBasicFields.general} /></ChartSection>
        <ChartSection title="3D效果"><ChartFields option={view} edit={edit} prefix={['bar25D']} fields={barBasicFields.depth} /></ChartSection>
        <ChartSection title="提示框"><ChartFields option={view} edit={edit} prefix={['bar25D', 'tooltip']} fields={barBasicFields.tooltip} /></ChartSection>
    </div>;
}
