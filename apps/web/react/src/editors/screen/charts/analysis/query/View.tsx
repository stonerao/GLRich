import { useEffect, useMemo, useRef, useState } from 'react';
import { Button, Select } from '@w3d/ui';
import { record, type DataRecord, type ScreenComponent } from '@w3d/screen-core';
import type { BIChartKind, BIFilter, CliRuntimeAnalysisChoice } from '@w3d/contracts/schemas';
import { EChartsView, type ChartEvents } from '../../../runtime/EChartsView';
import { ChartEmptyOverlay } from '../../../runtime/ChartEmptyOverlay';
import { resolveChartRenderer } from '../../../runtime/echarts/options';
import { buildAnalysisChart } from '../charts/build';
import { analysisChartViewport } from '../charts/viewport';
import type { HierarchyPath } from '../charts/hierarchy';
import { paretoChart } from '../charts/pareto';
import { dimensionPick, formatNumber, labelOf } from '../data';
import { AnalysisFrame, useAnalysisSize, useAnalysisStale } from '../Frame';
import { PivotTableView } from '../Tables';
import { insightThemes } from '../themes';
import { analysisInteractionKey } from '../interaction-key';
import type { AnalysisOption, AnalysisRow } from '../types';
import { BoxPlotGroups } from './BoxPlotGroups';
import { boxPlotQueryChart, boxPlotSelection } from './boxplot';
import { calendarDayOptions, calendarQueryChart } from './calendar';
import { queryError } from './errors';
import { histogramBinLabels, histogramQueryChart, queryBuckets } from './model';
import { paretoQueryModel, paretoQuerySelection } from './pareto';
import { useBIQuery } from './useQuery';
import { useCliAnalysisControl, type AnalysisControlMark } from './cli-control';
import { boxChoices, dimensionChoices, selectedBoxChoice, selectedDimensionChoice } from './structured-choices';
import '../view.css';

