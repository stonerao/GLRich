import { useEffect, useMemo, useState } from 'react';
import type { DataRecord } from '@w3d/screen-core';
import { useComponentEvent } from '../../../../data/provider';
import { usePageVisibility } from '../../../../controls/clock';
import { EChartsView } from '../../../../runtime/EChartsView';
import { resolveChartOption, resolveChartRenderer, resolveChartTheme } from '../../../../runtime/echarts/options';
import { useRenderStatus } from '../../../../runtime/health';
import { applyWordCloudData, wordCloudData } from '../../../../charts/word-cloud/model';
import type { ScreenRendererProps } from '../../../../types';
import './style.css';

let registration: Promise<unknown> | null = null;
export function loadWordCloud() { return registration ||= import('echarts-wordcloud').catch(reason => { registration = null; throw reason; }); }
export function WordCloudRenderer({ component, canvas, editing, interacting, previewing = false }: ScreenRendererProps) {
    const [plugin, setPlugin] = useState({ ready: false, error: '' }), visible = usePageVisibility(), events = useComponentEvent(component), interactive = events.enabled && (!editing || interacting === true);
    useEffect(() => { let live = true; void loadWordCloud().then(() => { if (live) setPlugin({ ready: true, error: '' }); }, reason => { if (live) setPlugin({ ready: false, error: reason instanceof Error ? reason.message : '词云组件加载失败' }); }); return () => { live = false; }; }, []);
    const data = useMemo(() => wordCloudData(component), [component]), result = useMemo(() => {
        try { return { option: applyWordCloudData(resolveChartOption({ ...component, request: undefined }, canvas), component, interactive, visible && (previewing || !editing && interactive)), error: '' }; }
        catch (reason) { return { option: {}, error: reason instanceof Error ? reason.message : '词云配置无效' }; }
    }, [component, canvas, interactive, visible, editing, previewing]);
    const theme = useMemo(() => resolveChartTheme(component, canvas), [component.theme, canvas]), error = plugin.error || result.error;
    useRenderStatus(error, !plugin.ready && !error);
    const emit = (trigger: string, point: DataRecord) => { if (interactive && point.seriesType === 'wordCloud') { const source = point.data as DataRecord; void events.emit(trigger, { name: point.name, value: point.value, dataIndex: source.originalIndex ?? point.dataIndex, seriesName: point.seriesName, seriesIndex: point.seriesIndex, row: source.row, data: source }); } };
    return <div className="screen-word-cloud" data-runtime-control={interactive || undefined} onClick={event => event.stopPropagation()} onDoubleClick={event => event.stopPropagation()}>
        {plugin.ready && !result.error ? <EChartsView option={result.option} theme={theme} renderer={resolveChartRenderer(component.option, canvas)} label={component.chartConfig?.title || '词云'} empty={!data.words.length} paused={!visible || !interactive && !previewing} events={{ click: point => emit('click', point), dblclick: point => emit('dblclick', point), mouseover: point => emit('mouseover', point), mouseout: point => emit('mouseout', point) }} /> : <p role={error ? 'alert' : 'status'}>{error || '正在加载词云…'}</p>}
    </div>;
}
