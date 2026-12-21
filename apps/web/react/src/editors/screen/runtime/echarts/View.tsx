import { memo, useEffect, useRef, useState } from 'react';
import { ChartEmptyOverlay } from '../ChartEmptyOverlay';
import * as echarts from 'echarts/core';
import { BarChart, BoxplotChart, CandlestickChart, CustomChart, EffectScatterChart, FunnelChart, GaugeChart, GraphChart, HeatmapChart, LineChart, LinesChart, MapChart, ParallelChart, PictorialBarChart, PieChart, RadarChart, SankeyChart, ScatterChart, SunburstChart, TreeChart, TreemapChart } from 'echarts/charts';
import { BrushComponent, CalendarComponent, DataZoomComponent, DatasetComponent, GeoComponent, GraphicComponent, GridComponent, LegendComponent, MarkAreaComponent, MarkLineComponent, MarkPointComponent, ParallelComponent, RadarComponent, TitleComponent, ToolboxComponent, TooltipComponent, TransformComponent, VisualMapComponent } from 'echarts/components';
import { CanvasRenderer, SVGRenderer } from 'echarts/renderers';
import { LabelLayout, UniversalTransition } from 'echarts/features';
import ecStat from 'echarts-stat';
import 'echarts-liquidfill/src/liquidFill.js';
import { record, type DataRecord } from '@w3d/screen-core';
import { useRenderStatus } from '../health';
import { cloneRuntime } from '../scripts/clone';
import { captureChartInteraction, chartInteractionConfig, retainChartInteraction } from './interaction';
import { useChartInteractionCache, type ChartInteractionCache, type SavedChartInteraction } from './interaction-context';

echarts.use([BarChart, EffectScatterChart, FunnelChart, GaugeChart, LineChart, LinesChart, MapChart, GeoComponent, PieChart, RadarChart, ScatterChart, TreemapChart,
    BrushComponent, DataZoomComponent, DatasetComponent, GridComponent, LegendComponent, MarkAreaComponent, MarkLineComponent,
    MarkPointComponent, RadarComponent, TitleComponent, ToolboxComponent, TooltipComponent, TransformComponent, CanvasRenderer, SVGRenderer,
    BoxplotChart, CandlestickChart, CustomChart, GraphChart, HeatmapChart, ParallelChart, PictorialBarChart, SankeyChart, SunburstChart, TreeChart, CalendarComponent, GraphicComponent, ParallelComponent, VisualMapComponent, LabelLayout, UniversalTransition]);
echarts.registerTransform((ecStat as unknown as { transform: { regression: Parameters<typeof echarts.registerTransform>[0] } }).transform.regression);

export type ChartInstance = echarts.ECharts;
export type ChartEvents = Record<string, (event: DataRecord) => void>;
type AppliedInteraction = ({ chart: ChartInstance; key: string; option: DataRecord } | ({ chart: null } & SavedChartInteraction)) & { cache: ChartInteractionCache | null };

