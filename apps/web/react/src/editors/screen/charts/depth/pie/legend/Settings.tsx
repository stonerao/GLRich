import { ColorField, FieldRow, Select } from '@w3d/ui';
import { record, type DataRecord } from '@w3d/screen-core';
import { ChartFields, ChartSection, type EditOption } from '../../../Fields';
import { color, number, select, toggle } from '../../../schema';
import { readPieLegend } from './model';

export const pieLegendFields = {
    root: [toggle('show', '是否显示'), select('left', '左右位置', [['left', '居左'], ['center', '居中'], ['right', '居右']], 'right'), select('top', '上下位置', [['top', '居上'], ['center', '居中'], ['bottom', '居下']], 'center'), { ...number('textStyle.fontSize', '字体大小', 12, 8), nullable: true }, select('textStyle.fontWeight', '字体粗细', [['normal', '正常'], ['bold', '加粗']], 'normal'), { ...color('textStyle.color', '字体颜色', '#ffffff'), solidOnly: true }],
    layout: [select('legendLayout', '放置样式', [['horizontal', '横向'], ['multiRow', '多行显示'], ['vertical', '纵向']], 'vertical'), { ...number('legendItemsPerRow', '每行图例个数', 4, 1, 20), nullable: true }],
    spacing: [{ ...number('legendRowGap', '行间距', 10, 0), nullable: true }, { ...number('legendColGap', '列间距', 10, 0), nullable: true }, { ...number('legendMaxChars', '图例显示字数', 10, 1, 50), nullable: true }],
    values: [toggle('legendShowValue', '显示数值', false), toggle('legendShowPercent', '显示百分比'), { ...number('legendPercentChars', '占比显示字数', 10, 1, 20), nullable: true }]
};
export const pieLegendModeOptions = [{ value: 'multiple', label: '多选' }, { value: 'single', label: '单选' }, { value: 'none', label: '不可选' }];

export function PieLegendSettings({ option, edit }: { option: DataRecord; edit: EditOption }) {
    const view = readPieLegend(option);
    return <div role="group" aria-label="饼图图例">
        <ChartSection title="基础">
            <ChartFields option={view} edit={edit} prefix={['legend']} fields={pieLegendFields.root.slice(0, 3)} />
            <ChartFields option={view} edit={edit} prefix={['pie25D']} fields={pieLegendFields.layout} />
            <ChartFields option={view} edit={edit} prefix={['legend']} fields={pieLegendFields.root.slice(3, 5)} />
            <FieldRow label="字体颜色"><ColorField label="legend 字体颜色" value={typeof view.legend.textStyle.color === 'string' ? view.legend.textStyle.color : ''} onValueChange={color => edit(draft => {
                draft.legend = { ...record(draft.legend), textStyle: { ...record(record(draft.legend).textStyle), color } };
            })} /></FieldRow>
            <FieldRow label="可选"><Select label="legend 可选" value={view.legend.selectedMode} options={pieLegendModeOptions} onValueChange={value => edit(draft => {
                draft.legend = { ...record(draft.legend), selectedMode: value === 'single' ? 'single' : value === 'multiple' };
            })} /></FieldRow>
            <ChartFields option={view} edit={edit} prefix={['pie25D']} fields={pieLegendFields.spacing} />
        </ChartSection>
        <ChartSection title="数值显示"><ChartFields option={view} edit={edit} prefix={['pie25D']} fields={pieLegendFields.values} /></ChartSection>
    </div>;
}
