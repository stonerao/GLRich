import { FieldRow, Switch } from '@w3d/ui';
import { record, type DataRecord } from '@w3d/screen-core';
import { ChartFields, ChartSection, type EditOption } from '../../../Fields';
import { ColorSchemeSettings } from '../../../settings/ColorScheme';
import { writePath } from '../../../schema';
import { readPieAppearance, readPieColors, setPieStyle } from './model';
import { pieBasicFields } from './fields';

export function PieBasic({ option, edit }: { option: DataRecord; edit: EditOption }) {
    const pie = readPieAppearance(option.pie25D), view = { ...option, pie25D: pie };
    const colorEdit: EditOption = update => edit(draft => {
        const before = readPieColors(record(draft.pie25D).colors); update(draft);
        const after = readPieColors(record(draft.pie25D).colors);
        if (before.text !== after.text) for (const path of [['pie25D', 'title', 'color'], ['pie25D', 'tooltip', 'textColor'], ['legend', 'textStyle', 'color'], ...['dimension', 'value', 'percent'].map(part => ['pie25D', 'label', part, 'color'])]) writePath(draft, path, after.text);
        if (before.line !== after.line) for (const path of [['pie25D', 'labelLine', 'color'], ['pie25D', 'border', 'color'], ['pie25D', 'tooltip', 'borderColor']]) writePath(draft, path, after.line);
    });
    return <div role="group" aria-label="饼图基础配置">
        <ColorSchemeSettings optionData={option} colorKey="pie25D" fallback={readPieColors(record(option.pie25D).colors)} edit={colorEdit} />
        <ChartSection title="标题"><ChartFields option={view} edit={edit} prefix={['pie25D', 'title']} fields={pieBasicFields.title} /></ChartSection>
        <ChartSection title="通用"><ChartFields option={view} edit={edit} prefix={['pie25D']} fields={pieBasicFields.geometry} />
            <FieldRow label="玫瑰图"><Switch aria-label="pie25D 玫瑰图" checked={pie.pieStyle === 'rose'} onCheckedChange={value => edit(draft => setPieStyle(draft, value ? 'rose' : 'pie'))} /></FieldRow>
            <ChartFields option={view} edit={edit} prefix={['pie25D']} fields={pieBasicFields.position} />
        </ChartSection>
        <ChartSection title="提示框"><ChartFields option={view} edit={edit} prefix={['pie25D', 'tooltip']} fields={pieBasicFields.tooltip} /></ChartSection>
    </div>;
}
