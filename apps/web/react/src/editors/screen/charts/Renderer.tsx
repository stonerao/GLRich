import { ComparativeViewport } from './standard/comparative/Viewport';
import { WaterfallViewport } from './standard/waterfall/Viewport';
import { waterfallClickPayload } from './standard/waterfall/events';
import { DialViewport } from './families/dial/Viewport';
import { GradientViewport } from './families/gradient/Viewport';
import { useEffect, useMemo, useState } from 'react';
import { record, type DataRecord } from '@w3d/screen-core';
import { Button } from '@w3d/ui';
import type { ScreenRendererProps } from '../types';
import { EChartsView } from '../runtime/EChartsView';
import { ChartEmptyOverlay } from '../runtime/ChartEmptyOverlay';
import { chartHasData, resolveChartOption, resolveChartRenderer, resolveChartTheme } from '../runtime/echarts/options';
import { pieDataCount } from '../runtime/echarts/families';
import { PeriodTrend } from './analysis/PeriodTrend';
import { componentAnalysisKind } from './analysis/kinds';
import { AnalysisRenderer } from './analysis/Renderer';
import './styles.css';
import { useRenderStatus } from '../runtime/health';
import { useComponentEvent } from '../data/provider';
import { scalarValue } from './standard/data';
import { Progress } from './standard/Dom';
import { Capsule } from './standard/capsule/Renderer';
import { WordCloud } from './standard/Cloud';
import './standard/styles.css';
import { DepthCanvas } from './depth/canvas/Renderer';
import { depthCanvasKeys } from './depth/Settings';
import { MapBaseRenderer } from '../components/Charts/Maps/MapBase/renderer';
import { WordCloudRenderer } from '../components/Informations/Mores/WordCloud/renderer';
import { GLChartLoader } from './depth/gl/Loader';
import { cartesianEventKeys, cartesianPointValue, legendEventKeys } from './events';
import { originalChartPoint, originalChartRow, transferChartRowOrigin } from '../data/model/chart-origin';
import { klinePeriodAllowed, klinePeriodOptions, klineSourceInterval } from './standard/kline/model';
import { useAppTheme } from '../../../app/theme';

