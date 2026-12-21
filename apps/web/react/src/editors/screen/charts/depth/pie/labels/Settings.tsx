import { FieldRow, InlineColorPicker } from '@w3d/ui';
import { record, type DataRecord } from '@w3d/screen-core';
import { ChartFields, ChartSection, CommitInput, type EditOption } from '../../../Fields';
import { color, number, select, toggle, writePath } from '../../../schema';
import { pieLabelParts, readPieLabel } from './model';

export const pieLabelFields = {
    basic: [toggle('show', '显示标签'), toggle('showLine', '显示标签线'), { ...number('lineLength', '标签线长度', 20, 0), nullable: true }, select('layout', '标签排版', [['vertical', '纵向'], ['horizontal', '横向']], 'vertical')],
    part: [toggle('show', '显示'), { ...number('fontSize', '字体大小', 12, 8), nullable: true }, { ...color('color', '字体颜色', 'auto'), solidOnly: true }, select('fontWeight', '字体粗细', [['normal', '正常'], ['bold', '粗体'], ['bolder', '更粗'], ['lighter', '细体']], 'normal')]
};

export function PieLabels({ option, edit }: { option: DataRecord; edit: EditOption }) {
    const pie = record(option.pie25D), view = { ...option, pie25D: { ...pie, label: readPieLabel(pie.label) } };
    return <div role="group" aria-label="饼图数据标签">
        <ChartSection title="基础"><ChartFields option={view} edit={edit} prefix={['pie25D', 'label']} fields={pieLabelFields.basic} /></ChartSection>
        {pieLabelParts.map((part, index) => {
            const prefix = ['pie25D', 'label', part], label = prefix.join('.') + ' 字体颜色', value = record(record(view.pie25D.label)[part]).color;
            const pickerColor = typeof value === 'string' && value !== 'auto' ? value : '#5470c6';
            const setColor = (value: string) => edit(draft => writePath(draft, [...prefix, 'color'], value));
            return <ChartSection key={part} title={['维度标签', '数值标签', '百分比标签'][index]}>
                <ChartFields option={view} edit={edit} prefix={prefix} fields={pieLabelFields.part.slice(0, 2)} />
                <FieldRow label="字体颜色"><div className="chart-data-actions"><InlineColorPicker label={label} value={pickerColor} showAlpha onValueChange={setColor} /><CommitInput label={label} value={value} placeholder="auto" onCommit={setColor} /></div></FieldRow>
                <ChartFields option={view} edit={edit} prefix={prefix} fields={pieLabelFields.part.slice(3)} />
            </ChartSection>;
        })}
    </div>;
}
