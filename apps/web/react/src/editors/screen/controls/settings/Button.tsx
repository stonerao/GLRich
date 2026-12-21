import { useState } from 'react';
import { Button, ColorField, FieldRow, Input, NumericField, Select } from '@w3d/ui';
import { findComponentById, record, type DataRecord } from '@w3d/screen-core';
import type { ScreenInspectorProps } from '../../types';
import { ChartFields, ChartSection, type EditOption } from '../../charts/Fields';
import { color, number, select, text, toggle } from '../../charts/schema';
import { FontPicker } from '../../../../features/fonts/Picker';
import { ProImageField as ControlImageField } from '../../tables/pro/Images';
import { SelectFilterSettings } from './Filter';
import { buttonTextPaint, setButtonTextPaint, syncButtonHover } from './model';
import { useSubroutes } from '../../subroutes/Context';

export function ButtonTextPaint({ option, edit, hover = false }: { option: DataRecord; edit: EditOption; hover?: boolean }) {
    const key = hover ? 'hoverTextColor' : 'textColor', label = hover ? '交互文字' : '默认文字', paint = buttonTextPaint(option, hover), gradient = record(paint).type === 'linear';
    const change = (property: string, value: unknown) => edit(draft => {
        const next = { ...record(buttonTextPaint(draft, hover)), type: 'linear', angle: draft[key + 'Angle'] || 90, colorStops: [{ offset: 0, color: draft[key] || '' }, { offset: 1, color: draft[key + 'End'] || draft[key] || '' }] };
        if (property === 'first') next.colorStops[0].color = value as string;
        else if (property === 'last') next.colorStops[1].color = value as string;
        else if (property === 'angle') next.angle = Number(value);
        const paintValue = property === 'solid-mode' ? String(draft[key] || '') : property === 'solid' ? String(value) : next;
        setButtonTextPaint(draft, paintValue, hover);
        if (hover) syncButtonHover(draft);
    });
    return <><FieldRow label={label + '模式'}><Select label={label + '模式'} value={gradient ? 'linear' : 'solid'} options={[{ value: 'solid', label: '纯色' }, { value: 'linear', label: '渐变' }]} onValueChange={value => change(value === 'solid' ? 'solid-mode' : 'linear', '')} /></FieldRow>
        <FieldRow label={label + '颜色'}><ColorField label={label + '颜色'} value={String(option[key] || '')} onValueChange={value => change(gradient ? 'first' : 'solid', value)} /></FieldRow>
        {gradient && <><FieldRow label={label + '结束色'}><ColorField label={label + '结束色'} value={String(option[key + 'End'] || '')} onValueChange={value => change('last', value)} /></FieldRow><FieldRow label={label + '角度'}><NumericField aria-label={label + '角度'} value={Number(record(paint).angle)} min={0} max={360} onValueCommit={value => change('angle', value)} /></FieldRow></>}
    </>;
}

export function ButtonSettings({ input, option, edit }: { input: ScreenInspectorProps; option: DataRecord; edit: EditOption }) {
    const [error, setError] = useState(''), editHover: EditOption = change => edit(draft => { change(draft); syncButtonHover(draft); });
    const subroutes = useSubroutes(), target = String(option.subroutePageUid || '');
    const choices = (subroutes?.children || []).map(page => ({ value: page.pageUid, label: page.pageName }));
    const linked = choices.some(item => item.value === target);
    if (target && !linked) choices.push({ value: target, label: '目标子路由不可用' });
    return <><ChartSection title="按钮配置"><ChartFields option={option} edit={edit} fields={[
        text('label', '按钮文本'), select('type', '按钮类型', [['primary', '主按钮'], ['secondary', '次按钮'], ['text', '文字按钮']]), { ...number('fontSize', '字号', 14, 10, 72), nullable: true },
        select('fontWeight', '字体粗细', [['400', '标准'], ['700', '加粗']]), select('fontStyle', '字体样式', [['normal', '正常'], ['italic', '倾斜']]),
        select('textAlign', '字体对齐', [['left', '左对齐'], ['center', '居中'], ['right', '右对齐']]), select('shape', '按钮形状', [['rectangle', '矩形'], ['rounded', '圆角矩形'], ['round', '圆形']]), toggle('disabled', '禁用状态', false)
    ]} /><FieldRow label="字体"><Input aria-label="字体" readOnly value={String(option.fontFamily || '')} /></FieldRow><FontPicker disabled={input.disabled} onChoose={font => {
        try {
            if (findComponentById(input.session.getSnapshot().document, input.component.id)?.option !== input.component.option) throw Error('组件配置已变化，请重新打开字体选择');
            input.session.updateComponent(input.component.id, draft => { draft.option.fontFamily = font.fontFamily; draft.option.fontId = font.id; }, { label: '选择按钮字体' }); setError(''); return true;
        } catch (reason) { setError(reason instanceof Error ? reason.message : '字体选择失败'); return false; }
    }} />{error && <p role="alert">{error}</p>}</ChartSection>
        {!!choices.length && <ChartSection title="点击动作">
            <FieldRow label="跳转到子路由"><Select label="跳转到子路由" disabled={input.disabled}
                value={target || 'none'} options={[{ value: 'none', label: '未设置' }, ...choices]}
                onValueChange={value => edit(draft => {
                    if (value === 'none') delete draft.subroutePageUid;
                    else draft.subroutePageUid = value;
                })} /></FieldRow>
            {linked && <Button size="sm" variant="secondary" disabled={input.disabled} onClick={() => subroutes?.edit?.(target)}>编辑此子页</Button>}
        </ChartSection>}
        <ChartSection title="默认颜色"><ButtonTextPaint option={option} edit={edit} /><ChartFields option={option} edit={edit} fields={[{ ...color('bgColor', '默认背景'), solidOnly: true }, { ...color('borderColor', '默认边框'), solidOnly: true }]} /></ChartSection>
        <ChartSection title="交互颜色"><ButtonTextPaint option={option} edit={edit} hover /><ChartFields option={option} edit={editHover} fields={[{ ...color('hoverBgColor', '交互背景'), solidOnly: true }, { ...color('hoverBorderColor', '交互边框'), solidOnly: true }]} /></ChartSection>
        <ChartSection title="按钮背景图片"><ControlImageField input={input} path={['bgImage']} label="默认背景图片" editable /><ControlImageField input={input} path={['activeBgImage']} label="选中背景图片" editable /></ChartSection>
        <SelectFilterSettings input={input} option={option} edit={edit} kind="reset" />
    </>;
}
