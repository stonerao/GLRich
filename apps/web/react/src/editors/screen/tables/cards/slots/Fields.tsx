import { FieldRow, Select } from '@w3d/ui';
import { findComponentById, record, type DataRecord } from '@w3d/screen-core';
import type { ScreenInspectorProps } from '../../../types';
import { ChartFields, type EditOption } from '../../../charts/Fields';
import { color, number, select, text, toggle } from '../../../charts/schema';
import { TableFields, slotConfigs } from '../../Fields';
import { ProImageField as TableImageField } from '../../pro/Images';
import { cardSlotFields, setCardSlotType, updateCardSlot } from './model';

export function CardSlotFields({ input, slot, index, edit }: { input: ScreenInspectorProps; slot: DataRecord; index: number; edit: EditOption }) {
    const configKey = String(slot.type) + 'Config', option = { ...slot, [configKey]: slot[configKey] || slotConfigs[configKey] }, fields = cardSlotFields(input.component);
    const update: EditOption = change => edit(draft => updateCardSlot(draft, String(slot.id), current => {
        setCardSlotType(current, String(current.type));
        change(current);
    }));
    const fieldSelect = (value: unknown, label: string, change: (value: string | null) => void) => {
        const choices = [{ value: '', label: '未选择' }, ...fields], current = String(value ?? '');
        if (current && !choices.some(choice => choice.value === current)) choices.push({ value: current, label: '当前：' + current });
        return <FieldRow label={label}><Select label={label} value={current} options={choices} onValueChange={value => change(value || null)} /></FieldRow>;
    };
    return <>
        <FieldRow label="槽位类型"><Select label="槽位类型" value={String(slot.type)} options={[
            { value: 'text', label: '文字' }, { value: 'number', label: '数字' }, { value: 'image', label: '图片' }, { value: 'progress', label: '进度条' }, { value: 'button', label: '下载按钮' }, { value: 'icon', label: '图标' }
        ]} onValueChange={type => edit(draft => updateCardSlot(draft, String(slot.id), current => setCardSlotType(current, type)))} /></FieldRow>
        {fieldSelect(slot.field, '绑定字段', value => update(current => { current.field = value; }))}
        <ChartFields option={option} edit={update} fields={[
            { ...number('x', 'X坐标', 10, 0), nullable: true }, { ...number('y', 'Y坐标', 10, 0), nullable: true },
            { ...number('w', '宽度', 100, 10), nullable: true }, { ...number('h', '高度', 30, 10), nullable: true }
        ]} />
        {slot.type === 'text' && <ChartFields option={option} edit={update} prefix={['textConfig']} fields={[
            { ...number('fontSize', '字体大小', 14, 10), nullable: true }, { ...color('color', '文字颜色'), solidOnly: true }, { ...color('colorEnd', '渐变结束色'), solidOnly: true },
            select('fontWeight', '字重', [['normal', '正常'], ['bold', '加粗']]), select('textAlign', '对齐', [['left', '左对齐'], ['center', '居中'], ['right', '右对齐']]),
            text('prefix', '前缀'), text('suffix', '后缀'), select('overflow', '超出处理', [['none', '不处理'], ['ellipsis', '省略'], ['scroll', '左右滚动']])
        ]} />}
        {slot.type === 'number' && <ChartFields option={option} edit={update} prefix={['numberConfig']} fields={[
            { ...number('fontSize', '字体大小', 24, 10), nullable: true }, { ...color('color', '文字颜色'), solidOnly: true }, { ...color('colorEnd', '渐变结束色'), solidOnly: true },
            select('fontWeight', '字重', [['normal', '正常'], ['bold', '加粗']]), { ...number('precision', '小数位', 0, 0, 10), nullable: true },
            toggle('showSeparator', '千分位'), text('prefix', '前缀'), text('suffix', '后缀')
        ]} />}
        {slot.type === 'image' && <ChartFields option={option} edit={update} prefix={['imageConfig']} fields={[
            select('fit', '填充方式', [['contain', '包含'], ['cover', '覆盖'], ['fill', '填充'], ['none', '无']]), { ...number('radius', '圆角', 0, 0), nullable: true }
        ]} />}
        {slot.type === 'icon' && <ChartFields option={option} edit={update} prefix={['iconConfig']} fields={[
            text('iconName', '图标名称'), { ...number('size', '尺寸', 24, 0), nullable: true }, { ...color('color', '颜色'), solidOnly: true }
        ]} />}
        {slot.type === 'progress' && <ChartFields option={option} edit={update} prefix={['progressConfig']} fields={[
            select('type', '类型', [['line', '线形'], ['circle', '圆形']]), { ...number('max', '最大值', 100, 1), nullable: true }, { ...number('strokeWidth', '线宽', 8, 2), nullable: true },
            { ...color('color', '进度颜色'), solidOnly: true }, { ...color('trackColor', '轨道颜色'), solidOnly: true }, toggle('showText', '显示文字'),
            ...(record(option.progressConfig).showText ? [{ ...color('textColor', '文字颜色'), solidOnly: true }, ...(record(option.progressConfig).type === 'circle' ? [{ ...number('textSize', '文字大小', 0, 10), nullable: true }] : [])] : [])
        ]} />}
        {slot.type === 'button' && <>
            <ChartFields option={option} edit={update} prefix={['buttonConfig']} fields={[
                text('text', '按钮文字'), { ...number('fontSize', '文字大小', 14, 10), nullable: true }, { ...color('fontColor', '文字颜色'), solidOnly: true }, text('downloadUrl', '固定下载URL')
            ]} />
            <TableImageField input={input} path={['slots', index, 'buttonConfig', 'defaultImage']} label="默认背景图" />
            <TableImageField input={input} path={['slots', index, 'buttonConfig', 'hoverImage']} label="移入背景图" />
            {fieldSelect(record(option.buttonConfig).downloadUrlField, '下载URL字段', value => update(current => { record(current.buttonConfig).downloadUrlField = value; }))}
        </>}
        <details><summary>高级槽位配置</summary><TableFields path="slots" value={slot} disabled={input.disabled} change={value => edit(draft => {
            if (findComponentById(input.session.getSnapshot().document, input.component.id)?.option !== input.component.option) throw Error('组件配置已变化，请重新编辑槽位');
            updateCardSlot(draft, String(slot.id), current => Object.assign(current, record(value)));
        })} /></details>
    </>;
}
