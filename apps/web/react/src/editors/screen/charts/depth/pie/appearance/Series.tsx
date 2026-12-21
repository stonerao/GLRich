import { FieldRow, Select } from '@w3d/ui';
import { record, type DataRecord } from '@w3d/screen-core';
import { ChartFields, ChartSection, type EditOption } from '../../../Fields';
import { readPieAppearance, setPieStyle } from './model';
import { pieSeriesFields } from './fields';

export function PieSeries({ option, edit }: { option: DataRecord; edit: EditOption }) {
    const pie = readPieAppearance(option.pie25D), view = { ...option, pie25D: pie }, style = String(pie.pieStyle);
    const options = [{ value: 'pie', label: '饼图' }, { value: 'rose', label: '玫瑰图' }];
    if (!options.some(item => item.value === style)) options.push({ value: style, label: '自定义：' + style });
    return <div role="group" aria-label="饼图度量配置">
        <ChartSection title="饼盘设置"><FieldRow label="样式"><Select label="pie25D 样式" value={style} options={options} onValueChange={style => edit(draft => setPieStyle(draft, style))} /></FieldRow>
            <ChartFields option={view} edit={edit} prefix={['pie25D']} fields={pieSeriesFields.geometry} />
        </ChartSection>
        <ChartSection title="边框线"><ChartFields option={view} edit={edit} prefix={['pie25D', 'border']} fields={record(pie.border).show ? pieSeriesFields.border : pieSeriesFields.border.slice(0, 1)} /></ChartSection>
    </div>;
}
