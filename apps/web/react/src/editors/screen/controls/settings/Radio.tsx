import { ColorField, FieldRow, Select } from '@w3d/ui';
import type { DataRecord } from '@w3d/screen-core';
import type { ScreenInspectorProps } from '../../types';
import { ChartFields, ChartSection, type EditOption } from '../../charts/Fields';
import { color, number, select, toggle } from '../../charts/schema';
import { ControlOptionsEditor, DefaultChoice } from './Options';
import { setRadioMode } from '../options';

export function RadioSettings({ input, option, edit }: { input: ScreenInspectorProps; option: DataRecord; edit: EditOption }) {
    return <ChartSection title="选择组配置"><FieldRow label="选择模式"><Select label="选择模式" value={String(option.selectMode || 'radio')} options={[{ value: 'radio', label: '单选' }, { value: 'checkbox', label: '复选' }]} onValueChange={value => edit(draft => setRadioMode(draft, value))} /></FieldRow><ChartFields option={option} edit={edit} fields={[
        select('shapeType', '形状样式', [['circle', '圆形'], ['square', '方形']]),
        select('direction', '扩展方向', [['horizontal', '横向'], ['vertical', '纵向']]), toggle('mandatory', '强制选择', false),
        { ...number('fontSize', '字体大小', 14, 10, 72), nullable: true }, select('fontWeight', '字体粗细', [['normal', '正常'], ['bold', '加粗'], ['600', '更粗'], ['800', '最粗']]),
        { ...color('backgroundColor', '背景颜色'), solidOnly: true }, { ...number('borderWidth', '边框粗细', 0, 0, 20), nullable: true }, { ...number('iconSize', '图标大小', 24, 16, 48), nullable: true }
    ]} />
        {([['themeColor', '主题配色'], ['borderColor', '边框颜色'], ['activeColor', '选中颜色'], ['buttonBorderColor', '图标边框颜色'], ['optionTextColor', '选项字体颜色']] as const).map(([key, label]) => <FieldRow key={key} label={label}><ColorField label={label} value={String(option[key] || '')} showAlpha={false} onValueChange={value => edit(draft => { draft[key] = value; })} /></FieldRow>)}
        <DefaultChoice option={option} field="defaultValue" multiple={option.selectMode === 'checkbox'} edit={edit} /><ControlOptionsEditor input={input} option={option} radio disabled={input.disabled} edit={edit} />
    </ChartSection>;
}
