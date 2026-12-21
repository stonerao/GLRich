import { useState } from 'react';
import { Button, FieldRow, Select } from '@w3d/ui';
import { record, writePath, type DataRecord } from '@w3d/screen-core';
import type { ScreenInspectorProps } from '../../types';
import { IconPicker } from '../../icons/Picker';
import { ChartFields, ChartSection, type EditOption } from '../../charts/Fields';
import { color, number, select, text, toggle } from '../../charts/schema';
import { ProImageField, setProPickerValue } from './Images';

export function ProRules({ input, option, edit }: { input: ScreenInspectorProps; option: DataRecord; edit: EditOption }) {
    const [error, setError] = useState(''), rules = Array.isArray(option.conditionalRules) ? option.conditionalRules : [], columns = Array.isArray(option.columns) ? option.columns : [];
    return <ChartSection title="条件渲染">{rules.map((value, index) => {
        const rule = record(value), prefix: (string | number)[] = ['conditionalRules', index];
        const columnOptions = columns.map((column, position) => ({ value: String(position), label: position + 1 + '. ' + String(record(column).title || '') }));
        if (!columnOptions.some(column => column.value === String(rule.column))) columnOptions.push({ value: String(rule.column), label: '当前：' + String(rule.column) });
        return <details key={index}><summary>规则 {index + 1}</summary><ChartFields option={option} edit={edit} prefix={prefix} fields={[toggle('enabled', '启用规则')]} />
            <FieldRow label={'规则 ' + (index + 1) + ' 应用列'}><Select label={'规则 ' + (index + 1) + ' 应用列'} value={String(rule.column)} options={columnOptions} onValueChange={value => edit(draft => writePath(draft, [...prefix, 'column'], Number(value)))} /></FieldRow>
            <ChartFields option={option} edit={edit} prefix={prefix} fields={[
                select('operator', '条件', [['gte', '≥'], ['gt', '>'], ['lte', '≤'], ['lt', '<'], ['eq', '='], ['neq', '≠'], ['contains', '包含']]), text('value', '比较值'),
                { ...color('textColor', '文字颜色'), solidOnly: true }, { ...color('bgColor', '背景颜色'), solidOnly: true }, toggle('iconEnabled', '显示图标', false)
            ]} />
            {Boolean(rule.iconEnabled) && <><ChartFields option={option} edit={edit} prefix={prefix} fields={[select('iconType', '图标类型', [['default', '默认箭头'], ['iconify', '图标库'], ['upload', '上传图片']])]} />
                {rule.iconType === 'default' && <ChartFields option={option} edit={edit} prefix={prefix} fields={[select('defaultIcon', '默认图标', [['up', '上涨 ▲'], ['down', '下跌 ▼']])]} />}
                {rule.iconType === 'iconify' && <><ChartFields option={option} edit={edit} prefix={prefix} fields={[text('iconifyName', '图标名')]} /><IconPicker value={String(rule.iconifyName || '')} color={String(rule.iconColor || '')} disabled={input.disabled} choose={icon => {
                    try { setProPickerValue(input, [...prefix, 'iconifyName'], icon, '选择条件图标'); setError(''); }
                    catch (reason) { setError(reason instanceof Error ? reason.message : '图标选择失败'); }
                }} /></>}
                {rule.iconType === 'upload' && <ProImageField input={input} path={[...prefix, 'iconUrl']} label={'规则 ' + (index + 1) + ' 图标'} />}
                <ChartFields option={option} edit={edit} prefix={prefix} fields={[{ ...color('iconColor', '图标颜色'), solidOnly: true }, { ...number('iconSize', '图标大小', 14, 10), nullable: true }, select('iconPosition', '图标位置', [['left', '左侧'], ['right', '右侧']])]} />
            </>}
            <Button size="sm" onClick={() => edit(draft => { draft.conditionalRules = (Array.isArray(draft.conditionalRules) ? draft.conditionalRules : []).filter((_, position) => position !== index); })}>删除规则 {index + 1}</Button>
        </details>;
    })}<Button size="sm" onClick={() => edit(draft => { draft.conditionalRules = [...(Array.isArray(draft.conditionalRules) ? draft.conditionalRules : []), {
        enabled: true, column: 0, operator: 'gte', value: 0, textColor: '#52c41a', textColorEnd: '', bgColor: '', bgColorEnd: '', iconEnabled: false, iconType: 'default', defaultIcon: 'up', iconifyName: '', iconUrl: '', iconSize: 14, iconColor: '#52c41a', iconPosition: 'left'
    }]; })}>添加规则</Button>{error && <p role="alert">{error}</p>}</ChartSection>;
}
