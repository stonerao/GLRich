import { useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@w3d/ui';
import { record, type DataRecord, type ScreenComponent } from '@w3d/screen-core';
import { EChartsView, type ChartEvents, type ChartInstance } from '../../runtime/EChartsView';
import { ChartEmptyOverlay } from '../../runtime/ChartEmptyOverlay';
import { resolveChartRenderer } from '../../runtime/echarts/options';
import { buildAnalysisChart } from './charts/build';
import { analysisChartViewport } from './charts/viewport';
import { ganttChart } from './charts/gantt';
import type { HierarchyPath } from './charts/hierarchy';
import { numeric } from './data';
import { zeroEnergyBranches } from './energy/charts';
import { ZeroBranches } from './energy/ZeroBranches';
import { AnalysisFrame, useAnalysisSize, useAnalysisStale } from './Frame';
import { useAnalysisInteraction } from './interaction';
import { analysisInteractionKey } from './interaction-key';
import { BulletView, PivotTableView } from './Tables';
import { insightThemes } from './themes';
import type { AnalysisKind, AnalysisOption, AnalysisRow, AnalysisSelection } from './types';
import type { ScreenRendererProps } from '../../types';
import './view.css';

function parallelRows(rows: AnalysisRow[], metrics: string[], intervals: number[][][]) {
    return rows.filter(row => metrics.every((field, index) => {
        const value = numeric(row[field]);
        return !intervals[index].length || value !== null && intervals[index].some(([min, max]) => value >= min && value <= max);
    }));
}

export function RawAnalysisView({ component, kind, canvas = {}, interactive, emitEvents, dataState, chartInteractive = interactive }: {
    component: ScreenComponent; kind: AnalysisKind; canvas?: DataRecord; interactive: boolean; emitEvents: boolean; dataState?: ScreenRendererProps['dataState']; chartInteractive?: boolean;
}) {
    const option = component.option as unknown as AnalysisOption;
    const data = useAnalysisInteraction(component, interactive, emitEvents, { dataState }), stale = useAnalysisStale({ ...option, updatedAt: data.updatedAt }), size = useAnalysisSize(component.attr.w, component.attr.h);
    const chart = useRef<ChartInstance | null>(null);
    const [selection, setSelection] = useState(''), [graphCandidate, setGraphCandidate] = useState<{ entity: unknown } | null>(null), [graphRoot, setGraphRoot] = useState<{ entity: unknown } | null>(null), [graphHistory, setGraphHistory] = useState<Array<{ entity: unknown } | null>>([]);
    const [path, setPath] = useState<HierarchyPath>([]), [candidate, setCandidate] = useState<HierarchyPath | null>(null), [ganttView, setGanttView] = useState<'tasks' | 'resources' | null>(null);
    const interactionKey = analysisInteractionKey(component, kind, { source: 'loaded', requestIdentity: dataState?.requestIdentity, reset: data.selectionReset, view: [path, graphRoot, ganttView || option.ganttView || 'tasks'] });
    const parallelEpoch = useMemo(() => ({}), [interactionKey, option.dataset]);
    const parallelBrush = useRef<{ epoch: object; componentId: string; intervals: number[][][]; rows: AnalysisRow[] } | null>(null);
    const hierarchical = ['Sunburst', 'ContributionTree'].includes(kind), canDrill = Boolean(candidate && candidate.length > path.length && candidate.length < option.dimensions.length), advancedGantt = kind === 'GanttChart' && Boolean(option.ganttFields?.task), currentGanttView = ganttView || option.ganttView || 'tasks';
    const dimensions = JSON.stringify(option.dimensions), graphFields = JSON.stringify([option.fields.entity, option.graphFields?.name, option.graphFields?.parent, option.graphFields?.source, option.graphFields?.target, option.graphFields?.relation, option.graphFields?.edgeId]);
    useEffect(() => { setSelection(''); setGraphCandidate(null); setCandidate(null); }, [kind, data.selectionReset, option.dataset, option.graphDirection, graphFields]);
    useEffect(() => { setGraphRoot(null); setGraphHistory([]); }, [kind, data.selectionReset, option.fields.entity]);
    useEffect(() => { setGanttView(null); }, [kind, data.selectionReset, option.ganttView]);
    useEffect(() => { if (!option.ganttFields?.resources) setGanttView(view => view === 'resources' ? null : view); }, [option.ganttFields?.resources]);
    useEffect(() => { setPath([]); setCandidate(null); }, [data.selectionReset, dimensions]);
    useEffect(() => {
        const saved = parallelBrush.current;
        if (!saved) return;
        if (saved.epoch !== parallelEpoch || kind !== 'ParallelCoordinates' || !interactive || data.message) {
            parallelBrush.current = null; setSelection('');
            if (saved.componentId === component.id) data.releaseSelection();
            return;
        }
        const rows = parallelRows(data.rows, option.metrics, saved.intervals);
        if (rows.length === saved.rows.length && rows.every((row, index) => row === saved.rows[index])) return;
        saved.rows = rows;
        if (!choose({ kind: 'rows', label: rows.length + ' 条记录', rows }, false)) { parallelBrush.current = null; data.releaseSelection(); setSelection(''); }
    }, [parallelEpoch, data.rows, data.message, interactive, kind, component.id, option.metrics]);
    const content = useMemo(() => {
        try {
            if (advancedGantt) return { ...ganttChart(data.rows, { ...option, ganttView: currentGanttView }, insightThemes[option.themePreset] || insightThemes['bi-light'], data.source), zeroBranches: [], error: '' };
            const chartOption = buildAnalysisChart(kind, data.rows, kind === 'Graph' ? { ...option, graphFocus: graphRoot?.entity, dataset: { ...record(option.dataset), source: data.source, links: data.links as AnalysisRow[] | undefined } } : option, path, data.rows, undefined, size.width, size.height);
            return { option: chartOption, zeroBranches: kind === 'Sankey' ? zeroEnergyBranches(data.rows, option) : [], summary: '', error: '' };
        } catch (reason) { return { option: {}, zeroBranches: [], summary: '', error: reason instanceof Error ? reason.message : '数据结构不符合组件要求' }; }
    }, [advancedGantt, data.rows, data.source, data.links, option, currentGanttView, graphRoot, kind, path, size.width, size.height]);
    function choose(value: AnalysisSelection | null, notify = true) { const accepted = data.select(value, notify); if (accepted) setSelection(value?.label || ''); return accepted; }
    function clear() {
        parallelBrush.current = null;
        if (kind === 'ParallelCoordinates') option.metrics.forEach((_, index) => chart.current?.dispatchAction({ type: 'axisAreaSelect', parallelAxisIndex: index, intervals: [] }, { silent: true }));
        setGraphCandidate(null); setCandidate(null); choose(null);
    }
    const events: ChartEvents = {
        click: event => {
            const value = record(event.data); if (!chartInteractive || !Array.isArray(value.sourceRows)) return;
            const label = String(value.caption || event.name || '数据项');
            if (data.select({ kind: value.range ? 'range' : 'rows', label, rows: value.sourceRows as AnalysisRow[], value: Object.hasOwn(value, 'selectionValue') ? value.selectionValue : event.value, range: value.range as [number, number] | undefined })) {
                setSelection(label);
                if (kind === 'Graph') setGraphCandidate(event.dataType === 'node' ? { entity: value.entity } : null);
                if (hierarchical) setCandidate(value.hierarchyPath as HierarchyPath);
            }
        },
        axisareaselected: () => {
            if (!chartInteractive || kind !== 'ParallelCoordinates' || !chart.current) return;
            // 既有 ECharts 5.6 平行轴区间只保存在模型中，边界适配限定读取 activeIntervals。
            const model = (chart.current as unknown as { getModel(): { getComponent(type: string, index: number): { activeIntervals?: number[][] } | undefined } }).getModel();
            const intervals = option.metrics.map((_, index) => (model.getComponent('parallelAxis', index)?.activeIntervals || []).map(interval => [...interval]));
            if (!intervals.some(value => value.length)) { parallelBrush.current = null; choose(null); return; }
            const rows = parallelRows(data.rows, option.metrics, intervals);
            parallelBrush.current = { epoch: parallelEpoch, componentId: component.id, intervals, rows };
            if (!choose({ kind: 'rows', label: rows.length + ' 条记录', rows })) { parallelBrush.current = null; data.releaseSelection(); }
        }
    };
    const toolbar = <>
        {kind === 'Graph' && <><Button disabled={!interactive || !graphCandidate} onClick={() => { setGraphHistory([...graphHistory, graphRoot]); setGraphRoot(graphCandidate); }}>查看所选关联</Button><Button disabled={!interactive || !graphHistory.length} onClick={() => { setGraphRoot(graphHistory[graphHistory.length - 1] || null); setGraphHistory(graphHistory.slice(0, -1)); setGraphCandidate(null); choose(null); }}>返回上层</Button><Button disabled={!interactive || !graphRoot} onClick={() => { setGraphRoot(null); setGraphHistory([]); setGraphCandidate(null); choose(null); }}>全部实体</Button><span>只读来源关系</span></>}
        {content.zeroBranches.length > 0 && !data.message && <ZeroBranches branches={content.zeroBranches} disabled={!interactive || !chartInteractive} select={branch => { const selected = data.select({ kind: 'rows', label: branch.caption, rows: branch.sourceRows, value: 0 }); if (selected) setSelection(branch.caption); return selected; }} />}
        {hierarchical && <><Button disabled={!interactive || !canDrill} onClick={() => { if (candidate) { setPath(candidate); setCandidate(null); } }}>查看所选下级</Button><Button disabled={!interactive || !path.length} onClick={() => { setPath(path.slice(0, -1)); setCandidate(null); choose(null); }}>返回上层</Button><Button disabled={!interactive || !path.length} onClick={() => { setPath([]); setCandidate(null); choose(null); }}>全部维度</Button><span>{path.length ? path.map(item => String(item.value ?? '未分类')).join(' / ') : '全部'}</span></>}
        {advancedGantt && <><Button disabled={!interactive} aria-pressed={currentGanttView === 'tasks'} onClick={() => setGanttView('tasks')}>任务计划</Button><Button disabled={!interactive || !option.ganttFields?.resources} aria-pressed={currentGanttView === 'resources'} onClick={() => setGanttView('resources')}>资源占用</Button><span>{content.summary}</span>{currentGanttView === 'resources' && <span>依赖见任务视图；并行占用不等于超载</span>}</>}
    </>;
    const message = data.message || content.error;
    return <AnalysisFrame option={option} {...(message ? {} : analysisChartViewport(kind, content.option))} subtitle={option.dataMode === 'sample' ? '示例数据' : stale ? '数据已过期' : option.unit}
        toolbar={kind === 'Graph' || hierarchical || advancedGantt || content.zeroBranches.length > 0 && !data.message ? toolbar : undefined} bodyRef={size.body}
        footer={selection || data.updatedAt ? <>{selection && <><span>已选：{selection}</span><Button disabled={!interactive} onClick={clear}>清除选择</Button></>}{data.updatedAt && <span>更新 {data.updatedAt}</span>}</> : undefined}>
        {message ? <ChartEmptyOverlay state={{ status: data.status === 'error' || data.status === 'missingModelId' ? data.status : data.error || content.error ? 'error' : data.status, message }} /> : kind === 'PivotTable' ? <PivotTableView key={data.selectionReset} rows={data.rows} option={option} interactive={interactive} onSelect={choose} /> :
            kind === 'BulletChart' ? <BulletView rows={data.rows} option={option} interactive={interactive} onSelect={choose} /> :
                <EChartsView option={content.option as DataRecord} renderer={resolveChartRenderer(component.option, canvas)} events={events} onChart={value => { chart.current = value; }} label={option.heading}
                    onApplied={instance => { const saved = parallelBrush.current; if (kind === 'ParallelCoordinates' && saved?.epoch === parallelEpoch) saved.intervals.forEach((intervals, index) => { if (intervals.length) instance.dispatchAction({ type: 'axisAreaSelect', parallelAxisIndex: index, intervals }, { silent: true }); }); }}
                    interactionKey={interactionKey} />}
    </AnalysisFrame>;
}