export const ChartView = memo(function ChartView({ option, optionPatch, theme, renderer = 'canvas', label = '图表', empty = false, events, onChart, onApplied, highlightCycle = 0, highlightCount = 0, paused, interactionKey, retainDataZoom = true, retain3DCamera = false }: {
    option: DataRecord; optionPatch?: unknown; theme?: DataRecord; renderer?: 'canvas' | 'svg'; label?: string; empty?: boolean;
    events?: ChartEvents; onChart?: (chart: ChartInstance | null) => void; onApplied?: (chart: ChartInstance) => void; highlightCycle?: number; highlightCount?: number;
    paused?: boolean; interactionKey?: string; retainDataZoom?: boolean; retain3DCamera?: boolean;
}) {
    const cache = useChartInteractionCache();
    const container = useRef<HTMLDivElement>(null), instance = useRef<echarts.ECharts | null>(null), callbacks = useRef({ events, onChart, onApplied, paused, retain3DCamera });
    const lifecycle = useRef<{ ensure: () => echarts.ECharts; dispose: (preserve?: boolean) => void } | null>(null);
    const applied = useRef<AppliedInteraction | null>(null);
    callbacks.current = { events, onChart, onApplied, paused, retain3DCamera };
    const [error, setError] = useState(''), [ready, setReady] = useState(false);
    useRenderStatus(error, !ready && !error);
    useEffect(() => {
        if (!container.current) return;
        const element = container.current;
        const ensure = () => {
            if (instance.current) return instance.current;
            const chart = echarts.init(element, theme, { renderer,
                width: Math.max(1, element.clientWidth), height: Math.max(1, element.clientHeight),
                ...(renderer === 'canvas' ? { devicePixelRatio: Math.min(2, Math.max(1, window.devicePixelRatio || 1)) } : {}) });
            instance.current = chart; callbacks.current.onChart?.(chart);
            for (const name of ['click', 'dblclick', 'mouseover', 'mouseout', 'globalout', 'datazoom', 'brushend', 'axisareaselected', 'finished', 'restore', 'legendselectchanged']) {
                chart.on(name, (event: unknown) => callbacks.current.events?.[name]?.(record(event)));
            }
            return chart;
        };
        const dispose = (preserve = true) => {
            const chart = instance.current;
            if (!chart) return;
            const previous = applied.current;
            if (preserve && previous?.chart === chart) {
                const saved = { key: previous.key, option: previous.option, snapshot: captureChartInteraction(chart, callbacks.current.retain3DCamera) };
                applied.current = { ...saved, chart: null, cache: previous.cache };
                if (previous.cache) previous.cache.current = saved;
            }
            callbacks.current.onChart?.(null); instance.current = null;
            chart.dispose();
        };
        lifecycle.current = { ensure, dispose }; ensure();
        const observer = new ResizeObserver(() => {
            const chart = instance.current, width = element.clientWidth, height = element.clientHeight;
            // 容器隐藏或切换视图时会短暂变成零尺寸，图表应保留上一次有效尺寸。
            if (!chart || !width || !height) return;
            chart.resize({ width, height });
            if (callbacks.current.paused) chart.getZr().animation.stop();
        });
        observer.observe(element);
        return () => {
            observer.disconnect(); dispose(); lifecycle.current = null;
        };
    }, [theme, renderer]);
    useEffect(() => {
        let saved: SavedChartInteraction | null = null;
        try {
            const chart = lifecycle.current?.ensure();
            const next = cloneRuntime(option), previous = applied.current;
            if (interactionKey !== undefined && previous?.key === interactionKey && previous.cache === cache) {
                if (chart && previous.chart === chart) saved = { key: previous.key, option: previous.option, snapshot: captureChartInteraction(chart, retain3DCamera) };
                else if (previous.chart === null) saved = previous;
            } else if (interactionKey !== undefined && cache?.current?.key === interactionKey) saved = cache.current;
            if (cache && cache.current?.key !== interactionKey) cache.current = null;
            if (chart && saved) retainChartInteraction(saved.option, next, saved.snapshot, retainDataZoom, retain3DCamera);
            chart?.setOption(next as echarts.EChartsCoreOption, { notMerge: true });
            if (optionPatch !== undefined) chart?.setOption(cloneRuntime(optionPatch) as echarts.EChartsCoreOption);
            if (chart) callbacks.current.onApplied?.(chart);
            applied.current = chart && interactionKey !== undefined ? { chart, key: interactionKey, option: cloneRuntime(chartInteractionConfig(option, retain3DCamera)), cache } : null;
            if (callbacks.current.paused) instance.current?.getZr().animation.stop();
            setError(''); setReady(true);
        }
        catch (reason) {
            // setOption 在解析模型时抛错可能留下主循环标记；下个有效配置必须用新实例。
            lifecycle.current?.dispose(false);
            applied.current = saved ? { ...saved, chart: null, cache } : null;
            if (cache) cache.current = saved;
            setError(reason instanceof Error ? reason.message : '图表配置无法显示'); setReady(false);
        }
    }, [option, optionPatch, theme, renderer, interactionKey, retainDataZoom, retain3DCamera, cache]);
    useEffect(() => { if (paused === undefined) return; const animation = instance.current?.getZr().animation; if (paused) animation?.stop(); else animation?.start(); }, [paused, option, theme, renderer]);
    useEffect(() => {
        const chart = instance.current, element = container.current;
        if (!chart || !element || !highlightCycle || !highlightCount || empty) return;
        let timer: ReturnType<typeof setInterval> | undefined, current = -1, hovered = false;
        const stop = () => { clearInterval(timer); timer = undefined; if (!chart.isDisposed() && current >= 0) chart.dispatchAction({ type: 'downplay', seriesIndex: 0, dataIndex: current }); };
        const start = () => {
            stop(); if (hovered || document.hidden) return;
            timer = setInterval(() => {
                if (chart.isDisposed()) return;
                if (current >= 0) chart.dispatchAction({ type: 'downplay', seriesIndex: 0, dataIndex: current });
                current = (current + 1) % highlightCount; chart.dispatchAction({ type: 'highlight', seriesIndex: 0, dataIndex: current });
            }, highlightCycle);
        };
        const enter = () => { hovered = true; stop(); }, leave = () => { hovered = false; start(); };
        element.addEventListener('mouseenter', enter); element.addEventListener('mouseleave', leave); document.addEventListener('visibilitychange', start); start();
        return () => { stop(); element.removeEventListener('mouseenter', enter); element.removeEventListener('mouseleave', leave); document.removeEventListener('visibilitychange', start); };
    }, [option, theme, renderer, empty, highlightCycle, highlightCount]);
    return <div className="screen-chart-frame" data-chart-state={error ? 'error' : ready ? 'ready' : 'loading'}><div ref={container} className="screen-chart" role="img" aria-label={label} />
        <ChartEmptyOverlay state={{ status: error ? 'error' : empty ? 'empty' : 'ok', message: error }} />
    </div>;
});
