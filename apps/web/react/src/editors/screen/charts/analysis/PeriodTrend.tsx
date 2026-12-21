import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Button, Select } from '@w3d/ui';
import { comparisonTrend, record, type AnalysisAggregate, type DataRecord, type ScreenComponent } from '@w3d/screen-core';
import { EChartsView, type ChartEvents, type ChartInstance } from '../../runtime/EChartsView';
import { ChartEmptyOverlay } from '../../runtime/ChartEmptyOverlay';
import { resolveChartRenderer } from '../../runtime/echarts/options';
import { useInsightRows, useInsightScope, useInsightValue } from './scope';
import { analysisInteractionKey } from './interaction-key';
import { useAnalysisStale } from './Frame';
import { insightStyle, insightThemes } from './themes';
import type { InsightTheme } from './theme-types';
import type { AnalysisOption } from './types';
import type { ScreenRendererProps } from '../../types';
import './styles.css';

const allDates = 'all';

export function PeriodTrend({ component, dataState, canvas = {}, interactive = true, chartInteractive = interactive }: { component: ScreenComponent; dataState?: ScreenRendererProps['dataState']; canvas?: DataRecord; interactive?: boolean; chartInteractive?: boolean }) {
    const scope = useInsightScope(), option = component.option, group = String(option.filterScope || ''), sample = option.dataMode === 'sample';
    const selectionSource = JSON.stringify([component.request, dataState?.requestIdentity, option.dataMode, option.fields, option.aggregate, option.timeZone]);
    const { rows, message, status, updatedAt, error: dataError } = useInsightRows(component, scope, true, dataState);
    const reset = useInsightValue(scope.filterReset(group, sample));
    const [selection, setSelection] = useState<[number | null, number | null]>([null, null]);
    const chart = useRef<ChartInstance | null>(null), ready = useRef(false);
    const applied = useRef<{ option?: DataRecord; brush?: string; zoom?: string }>({});
    const [start, end] = selection;
    const result = useMemo(() => {
        try {
            const fields = record(option.fields);
            return { data: comparisonTrend(rows, { value: String(fields.value || ''), target: String(fields.target || ''), year: String(fields.year || ''), previous: String(fields.previous || ''), time: String(fields.time || '') }, String(option.aggregate || 'sum') as AnalysisAggregate),
                format: new Intl.DateTimeFormat('zh-CN', { timeZone: String(option.timeZone || 'Asia/Shanghai'), month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }), error: '' };
        } catch (reason) { return { data: [], format: null, error: reason instanceof Error ? reason.message : '趋势数据无效' }; }
    }, [rows, option.fields, option.aggregate, option.timeZone]);
    const palette = insightThemes[option.themePreset as InsightTheme] || insightThemes['bi-light'];
    const label = (time: number) => result.format?.format(time) || '';
    const chartOption = useMemo<DataRecord>(() => {
        const lines = [{ name: '当前', field: 'current' as const }, ...(option.showTarget ? [{ name: '目标', field: 'target' as const }] : []),
            ...(option.showYear ? [{ name: '去年同期', field: 'year' as const }] : []), ...(option.showPrevious ? [{ name: '上期同期', field: 'previous' as const }] : [])];
        return {
            color: palette.colors, textStyle: { color: palette.text }, tooltip: { trigger: 'axis', confine: true },
            legend: { left: 0, right: option.showBrush ? 88 : 0, textStyle: { color: palette.text } },
            grid: { left: 12, right: 16, top: 48, bottom: option.showZoom ? 46 : 12, containLabel: true },
            toolbox: option.showBrush ? { id: 'period-tools', right: 0, iconStyle: { borderColor: palette.muted }, feature: { brush: { type: ['lineX', 'clear'], title: { lineX: '选择时间区间', clear: '清除区间' } } } } : [],
            brush: option.showBrush ? { id: 'period-brush', xAxisIndex: 0, brushMode: 'single', brushLink: 'all', outOfBrush: { colorAlpha: .25 } } : [],
            xAxis: { type: 'category', data: result.data.map(point => result.format?.format(point.time) || ''), axisLabel: { color: palette.muted, alignMinLabel: 'left', alignMaxLabel: 'right', hideOverlap: true } },
            yAxis: { type: 'value', name: option.unit, axisLabel: { color: palette.muted }, splitLine: { lineStyle: { color: palette.border } } },
            dataZoom: option.showZoom ? [{ id: 'period-inside', type: 'inside' }, { id: 'period-slider', type: 'slider', height: 16, bottom: 4 }] : [],
            series: lines.map(item => ({ id: item.field, name: item.name, type: 'line', connectNulls: false,
                sampling: result.data.every(point => point[item.field] !== null) ? 'lttb' : undefined,
                data: result.data.map(point => ({ value: point[item.field], time: point.time })), showSymbol: result.data.length <= 31 }))
        };
    }, [result, palette, option.unit, option.showBrush, option.showZoom, option.showTarget, option.showYear, option.showPrevious]);
    function publish(from: number | null, to: number | null) {
        setSelection([from, to]);
        const previous = scope.filters(group, sample).value[component.id];
        if (from === null) { if (previous) scope.setFilter(group, component.id, null, sample); return; }
        const last = to ?? from;
        if (previous?.field === 'time' && 'range' in previous && previous.range[0] === from && previous.range[1] === last) return;
        scope.setFilter(group, component.id, { field: 'time', range: [from, last] }, sample);
    }
    function choose(value: string) { if (interactive) { const time = value === allDates ? null : Number(value); publish(time, time); } }
    function syncViewport() {
        const instance = chart.current;
        if (!instance || instance.isDisposed() || !ready.current || !result.data.length) return;
        if (applied.current.option !== chartOption) applied.current = { option: chartOption };
        const a = result.data.findIndex(point => point.time === start), b = result.data.findIndex(point => point.time === (end ?? start));
        const window = a >= 0 && b >= 0 ? [a, b] : [0, result.data.length - 1];
        const zoom = JSON.stringify(window);
        if (option.showZoom && zoom !== applied.current.zoom) {
            applied.current.zoom = zoom; instance.dispatchAction({ type: 'hideTip' }, { silent: true });
            instance.dispatchAction({ type: 'dataZoom', dataZoomIndex: 0, startValue: window[0], endValue: window[1] }, { silent: true });
        }
        const areas = a >= 0 && b >= 0 ? [{ brushType: 'lineX', xAxisIndex: 0, coordRange: [a, b] }] : [], brush = JSON.stringify(areas);
        if (option.showBrush && brush !== applied.current.brush) { applied.current.brush = brush; instance.dispatchAction({ type: 'brush', areas }, { silent: true }); }
    }
    const events: ChartEvents = {
        finished: () => { ready.current = true; syncViewport(); },
        click: event => { const time = record(event.data).time; if (typeof time === 'number' && chartInteractive) publish(time, time); },
        brushend: event => {
            if (!chartInteractive || !option.showBrush) return;
            const area = Array.isArray(event.areas) ? record(event.areas[0]) : {}, range = area.coordRange;
            if (!Array.isArray(range)) { publish(null, null); return; }
            const times = range.map(index => result.data[Math.round(Number(index))]?.time);
            if (times[0] !== undefined && times[1] !== undefined) publish(Math.min(times[0], times[1]), Math.max(times[0], times[1]));
        },
        datazoom: event => {
            if (!chartInteractive || !option.showZoom) return;
            const range = Array.isArray(event.batch) ? record(event.batch[0]) : event;
            const index = (value: unknown, percent: unknown) => typeof value === 'number' ? Math.round(value) : typeof percent === 'number' ? Math.round(percent * (result.data.length - 1) / 100) : -1;
            const a = index(range.startValue, range.start), b = index(range.endValue, range.end), first = Math.min(a, b), last = Math.max(a, b);
            if (!result.data[first] || !result.data[last]) return;
            if (first === 0 && last === result.data.length - 1) publish(null, null); else publish(result.data[first].time, result.data[last].time);
        }
    };
    useEffect(() => { syncViewport(); }, [chartOption, start, end]);
    useEffect(() => {
        setSelection([null, null]);
        return () => scope.setFilter(group, component.id, null, sample);
    }, [scope, group, component.id, sample, selectionSource]);
    useEffect(() => { setSelection([null, null]); }, [reset]);
    const stale = useAnalysisStale({ dataMode: option.dataMode as AnalysisOption['dataMode'], updatedAt, staleAfterSeconds: Number(option.staleAfterSeconds || 0) });
    const state = message || result.error, points = result.data.map(point => ({ value: String(point.time), label: label(point.time) }));
    return <section className="chart-period" style={insightStyle(option.themePreset as InsightTheme, String(option.density || 'standard')) as CSSProperties} aria-label={String(option.heading || '比较趋势')}>
        <header className="chart-period-header"><h3>{String(option.heading || '比较趋势')}</h3><span>{sample ? '示例数据' : stale ? '数据已过期' : String(option.unit || '')}</span></header>
        <div className="chart-period-body">{state ? <ChartEmptyOverlay state={{ status: status === 'error' || status === 'missingModelId' ? status : dataError || result.error ? 'error' : status, message: state }} /> : <EChartsView option={chartOption} renderer={resolveChartRenderer(option, canvas)} events={events}
            onChart={value => { chart.current = value; ready.current = false; applied.current = {}; }} label={String(option.heading || '比较趋势')} retainDataZoom={false}
            interactionKey={analysisInteractionKey(component, 'PeriodTrend', { source: 'period', requestIdentity: dataState?.requestIdentity, reset })} />}</div>
        <footer className="chart-period-toolbar" data-runtime-control>
            <Select label="选择趋势日期" placeholder="全部日期" disabled={!interactive || Boolean(state)} value={start === null ? allDates : String(start)} options={[{ value: allDates, label: '全部日期' }, ...points]} onValueChange={choose} />
            {start !== null && <><Select label="趋势结束日期" disabled={!interactive} value={String(end ?? start)} options={points.filter(point => Number(point.value) >= start)} onValueChange={value => { if (interactive) publish(start, Number(value)); }} />
                <Button disabled={!interactive} onClick={() => publish(null, null)}>清除日期选择</Button></>}
            {updatedAt ? <span>更新 {updatedAt}</span> : null}
        </footer>
    </section>;
}
