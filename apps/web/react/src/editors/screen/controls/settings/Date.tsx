import { FieldRow, Select } from '@w3d/ui';
import type { DataRecord } from '@w3d/screen-core';
import type { ScreenInspectorProps } from '../../types';
import { ChartFields, ChartSection, type EditOption } from '../../charts/Fields';
import { number, select } from '../../charts/schema';
import { formattedDate, legacyDateInputPatch } from '../dates/model';
import { DateField } from '../dates/Renderer';
import { setDateMode, setLegacyDateDefault, setLegacyDateType } from './model';
import { CalendarSettings } from './Calendar';
import { SelectFilterSettings } from './Filter';

export function StaticDateSettings({ option, edit, disabled }: { option: DataRecord; edit: EditOption; disabled?: boolean }) {
    const type = String(option.componentInteractEventKey || 'date'), range = type.endsWith('range'), values = Array.isArray(option.dataset) ? option.dataset : [option.dataset];
    const inputType = type.includes('datetime') ? 'datetime-local' : type.includes('year') || type.includes('quarter') ? 'text' : type.includes('month') ? 'month' : 'date';
    const valueText = (value: unknown) => { try { return formattedDate(value, type).replace(' ', 'T'); } catch { return ''; } };
    return <>{Array.from({ length: range ? 2 : 1 }, (_, index) => {
        const label = range ? index ? '静态结束日期' : '静态开始日期' : '静态默认值';
        return <FieldRow key={index} label={label}><DateField label={label} type={inputType} disabled={Boolean(disabled)} value={valueText(values[index])} commit={text => edit(draft => {
            draft.dataset = legacyDateInputPatch(draft.dataset, type, String(text), index).dataset;
        })} /></FieldRow>;
    })}</>;
}

export function DateSettings({ input, option, edit }: { input: ScreenInspectorProps; option: DataRecord; edit: EditOption }) {
    const range = String(option.componentInteractEventKey || 'date').endsWith('range');
    const units = [['d', '天'], ['w', '周'], ['M', '月'], ['Q', '季度'], ['y', '年'], ['h', '小时'], ['m', '分钟'], ['s', '秒'], ['ms', '毫秒']] as [string, string][];
    return <><ChartSection title="周期范围"><FieldRow label="日期模式"><Select label="日期模式" value={String(option.rangeMode || 'legacy')} options={[{ value: 'legacy', label: '日期或精确时间' }, { value: 'calendar', label: '时区周期（自然日）' }]} onValueChange={value => edit(draft => setDateMode(draft, value))} /></FieldRow>
        {option.rangeMode === 'calendar' && <CalendarSettings option={option} edit={edit} />}
    </ChartSection>{option.rangeMode !== 'calendar' && <>
        <ChartSection title="展示方式"><FieldRow label="选择方式"><Select label="选择方式" value={String(option.isPanel ?? 0)} options={[{ value: '0', label: '下拉展示' }, { value: '1', label: '面板展示' }]} onValueChange={value => edit(draft => { draft.isPanel = Number(value); })} /></FieldRow></ChartSection>
        <ChartSection title="时间配置"><ChartFields option={option} edit={change => edit(draft => { change(draft); setLegacyDateType(draft, String(draft.componentInteractEventKey)); })} fields={[
            select('componentInteractEventKey', '日期类型', [['date', '日期'], ['datetime', '日期时间'], ['daterange', '日期范围'], ['month', '月份'], ['monthrange', '月份范围'], ['year', '年份'], ['yearrange', '年份范围'], ['quarter', '季度'], ['quarterrange', '季度范围']])
        ]} /><ChartFields option={option} edit={change => edit(draft => { change(draft); setLegacyDateDefault(draft, String(draft.defaultType)); })} fields={[select('defaultType', '默认值类型', [['static', '静态'], ['dynamic', '动态'], ['none', '无']])]} />
            {option.defaultType === 'static' && <StaticDateSettings option={option} edit={edit} disabled={input.disabled} />}
            {option.defaultType === 'dynamic' && <><p className="muted">打开页面时以浏览器系统时间加偏移量计算默认值。</p><ChartFields option={option} edit={edit} fields={[
                { ...number('differValue.0', range ? '开始值动态偏移量' : '动态偏移量', 0), nullable: true }, select('differUnit.0', range ? '开始值偏移单位' : '偏移单位', units),
                ...(range ? [{ ...number('differValue.1', '结束值动态偏移量', 0), nullable: true }, select('differUnit.1', '结束值偏移单位', units)] : [])
            ]} /></>}
        </ChartSection>
    </>}<SelectFilterSettings input={input} option={option} edit={edit} kind="date" /></>;
}
