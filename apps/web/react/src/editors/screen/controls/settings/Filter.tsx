import { FieldRow, Select } from '@w3d/ui';
import { record, type DataRecord } from '@w3d/screen-core';
import type { ScreenInspectorProps } from '../../types';
import { ChartFields, ChartSection, type EditOption } from '../../charts/Fields';
import { select, text, toggle } from '../../charts/schema';
import { useSessionInsightScope, useInsightValue } from '../../charts/analysis/scope';

export function SelectFilterSettings({ input, option, edit, kind = 'select' }: { input: ScreenInspectorProps; option: DataRecord; edit: EditOption; kind?: 'select' | 'date' | 'reset' }) {
    const scope = useSessionInsightScope(input.session), sources = useInsightValue(scope.querySources(String(option.filterScope || ''))), selected = String(option.filterQuerySourceId || '');
    const choices = Object.entries(sources).map(([value, source]) => ({ value, label: source.title + ' · ' + (source.fields[option.filterField as 'entity'] || '未映射字段') }));
    const options = [{ value: '', label: '自动（同一来源与映射）' }, ...choices, ...(selected && !choices.some(item => item.value === selected) ? [{ value: selected, label: '目标组件当前未运行', disabled: true }] : [])];
    const editFilter: EditOption = update => edit(draft => {
        const previous = draft.filterField; update(draft);
        if (kind !== 'select' || !previous || previous === draft.filterField) return;
        if (record(draft.biQuery).enabled && !draft.filterOptionsFromPage) delete record(draft.filterFields).label;
        draft.selectValue = draft.multiple ? [] : draft.showAll ? '' : null;
        if (draft.filterValueSelected !== undefined || draft.filterOptionsFromPage || record(draft.biQuery).enabled) draft.filterValueSelected = false;
        draft.selectedLabel = '';
    });
    return <ChartSection title="页面筛选"><ChartFields option={option} edit={editFilter} fields={[
        text('filterScope', '筛选组'), ...(kind === 'select' ? [select('filterField', '筛选含义', [['entity', '实体'], ['category', '类别／区域'], ['status', '状态']]), toggle('filterOptionsFromPage', '读取同组数据选项', false)] : []),
        ...(kind === 'reset' ? [select('filterAction', '筛选动作', [['none', '无'], ['reset', '重置同组筛选']])] : []),
        select('dataMode', '数据通道', [['bound', '真实数据'], ['sample', '示例数据']])
    ]} />
        {Boolean(kind === 'select' && option.filterOptionsFromPage && option.dataMode !== 'sample' && (choices.length || selected)) && <FieldRow label="分析候选来源"><Select label="筛选候选来源" value={selected} options={options} onValueChange={value => edit(draft => { if (value) draft.filterQuerySourceId = value; else delete draft.filterQuerySourceId; })} /></FieldRow>}
        <p className="muted">仅作用于同页、同组和同数据通道，重置会清空筛选与实体选择。日期范围使用毫秒时间戳。</p>
        {Boolean(kind === 'select' && option.filterOptionsFromPage) && <p className="muted">分析候选按授权来源分页搜索，多个来源或映射不同时需明确目标。隐藏来源暂停，已选值保留。</p>}
    </ChartSection>;
}
