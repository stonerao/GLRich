import type { ReactNode } from 'react';
import { record, type DataRecord } from '@w3d/screen-core';
import { ChartFields, ChartSection, type EditOption } from '../../../charts/Fields';
import { number, select, text, toggle } from '../../../charts/schema';
import { rowsOf } from '../../../charts/analysis/data';
import { MappingSettings } from '../../../charts/analysis/filters/MappingSettings';
import { TableFields } from '../../Fields';
import { presentationFields } from './fields';

export function RecordSettings({ option, edit, detail = false, columnSettings }: { option: DataRecord; edit: EditOption; detail?: boolean; columnSettings?: ReactNode }) {
    const suggestions = [...new Set(rowsOf(option.dataset).flatMap(row => Object.keys(row)))];
    return <ChartSection title={detail ? '详情数据与联动' : '联动明细'}>
        <ChartFields option={option} edit={edit} fields={[
            ...presentationFields, text('rowKey', '记录字段'), text('fields.entity', '实体字段'), text('fields.time', '时间字段'),
            toggle('intervalRows', '按观测区间筛选', false),
            ...(option.intervalRows ? [text('fields.start', '开始字段'), text('fields.end', '结束字段')] : []),
            select('timeZone', '显示时区', ['Asia/Shanghai', 'UTC', 'Asia/Tokyo', 'Europe/London', 'America/New_York']),
            ...(!detail ? [select('selectionMode', '明细选择粒度', [['records', '原始记录'], ['entities', '实体']])] : []),
            text('interactionScope', '联动组'),
            ...(!detail ? [{ ...number('pageSize', '明细每页条数', 20, 1, 200), precision: 0 }] : []),
            select('dataMode', '数据状态', [['pending', '待接入'], ['sample', '示例'], ['bound', '真实来源']])
        ]} />
        {!detail && <details><summary>展示列</summary><TableFields path="recordColumns" value={Array.isArray(option.recordColumns) ? option.recordColumns : []} change={value => edit(draft => { draft.recordColumns = value; })} />{columnSettings}</details>}
        <MappingSettings option={option} edit={edit} suggestions={suggestions} />
        {!detail && <p className="muted">{record(option.biQuery).enabled
            ? '完整来源由服务端分页、排序，接收同组 BI 查询筛选；行选择保留当前列表。'
            : '分页、排序与检索针对已加载结果。可启用服务端 BI 查询接入完整来源。'}</p>}
    </ChartSection>;
}
