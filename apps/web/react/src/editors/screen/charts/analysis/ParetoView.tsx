import { useEffect, useMemo, useRef, useState } from 'react';
import { Button, Select } from '@w3d/ui';
import { record, type DataRecord, type ScreenComponent } from '@w3d/screen-core';
import { EChartsView, type ChartEvents } from '../../runtime/EChartsView';
import { ChartEmptyOverlay } from '../../runtime/ChartEmptyOverlay';
import { resolveChartRenderer } from '../../runtime/echarts/options';
import { AnalysisFrame, useAnalysisStale } from './Frame';
import { useAnalysisInteraction } from './interaction';
import { analysisInteractionKey } from './interaction-key';
import { useInsightValue } from './scope';
import { paretoChart, paretoModel } from './charts/pareto';
import { formatNumber } from './data';
import { insightThemes } from './themes';
import type { AnalysisOption } from './types';
import type { ScreenRendererProps } from '../../types';
import './view.css';

export function ParetoView({ component, canvas = {}, interactive, emitEvents, dataState, chartInteractive = interactive }: {
    component: ScreenComponent; canvas?: DataRecord; interactive: boolean; emitEvents: boolean; dataState?: ScreenRendererProps['dataState']; chartInteractive?: boolean;
}) {
    const option = component.option as unknown as AnalysisOption, data = useAnalysisInteraction(component, interactive, emitEvents, { excludeOwnFilter: true, dataState }), stale = useAnalysisStale({ ...option, updatedAt: data.updatedAt });
    const [selected, setSelected] = useState({ key: '', label: '' });
    const selectedRef = useRef(''), selectRef = useRef(data.select); selectRef.current = data.select;
    const result = useMemo(() => {
        try { return { model: paretoModel(data.rows, option), error: '' }; }
        catch (reason) { return { model: null, error: reason instanceof Error ? reason.message : '帕累托数据无效' }; }
    }, [data.rows, option]);
    const model = result.model, message = data.message || result.error;
    const chart = useMemo(() => model ? paretoChart(model, insightThemes[option.themePreset] || insightThemes['bi-light'], option) : {}, [model, option]);
    const group = option.filterScope || '', sample = option.dataMode === 'sample';
    const filters = useInsightValue(data.scope.filters(group, sample)), time = useInsightValue(data.scope.timeChannel(option.timeScope || ''));
    const current = useInsightValue(data.scope.channel(option.interactionScope || '', sample));
    const otherFilters = JSON.stringify(Object.entries(filters).filter(([id]) => id !== component.id));
    const semantics = JSON.stringify([option.fields, option.aggregate, option.paretoThreshold, option.rowKey, option.selectionMode, option.interactionScope]);
    const foreign = current && (current.ownerId || current.sourceId) !== component.id ? current : null;
    function clear() { selectedRef.current = ''; setSelected({ key: '', label: '' }); selectRef.current(null); }
    useEffect(() => { if (selectedRef.current) { selectedRef.current = ''; setSelected({ key: '', label: '' }); selectRef.current(null); } }, [data.selectionReset, option.dataset, semantics, otherFilters, time]);
    useEffect(() => { if (foreign && selectedRef.current) { selectedRef.current = ''; setSelected({ key: '', label: '' }); selectRef.current(null); } }, [foreign]);
    function choose(key: string) {
        if (!interactive) return;
        if (!key) { clear(); return; }
        const item = model?.items.find(item => item.key === key); if (!item) return;
        if (data.select({ kind: 'rows', label: item.label, rows: item.rows, value: key })) { selectedRef.current = key; setSelected({ key, label: item.label }); }
    }
    function chooseThreshold() {
        if (!interactive || !model || model.cutIndex < 0) return;
        const items = model.items.slice(0, model.cutIndex + 1), label = '累计达到 ' + model.threshold + '% 的 ' + items.length + ' 类';
        if (data.select({ kind: 'rows', label, rows: items.flatMap(item => item.rows), value: '@threshold' })) { selectedRef.current = '@threshold'; setSelected({ key: '@threshold', label }); }
    }
    const events: ChartEvents = { click: event => { const key = record(event.data).sourceKey; if (chartInteractive && typeof key === 'string') choose(key); } };
    return <AnalysisFrame option={option} minimumBodyHeight={message ? undefined : 240} subtitle={(sample ? '示例数据 · ' : stale ? '数据已过期 · ' : '') + '已加载范围 · ' + (option.aggregate === 'count' ? '原始记录计数' : '按类别求和')}
        toolbar={!message && <><Select label="帕累托类别选择" placeholder="全部类别" disabled={!interactive} value={selected.key} options={[{ value: '', label: '全部类别' }, ...(selected.key === '@threshold' ? [{ value: '@threshold', label: selected.label, disabled: true }] : []), ...model?.items.map(item => ({ value: item.key, label: item.label + ' · ' + formatNumber(item.value) + ' ' + model.unit + ' · ' + item.rows.length + ' 条' })) || []]} onValueChange={choose} />
            <Button disabled={!interactive || !model || model.cutIndex < 0} aria-pressed={selected.key === '@threshold'} onClick={chooseThreshold}>选择达到 {model?.threshold || 80}% 的类别</Button>{selected.key && <Button disabled={!interactive} onClick={clear}>清除选择</Button>}</>}
        footer={!message && model && <details className="chart-pareto-explanation"><summary>当前 {model.rows}／已加载 {data.source.length} 条，{model.items.length} 类；总计 {formatNumber(model.total)} {model.unit}。{model.total === 0 ? '总值为 0，占比未定义。' : '前 ' + (model.cutIndex + 1) + ' 类累计 ' + formatNumber(model.items[model.cutIndex]?.cumulative) + '%。'} 统计说明</summary>
            <p>按贡献降序累计，阈值选择包含首次达到阈值的类别；仅反映当前已加载、已筛选范围。点击图元选择该类别原记录，贡献排名不表示因果。</p>{selected.label && <p>已选：{selected.label}</p>}
        </details>}>
        {message ? <ChartEmptyOverlay state={{ status: data.status === 'error' || data.status === 'missingModelId' ? data.status : data.error || result.error ? 'error' : data.status, message }} /> : <EChartsView option={chart} renderer={resolveChartRenderer(component.option, canvas)} events={events} label={option.heading}
            interactionKey={analysisInteractionKey(component, 'Pareto', { source: 'loaded', requestIdentity: dataState?.requestIdentity, reset: data.selectionReset })} />}
    </AnalysisFrame>;
}
