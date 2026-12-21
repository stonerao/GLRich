import { useId, useMemo } from 'react';
import { Button, FieldRow, Switch } from '@w3d/ui';
import { datasetRows, record, writePath, type DataRecord } from '@w3d/screen-core';
import { ChartFields, ChartSection, CommitInput, type EditOption } from '../Fields';
import { number, select, text, toggle, type ChartField } from '../schema';
import { analysisFields, fieldLabels } from './fields';
import { OptionStringList } from './fields-ui';
import { analysisSample } from './samples';
import { analysisQueryKinds } from './query/model';
import { draftBiSource, pauseBiSource } from './query/draft-source';
import type { AnalysisKind } from './types';
import { EnergyComparison } from './energy/Comparison';
import { MappingSettings } from './filters/MappingSettings';
import { GanttSettings } from './gantt/Settings';

export function AnalysisSettings({ kind, option, edit, disabledDataActions = false, hasRequestSource = false, onDataStateChange }: { kind: AnalysisKind; option: DataRecord; edit: EditOption; disabledDataActions?: boolean; hasRequestSource?: boolean; onDataStateChange?: () => void }) {
    const queryEnabled = Boolean(record(option.biQuery).enabled), fieldOptions = useMemo(() => [...new Set(datasetRows(option.dataset).rows.flatMap(row => Object.keys(row)))], [option.dataset]);
    const timeFieldList = useId();
    const fields: ChartField[] = [text('heading', '标题'), text('unit', '单位'), select('themePreset', '业务主题', [['bi-light', '浅色 BI'], ['industrial-dark', '深色工业'], ['command-dark', '深色指挥'], ['alumina', '铝厂源主题']], 'bi-light'),
        select('density', '密度', [['compact', '紧凑'], ['standard', '标准'], ['comfortable', '宽松']], 'standard'), toggle('showLegend', '显示图例')];
    if (kind === 'Histogram') fields.push({ ...number('binCount', '直方图等宽分箱数量', 8, 1, 100), precision: 0 });
    if (['PivotTable', 'BulletChart'].includes(kind)) fields.push({ ...number('pageSize', '每页分组', 20, 1, 200), precision: 0 });
    if (kind === 'BulletChart') fields.push(toggle('groupByEntity', '按实体聚合', false));
    if (kind === 'CalendarHeatmap') fields.push(text('calendarYear', '日历年份'));
    if (kind === 'CohortMatrix') fields.push(text('cohortWindowField', '窗口状态字段'));
    if (kind === 'RangeBandChart') fields.push(text('intervalMeaning', '区间含义', '参考区间'));
    if (kind === 'BarLine') fields.push(text('secondaryUnit', '右轴单位'), toggle('showTarget', '显示左轴目标'));
    if (kind === 'Pareto') fields.push(select('paretoThreshold', '累计贡献阈值', [['80', '80%'], ['90', '90%'], ['95', '95%']], '80'));
    if (kind === 'Graph') fields.push(select('graphLayout', '实体关系布局', [['circular', '环形（最多 1000 节点）'], ['force', '力引导（最多 200 节点）']], 'circular'), select('graphDirection', '实体关系导航', [['both', '全部关联'], ['upstream', '上游／上级'], ['downstream', '下游／下级']], 'both'));
    if (kind === 'Heatmap') fields.push({ ...number('thresholdMin', '业务阈值下限'), nullable: true }, { ...number('thresholdMax', '业务阈值上限'), nullable: true });
    const aggregations: [string, string][] = [['sum', '求和'], ['count', '计数'], ...(['Sunburst', 'Pareto'].includes(kind) ? [] : [['average', '均值'], ['min', '最小值'], ['max', '最大值']] as [string, string][])];
    return <><ChartSection title="分析展示"><ChartFields option={option} edit={edit} fields={fields} />
        {kind === 'Pareto' && <p className="muted">按类别降序累计；求和需要完整非负数值，计数按原始行数。阈值包含首次达到阈值的类别，贡献排名不表示因果。</p>}
        {kind === 'PivotTable' && <><FieldRow label="原始记录模式"><Switch aria-label="原始记录模式" disabled={queryEnabled} checked={!queryEnabled && option.tableMode === 'records'} onCheckedChange={checked => edit(draft => { draft.tableMode = checked ? 'records' : 'pivot'; })} /></FieldRow>
            {queryEnabled && option.tableMode === 'records' && <p className="muted">当前使用服务端透视统计；{draftBiSource(option)?.local ? '关闭查询后可恢复草稿中切换前的原始记录数据。' : '没有切换前备份时，关闭查询后需重新配置数据。'}</p>}</>}
    </ChartSection>{kind === 'BarLine' && <EnergyComparison option={option} edit={edit} />}<ChartSection title="字段与统计口径">
        {!queryEnabled && <><ChartFields option={option} edit={edit} fields={analysisFields[kind].map(field => text('fields.' + field, kind === 'BarLine' && field === 'denominator' ? '右轴数值字段' : fieldLabels[field]))} />
            {['PivotTable', 'Sunburst', 'ContributionTree', 'Sankey'].includes(kind) && <OptionStringList label="逐级维度" path="dimensions" option={option} edit={edit} suggestions={fieldOptions} />}</>}
        {kind === 'ParallelCoordinates' && <OptionStringList label="指标轴" path="metrics" option={option} edit={edit} suggestions={fieldOptions} />}
        {[...new Set([...Array.isArray(option.dimensions) ? option.dimensions : [], ...Array.isArray(option.metrics) ? option.metrics : []])].map(field => <FieldRow key={String(field)} label={String(field) + ' 显示名称'}><CommitInput label={String(field) + ' 显示名称'} value={record(option.labels)[String(field)]}
            onCommit={value => edit(draft => { draft.labels = { ...record(draft.labels), [String(field)]: value }; })} /></FieldRow>)}
        <ChartFields option={option} edit={edit} fields={[
            ...(['PivotTable', 'Sunburst', 'ContributionTree', 'CalendarHeatmap', 'Heatmap', 'Pareto'].includes(kind) ? [select('aggregate', '聚合方式', aggregations, 'sum')] : []),
            select('timeZone', '显示时区', ['Asia/Shanghai', 'UTC', 'Asia/Tokyo', 'Europe/London', 'America/New_York'], 'Asia/Shanghai'),
            text('interactionScope', '实体联动组'), select('selectionMode', '选择粒度', [['entities', '实体'], ['records', '原始记录']], 'entities'), text('rowKey', '记录标识字段'),
            text('timeScope', '时间联动组'), select('timeFilter', '时间筛选', [['none', '不筛选'], ['range', '统一时间范围'], ['cursor', '截至游标／游标时刻的状态']], 'none'),
            { ...number('staleAfterSeconds', '数据过期秒数', 0, 0), precision: 0 }, text('updatedAt', '可信更新时间')
        ]} />
        {Boolean(option.timeScope) && !['GanttChart', 'StateTimeline'].includes(kind) && <FieldRow label="联动时间字段"><CommitInput label="联动时间字段" list={timeFieldList} value={record(option.fields).time}
            onCommit={value => edit(draft => writePath(draft, ['fields', 'time'], value))} /><datalist id={timeFieldList}>{fieldOptions.map(field => <option key={field} value={field} />)}</datalist></FieldRow>}
    </ChartSection>
    <MappingSettings option={option} edit={edit} suggestions={fieldOptions} />
    {kind === 'PivotTable' && option.tableMode === 'records' && <ChartSection title="记录列"><OptionStringList label="记录列" path="__recordColumnFields" option={{ ...option, __recordColumnFields: (Array.isArray(option.columns) ? option.columns : []).map(column => record(column).field) }} edit={update => {
        const temporary = { ...option, __recordColumnFields: (Array.isArray(option.columns) ? option.columns : []).map(column => record(column).field) }; update(temporary);
        edit(draft => { draft.columns = (temporary.__recordColumnFields as string[]).map(field => (Array.isArray(draft.columns) ? draft.columns : []).find(column => record(column).field === field) || { field, title: field }); });
    }} suggestions={fieldOptions} />{(Array.isArray(option.columns) ? option.columns : []).map((column, index) => <ChartFields key={index} option={option} edit={edit} prefix={['columns', index]} fields={[text('title', String(record(column).field) + ' 显示名称')]} />)}</ChartSection>}
    {kind === 'GanttChart' && <GanttSettings option={option} edit={edit} />}
    <ChartSection title="数据与状态"><div className="chart-data-actions"><Button disabled={disabledDataActions} onClick={() => { onDataStateChange?.(); edit(draft => { if (analysisQueryKinds.has(kind)) pauseBiSource(draft); else if (draft.biQuery) writePath(draft, ['biQuery', 'enabled'], false); draft.dataset = analysisSample(kind); draft.dataMode = 'sample'; draft.analysisSourcePaused = true; draft.updatedAt = ''; }); }}>载入示例</Button>
        <Button disabled={disabledDataActions} onClick={() => { onDataStateChange?.(); edit(draft => { if (analysisQueryKinds.has(kind)) pauseBiSource(draft); else if (draft.biQuery) writePath(draft, ['biQuery', 'enabled'], false); draft.dataset = null; draft.dataMode = 'pending'; draft.analysisSourcePaused = true; draft.updatedAt = ''; }); }}>设为待接入</Button>
        <Button disabled={disabledDataActions || option.dataMode === 'bound' || !hasRequestSource && option.dataset == null} onClick={() => { onDataStateChange?.(); edit(draft => { draft.dataMode = 'bound'; delete draft.analysisSourcePaused; }); }}>{hasRequestSource ? '启用数据来源' : '使用当前数据'}</Button></div>
        <p className="muted">当前：{option.dataMode === 'sample' ? '示例数据' : option.dataMode === 'pending' ? '待接入' : '已配置数据'}。{option.analysisSourcePaused === true && option.dataMode !== 'bound' ? hasRequestSource ? '已暂停自动请求；启用数据来源后恢复。' : option.dataMode === 'sample' ? '示例会保留为示例，可选择使用当前数据。' : '等待配置数据来源。' : ''}{analysisQueryKinds.has(kind) ? '完整来源在“数据与查询”配置。' : '接口请求与绑定由公共数据接入面板配置。'}</p>
    </ChartSection></>;
}