function StandardChart({ component, canvas, editing, interacting, previewing, dataState }: ScreenRendererProps) {
    const key = component.key || component.chartConfig?.key || '', canonicalPeriod = String(record(component.option.period).current || 'day');
    const [period, setPeriod] = useState(canonicalPeriod), events = useComponentEvent(component);
    const { theme: appearance } = useAppTheme();
    useEffect(() => setPeriod(canonicalPeriod), [canonicalPeriod, component.id]);
    const runtime = useMemo(() => key === 'KLine' ? { ...component, option: { ...component.option, period: { ...record(component.option.period), current: period } } } : component, [component, key, period]);
    const result = useMemo<{ option: DataRecord; error: string }>(() => {
        try {
            const option = resolveChartOption(runtime, canvas);
            const legend = record(option.legend), textStyle = record(legend.textStyle);
            const sourceStyle = record(record(runtime.option.legend).textStyle);
            if (key !== 'PieCommon' || !editing || appearance !== 'light' || sourceStyle.color || canvas?.backgroundImage || !legend.show) return { option, error: '' };
            const next = { ...option, legend: { ...legend, textStyle: { ...textStyle, color: '#3f4858' } } };
            transferChartRowOrigin(option, next);
            return { option: next, error: '' };
        }
        catch (reason) { return { option: {}, error: reason instanceof Error ? reason.message : '图表数据结构无效' }; }
    }, [runtime, canvas, key, editing, appearance]);
    useRenderStatus(result.error);
    const option = result.option;
    const theme = useMemo(() => resolveChartTheme(component, canvas), [component.theme, canvas]);
    const renderer = resolveChartRenderer(component.option, canvas);
    const emit = (trigger: string, point: DataRecord) => {
        if (editing || !events.enabled || !point.seriesType) return;
        if (key === 'Waterfall' && trigger === 'click') {
            const payload = waterfallClickPayload(point);
            if (payload) void events.emit(trigger, payload);
            return;
        }
        const relation = key === 'Graph' || key === 'Sankey', sourcePoint = relation && point.dataType !== 'edge' ? undefined : originalChartPoint(option, point.seriesIndex, point.dataIndex), originalData = sourcePoint ? sourcePoint.row : originalChartRow(option, point.data), data = record(originalData); if (key === 'RingGroup' && point.name === '') return;
        const series = record(Array.isArray(option.series) ? option.series[Number(point.seriesIndex || 0)] : option.series);
        const xAxis = record(Array.isArray(option.xAxis) ? option.xAxis[Number(series.xAxisIndex || 0)] : option.xAxis), yAxis = record(Array.isArray(option.yAxis) ? option.yAxis[Number(series.yAxisIndex || 0)] : option.yAxis);
        const value = sourcePoint ? point.value : cartesianEventKeys.has(key) ? cartesianPointValue(point, yAxis.type === 'category' && xAxis.type !== 'category') : key === 'PieCircle' || key === 'WaterPolo' ? scalarValue(component) : Object.hasOwn(data, 'rawValue') ? data.rawValue : Object.hasOwn(data, 'valueDelta') ? data.valueDelta : originalChartRow(option, point.value);
        const relationData = record(point.data), name = relation && sourcePoint ? `${String(relationData.sourceLabel)} → ${String(relationData.targetLabel)}` : sourcePoint ? point.name : Object.hasOwn(data, 'rawName') ? data.rawName : point.name;
        void events.emit(trigger, { name, value, ...key === 'PieCommon' ? { percent: point.percent } : {}, dataIndex: sourcePoint?.dataIndex ?? data.originalIndex ?? data.dataIndex ?? point.dataIndex, seriesName: point.seriesName, seriesIndex: point.seriesIndex, row: sourcePoint ? sourcePoint.row : data.row, data: originalData });
    };
    const chartProps = {
        option, theme, renderer, label: component.chartConfig?.title || '图表', empty: !chartHasData(option), interactionKey: JSON.stringify([component.id, key, component.request, dataState?.requestIdentity]),
        events: {
            click: (point: DataRecord) => emit('click', point),
            dblclick: (point: DataRecord) => emit('dblclick', point),
            mouseover: (point: DataRecord) => emit('mouseover', point),
            mouseout: (point: DataRecord) => emit('mouseout', point),
            ...(legendEventKeys.has(key) ? { legendselectchanged: (point: DataRecord) => {
                if (!editing && events.enabled) void events.emit('legendClick', { name: point.name, selected: point.selected });
            } } : {})
        }
    };
    const chart = result.error ? <div className="screen-chart-frame"><ChartEmptyOverlay state={{ status: 'error', message: result.error }} /></div>
        : key === 'Dial' ? <DialViewport {...chartProps} />
            : key === 'LineGradientSingle' ? <GradientViewport {...chartProps} />
            : key === 'BarComparative' ? <ComparativeViewport {...chartProps} interactive={!editing || Boolean(interacting) || Boolean(previewing)} />
                : key === 'Waterfall' ? <WaterfallViewport {...chartProps} interactive={!editing || Boolean(interacting) || Boolean(previewing)} />
            : <EChartsView {...chartProps} highlightCycle={key === 'PieCommon' && component.option.isCarousel ? 1000 : 0} highlightCount={pieDataCount(option)} />;
    return <div className="screen-standard-chart" onClick={event => event.stopPropagation()} onDoubleClick={event => event.stopPropagation()}>
        {key === 'KLine' && <div className="screen-kline-periods" data-runtime-control>{klinePeriodOptions(component.option).map(item => {
            const allowed = klinePeriodAllowed(component.option, String(item.value));
            return <Button key={String(item.value)} size="sm" variant={period === item.value ? 'secondary' : 'ghost'} aria-pressed={period === item.value} disabled={!allowed} title={allowed ? undefined : '来源周期不能直接汇总为此周期'} onClick={() => setPeriod(String(item.value))}>{String(item.label)}</Button>;
        })}<span className="screen-kline-note" title={option.__periodSourceNotice ? String(option.__periodSourceNotice) : undefined}>{String(record(component.option.period).timeZone || 'UTC')} 周期 · {option.__periodSourceNotice ? klineSourceInterval(component.option) === 'unknown' ? '来源周期未声明' : '仅已加载记录' : '运行时切换'}</span></div>}
        {option.__periodWarning ? <span className="screen-period-warning" role="status">{String(option.__periodWarning)}</span> : null}
        {option.__visualMapWarning ? <span className="screen-period-warning" role="status">{String(option.__visualMapWarning)}</span> : null}
        {option.__regressionWarning ? <span className="screen-period-warning" role="status">{String(option.__regressionWarning)}</span> : null}{chart}
    </div>;
}
export function ChartRenderer(props: ScreenRendererProps) {
    const key = props.component.key || props.component.chartConfig?.key || '';
    if (key === 'MapBase') return <MapBaseRenderer {...props} />;
    if (key === 'WordCloud') return <WordCloudRenderer {...props} />;
    if (depthCanvasKeys.has(key)) return <DepthCanvas {...props} />;
    if (key === 'Bar3D' || key === 'Surface3D') return <GLChartLoader {...props} />;
    if (key === 'CapsuleChart') return <Capsule {...props} />;
    if (key === 'Process') return <Progress {...props} />;
    if (key === 'DynamicWordCloud') return <WordCloud {...props} />;
    const kind = componentAnalysisKind(props.component.key || props.component.chartConfig?.key || '', props.component.option);
    if (kind) return <AnalysisRenderer {...props} kind={kind} />;
    return (props.component.key || props.component.chartConfig?.key) === 'LineCommon' && props.component.option.comparisonMode === 'period'
        ? <PeriodTrend component={props.component} dataState={props.dataState} canvas={props.canvas} interactive={!props.editing || Boolean(props.selected)} chartInteractive={!props.editing || Boolean(props.interacting)} /> : <StandardChart {...props} />;
}