export function QueryAnalysisView({ component, kind, canvas = {}, interactive, emitEvents, chartInteractive = interactive }: { component: ScreenComponent; kind: BIChartKind; canvas?: DataRecord; interactive: boolean; emitEvents: boolean; chartInteractive?: boolean }) {
    const query = useBIQuery(component, kind, interactive, false, emitEvents), option = component.option as unknown as AnalysisOption, size = useAnalysisSize(component.attr.w, component.attr.h);
    const currentQuery = useRef(query); currentQuery.current = query;
    const [path, setPath] = useState<HierarchyPath>([]), [candidate, setCandidate] = useState<HierarchyPath | null>(null), aggregate = query.aggregate;
    const hierarchical = kind === 'Sunburst' || kind === 'ContributionTree', pivot = kind === 'PivotTable';
    const canDrill = !!candidate && candidate.length > path.length && candidate.length < option.dimensions.length;
    const asOf = (query.detail ? query.records?.asOf : aggregate?.asOf) || '', stale = useAnalysisStale({ ...option, updatedAt: asOf });
    const buckets = useMemo(() => aggregate?.kind === 'aggregate' ? queryBuckets(aggregate) : null, [aggregate]);
    const displayUnit = !['Histogram', 'BoxPlot'].includes(kind) && option.aggregate === 'count' ? '条' : option.unit;
    const aggregateLabel = kind === 'Pareto' ? '完整来源帕累托' : kind === 'Histogram' ? '等宽分箱' : kind === 'BoxPlot' ? '完整来源箱线统计' : ({ sum: '求和', average: '均值', min: '最小值', max: '最大值', count: '记录数' })[option.aggregate];
    const binLabels = aggregate?.kind === 'histogram' ? histogramBinLabels(aggregate) : [], days = aggregate?.kind === 'calendar' ? calendarDayOptions(aggregate) : [];
    const selectedBin = query.selection?.filters.find(item => item.operator === 'bin'), selectedDay = query.selection?.filters.find(item => item.operator === 'day');
    const pareto = useMemo(() => { try { return { model: kind === 'Pareto' && aggregate?.kind === 'aggregate' ? paretoQueryModel(aggregate, option) : null, error: '' }; } catch (reason) { return { model: null, error: queryError(reason) }; } }, [kind, aggregate, option]);
    const selectedValues = query.selection?.filters.find(item => item.operator === 'values' && item.field === option.fields.category);
    const selectedPareto = selectedValues?.operator === 'values' ? query.selection?.label.startsWith('累计达到 ') ? '@threshold' : JSON.stringify([typeof selectedValues.values[0], selectedValues.values[0]]) : '';
    const content = useMemo(() => {
        try {
            if (kind === 'Pareto') return { option: pareto.model ? paretoChart(pareto.model, insightThemes[option.themePreset] || insightThemes['bi-light'], option) : {}, error: pareto.error };
            return { option: aggregate?.kind === 'calendar' ? calendarQueryChart(aggregate, { ...option, unit: displayUnit }) : aggregate?.kind === 'boxplot' ? boxPlotQueryChart(aggregate, option.unit, option.themePreset, size.width) : aggregate?.kind === 'histogram' ? histogramQueryChart(aggregate, option.unit, option.themePreset) : buckets && kind !== 'PivotTable' ? buildAnalysisChart(kind, buckets.rows, { ...option, unit: displayUnit }, path, buckets.rows, buckets.statistics, size.width, size.height) : {}, error: '' };
        } catch (reason) { return { option: {}, error: queryError(reason) }; }
    }, [kind, pareto, option, aggregate, displayUnit, buckets, path, size.width, size.height]);
    useEffect(() => { setPath([]); setCandidate(null); if ((kind === 'Pareto' || kind === 'PivotTable' || hierarchical) && currentQuery.current.selection) currentQuery.current.invalidateSelection(); }, [aggregate, kind, hierarchical]);
    useEffect(() => {
        const current = currentQuery.current, bin = current.selection?.filters.find(item => item.operator === 'bin');
        if (kind !== 'Histogram' || bin?.operator !== 'bin' || current.aggregateLoading) return;
        const available = aggregate?.kind === 'histogram' && aggregate.bins.some(item => item.filter.field === bin.field && item.filter.index === bin.index && item.filter.binCount === bin.binCount && item.filter.bounds[0] === bin.bounds[0] && item.filter.bounds[1] === bin.bounds[1]);
        if (!available) current.invalidateSelection();
    }, [aggregate, kind, query.aggregateLoading, query.aggregateError]);
    useEffect(() => {
        const current = currentQuery.current, outside = current.selection?.filters.find(item => item.operator === 'outside');
        if (kind !== 'BoxPlot' || outside?.operator !== 'outside' || current.aggregateLoading) return;
        const category = aggregate?.kind === 'boxplot' && aggregate.category ? current.selection?.filters.find(item => item.operator === 'values' && item.field === aggregate.category) : undefined;
        const group = aggregate?.kind === 'boxplot' && outside.field === aggregate.metric ? aggregate.groups.find(item => !aggregate.category || category?.operator === 'values' && category.values.length === 1 && item.value === category.values[0]) : undefined;
        if (!group?.fences || group.fences[0] !== outside.bounds[0] || group.fences[1] !== outside.bounds[1]) current.invalidateSelection();
    }, [aggregate, kind, query.aggregateLoading, query.aggregateError]);
    function clear() { query.choose(null); setPath([]); setCandidate(null); }
    function ascend() {
        const next = path.slice(0, -1);
        setPath(next);
        setCandidate(null);
        query.choose(dimensionPick(next.map(item => labelOf(item.value)).join(' / '), next));
    }
    function descend() {
        if (candidate) { setPath(candidate); setCandidate(null); }
    }
    function selectDimension(choice: 'pivot-row' | 'pivot-cell' | 'hierarchy-node', label: string, next: HierarchyPath) {
        if (choice === 'hierarchy-node') setCandidate(next);
        if (choice === 'pivot-row' && next.length < option.dimensions.length) setPath(next);
        query.choose(dimensionPick(label, next));
    }
    function selectBox(value: ReturnType<typeof boxPlotSelection>, detail: boolean) {
        query.choose(value);
        if (detail) query.setDetail(true);
    }
    function selectPareto(key: string) { if (pareto.model) query.choose(paretoQuerySelection(pareto.model, option.fields.category, key)); }
    function selectRecord(row: AnalysisRow) { const field = option.rowKey!; query.choose({ label: (option.labels[field] || field) + ': ' + String(row[field]), filters: [{ field, operator: 'values', values: [row[field] as string | number | boolean | null] }] }, row); }
    function selectBin(value: string) {
        const bin = aggregate?.kind === 'histogram' && value !== '' ? aggregate.bins[Number(value)] : undefined;
        query.choose(bin ? { label: binLabels[Number(value)], filters: [bin.filter] } : null);
    }
    function selectDay(value: string) {
        const day = days.find(item => item.date === value);
        query.choose(day ? { label: day.date, filters: [day.filter] } : null);
    }
    const marks: AnalysisControlMark[] = [];
    if (aggregate?.kind === 'histogram') {
        aggregate.bins.forEach((bin, index) => marks.push({ value: { kind: 'bin', index }, label: binLabels[index] + ' · ' + bin.count + ' 条', select: () => selectBin(String(index)) }));
    } else if (aggregate?.kind === 'calendar') {
        days.forEach(day => marks.push({ value: { kind: 'day', date: day.date }, label: day.label, select: () => selectDay(day.date) }));
    } else if (aggregate?.kind === 'boxplot') {
        marks.push(...boxChoices(aggregate, Boolean(option.rowKey && option.biQuery?.recordFields.length), selectBox));
    } else if (buckets && (hierarchical || pivot)) {
        marks.push(...dimensionChoices(pivot, buckets.rows, path, option, selectDimension));
    } else if (pareto.model) {
        if (pareto.model.cutIndex >= 0) marks.push({ value: { kind: 'pareto', key: '@threshold' }, label: '累计 ' + pareto.model.threshold + '%', select: () => selectPareto('@threshold') });
        pareto.model.items.filter(item => item.key.length <= 512).forEach(item => marks.push({
            value: { kind: 'pareto', key: item.key }, label: item.label, select: () => selectPareto(item.key),
        }));
    }
    const selectedMark: CliRuntimeAnalysisChoice | null = selectedBin?.operator === 'bin' ? { kind: 'bin', index: selectedBin.index }
        : selectedDay?.operator === 'day' ? { kind: 'day', date: selectedDay.date }
            : kind === 'Pareto' && selectedPareto && selectedPareto.length <= 512 ? { kind: 'pareto', key: selectedPareto }
                : aggregate?.kind === 'boxplot' ? selectedBoxChoice(aggregate, query.selection)
                    : hierarchical || pivot ? selectedDimensionChoice(pivot, option, query.selection) : null;
    const level = buckets && (hierarchical || pivot) ? {
        depth: path.length, canAscend: path.length > 0, nextDepth: canDrill ? candidate.length : null,
        move: (depth: number) => { if (depth < path.length) ascend(); else descend(); },
    } : undefined;
    useCliAnalysisControl(component.id, kind === 'Pareto' ? 'BarLine' : kind, query, { selectRecord, clear, marks, selectedMark, level, chartFailed: Boolean(content.error) });
    const events: ChartEvents = { click: event => {
        if (!chartInteractive) return;
        const data = record(event.data);
        if (kind === 'Pareto') { if (typeof data.sourceKey === 'string') selectPareto(data.sourceKey); return; }
        if (aggregate?.kind === 'calendar') { const day = days.find(item => item.date === data.selectionValue); if (day) query.choose({ label: day.date, filters: [day.filter] }); return; }
        if (aggregate?.kind === 'boxplot') { if (data.querySelection) query.choose(data.querySelection as { label: string; filters: BIFilter[] }); return; }
        if (aggregate?.kind === 'histogram') { if (data.queryFilter) query.choose({ label: String(data.name || '所选分箱'), filters: [data.queryFilter as BIFilter] }); return; }
        if (Array.isArray(data.hierarchyPath)) {
            const next = data.hierarchyPath as HierarchyPath;
            selectDimension('hierarchy-node', next.map(item => labelOf(item.value)).join(' / '), next);
        }
    } };
    const status = query.aggregateLoading ? '正在计算完整来源…' : query.aggregateError || content.error || (!aggregate?.total.rows ? '当前条件下暂无数据' : (aggregate.kind === 'histogram' || aggregate.kind === 'boxplot') && !aggregate.total.valid ? '当前 ' + aggregate.total.rows + ' 条记录均无有效数值' : '');
    const toolbar = <>
        <Button aria-pressed={!query.detail} disabled={!interactive} onClick={() => query.setDetail(false)}>统计</Button><Button aria-pressed={query.detail} disabled={!interactive} onClick={() => query.setDetail(true)}>来源明细</Button>
        <Button disabled={!interactive || query.aggregateLoading || query.recordsLoading} onClick={query.refresh}>刷新</Button>{query.selection && <><Button disabled={!interactive} onClick={clear}>清除选择</Button><span>{query.selection.label}</span></>}
        {query.selectionChecking && <span role="status">正在核对所选记录…</span>}{query.selectionCheckError && <span role="alert">无法核对所选记录：{query.selectionCheckError}</span>}
        {!query.detail && aggregate?.kind === 'histogram' && <Select label="直方图分箱选择" placeholder="全部分箱" disabled={!interactive} value={selectedBin?.operator === 'bin' ? String(selectedBin.index) : ''}
            options={[{ value: '', label: '全部分箱' }, ...aggregate.bins.map((bin, index) => ({ value: String(index), label: binLabels[index] + ' · ' + bin.count + ' 条' }))]}
            onValueChange={selectBin} />}
        {!query.detail && aggregate?.kind === 'calendar' && <Select label="日历日期选择" placeholder="全部日期" disabled={!interactive} value={selectedDay?.operator === 'day' ? selectedDay.date : ''} options={[{ value: '', label: '全部日期' }, ...days.map(day => ({ value: day.date, label: day.label }))]}
            onValueChange={selectDay} />}
        {!query.detail && aggregate?.kind === 'boxplot' && <BoxPlotGroups result={aggregate} selection={query.selection} interactive={interactive} onSelect={selectBox} />}
        {!query.detail && kind === 'Pareto' && pareto.model && !query.aggregateLoading && !query.aggregateError && <><Select label="完整来源帕累托类别选择" placeholder="全部类别" disabled={!interactive} value={selectedPareto} options={[{ value: '', label: '全部类别' }, ...(selectedPareto === '@threshold' ? [{ value: '@threshold', label: query.selection?.label || '', disabled: true }] : []), ...pareto.model.items.map(item => ({ value: item.key, label: item.label + ' · ' + formatNumber(item.value) + ' ' + pareto.model!.unit + ' · ' + item.count + ' 条' }))]} onValueChange={selectPareto} />
            <Button disabled={!interactive || pareto.model.cutIndex < 0} aria-pressed={selectedPareto === '@threshold'} onClick={() => selectPareto('@threshold')}>选择达到 {pareto.model.threshold}% 的类别</Button>
            <span>完整范围 {pareto.model.rows} 条／{pareto.model.items.length} 类；总计 {formatNumber(pareto.model.total)} {pareto.model.unit}。{pareto.model.total === 0 ? '总值为 0，占比未定义。' : '前 ' + (pareto.model.cutIndex + 1) + ' 类累计 ' + formatNumber(pareto.model.items[pareto.model.cutIndex]?.cumulative) + '%。'}</span></>}
        {aggregate?.kind === 'calendar' && <span>{aggregate.year} 年 · {aggregate.timeZone} · 有日期 {aggregate.total.rows} 条{aggregate.undated ? '；另有 ' + aggregate.undated + ' 条缺失日期，未计入逐日统计' : ''}</span>}
        {!query.detail && hierarchical && <><Button disabled={!interactive || !canDrill} onClick={descend}>查看所选下级</Button><Button disabled={!interactive || !path.length} onClick={ascend}>返回上层</Button><span>{path.map(item => labelOf(item.value)).join(' / ') || '全部维度'}</span></>}
    </>;
    return <AnalysisFrame option={option} bodyRef={size.body} minimumBodyHeight={kind === 'Pareto' && !query.detail && !status ? 240 : undefined} {...(!query.detail && !status ? analysisChartViewport(kind, content.option) : {})} subtitle={<>服务端分析 · {aggregateLabel}{displayUnit ? ' · ' + displayUnit : ''}{aggregate?.kind === 'histogram' || aggregate?.kind === 'boxplot' ? ' · 有效 ' + aggregate.total.valid + ' / ' + aggregate.total.rows + ' 条' : ''}</>}
        toolbar={<div className="chart-query-controls">{toolbar}</div>} footer={<><span>{option.biQuery?.accessCode}</span>{asOf && <span>{query.detail ? '明细' : '统计'}查询于 {asOf}{stale ? ' · 已过期' : ''}</span>}{query.detail && <span>明细与统计分别查询</span>}</>}>
        {query.detail ? query.recordsLoading ? <div role="status" className="chart-period-state">正在查询明细…</div> : query.recordsError ? <ChartEmptyOverlay state={{ status: 'error', message: query.recordsError }} action={<Button data-runtime-control disabled={!interactive} onClick={query.refresh}>重试查询</Button>} /> : query.records ? <div className="chart-analysis-table-view" data-runtime-control>
            <div className="chart-analysis-scroll" tabIndex={0} aria-label="服务端来源明细"><table><thead><tr>{query.records.fields.map(field => <th key={field.name} scope="col">{option.labels[field.name] || field.label}</th>)}<th scope="col">选择</th></tr></thead><tbody>{query.records.rows.map(row => <tr key={JSON.stringify(row[query.records!.rowKey])}>{query.records!.fields.map(field => <td key={field.name}>{row[field.name] === null ? '—' : String(row[field.name])}</td>)}<td><Button variant="ghost" disabled={!interactive} onClick={() => selectRecord(row)}>选择记录</Button></td></tr>)}</tbody></table>{!query.records.rows.length && <ChartEmptyOverlay state={{ status: 'empty', message: '当前条件下暂无记录' }} />}</div>
            <div className="chart-query-pager"><span>共 {query.records.total} 条</span><Button disabled={!interactive || query.page <= 1} onClick={() => query.setPage(query.page - 1)}>上一页</Button><span>{query.page} / {Math.max(1, Math.ceil(query.records.total / query.records.pageSize))}</span><Button disabled={!interactive || query.page * query.records.pageSize >= query.records.total} onClick={() => query.setPage(query.page + 1)}>下一页</Button></div>
        </div> : null : status ? query.aggregateLoading ? <div role="status" className="chart-period-state">{status}</div> : <ChartEmptyOverlay state={{ status: query.aggregateError || content.error ? 'error' : 'empty', message: status }} action={Boolean(query.aggregateError) && <Button data-runtime-control disabled={!interactive} onClick={query.refresh}>重试查询</Button>} /> : pivot && buckets ? <PivotTableView key={aggregate?.asOf} rows={buckets.rows} statistics={buckets.statistics} option={option} interactive={interactive} navigation={{ path, setPath }} onQuerySelect={value => query.choose(value)} /> :
            <EChartsView option={content.option as DataRecord} renderer={resolveChartRenderer(component.option, canvas)} events={events} label={option.heading}
                interactionKey={analysisInteractionKey(component, kind, { source: 'query', view: path, reset: query.interactionReset })} />}
    </AnalysisFrame>;
}
