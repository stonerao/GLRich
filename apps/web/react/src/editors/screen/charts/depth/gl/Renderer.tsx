import { useEffect, useMemo, useRef, useState } from 'react';
import { type DataRecord } from '@w3d/screen-core';
import { Button } from '@w3d/ui';
import type { ScreenRendererProps } from '../../../types';
import { EChartsView } from '../../../runtime/EChartsView';
import { ChartEmptyOverlay } from '../../../runtime/ChartEmptyOverlay';
import { resolveChartTheme } from '../../../runtime/echarts/options';
import { useRenderStatus } from '../../../runtime/health';
import { useComponentEvent } from '../../../data/provider';
import { buildGLChart } from './options';
import { glPointPayload } from './events';
import { useDepthVisibility } from '../visibility';
import '../styles.css';

let ready: Promise<void> | undefined;
export function ensureChartGL() {
    return ready ||= import('echarts-gl/lib/component/grid3D.js').then(() => Promise.all([import('echarts-gl/lib/chart/bar3D.js'), import('echarts-gl/lib/chart/surface.js'), import('echarts-gl/lib/chart/scatter3D.js')])).then(() => undefined).catch(error => { ready = undefined; throw error; });
}
export default function GLChart({ component, canvas, editing, interacting, previewing, dataState }: ScreenRendererProps) {
    const host = useRef<HTMLDivElement>(null), visibility = useDepthVisibility(host), events = useComponentEvent(component), [loaded, setLoaded] = useState(false), [error, setError] = useState(''), [retry, setRetry] = useState(0);
    useEffect(() => { let alive = true; setError(''); ensureChartGL().then(() => { if (alive) setLoaded(true); }, error => { if (alive) setError(error instanceof Error ? error.message : '三维图表加载失败'); }); return () => { alive = false; }; }, [retry]);
    const result = useMemo(() => { try { return { option: buildGLChart(component), error: '' }; } catch (error) { return { option: {} as DataRecord, error: error instanceof Error ? error.message : '三维图表数据无效' }; } }, [component]);
    const theme = useMemo(() => resolveChartTheme(component, canvas), [component.theme, canvas]);
    useRenderStatus(error || result.error, !loaded && !error);
    const emit = (trigger: string, point: DataRecord) => { if (editing || !events.enabled || !point.seriesType) return; void events.emit(trigger, glPointPayload(point)); };
    return <div ref={host} className="screen-depth-chart" data-gl-export-state={error || result.error || dataState?.error ? 'error' : !loaded || dataState?.loading ? 'loading' : result.option.__missingValue ? 'empty' : 'ready'} onClick={event => event.stopPropagation()} onDoubleClick={event => event.stopPropagation()}>
        {error || result.error ? <ChartEmptyOverlay state={{ status: 'error', message: error || result.error }} action={error && <Button data-runtime-control onClick={() => setRetry(value => value + 1)}>重新加载</Button>} /> : !loaded ? <span role="status">正在加载三维图表…</span> : result.option.__missingValue ? <ChartEmptyOverlay state={{ status: 'empty' }} /> : <EChartsView option={result.option} theme={theme} renderer="canvas" label={component.chartConfig?.title || '三维图表'} retain3DCamera interactionKey={JSON.stringify([component.id, component.key || component.chartConfig?.key, component.request, dataState?.requestIdentity])} paused={!visibility.visible || !previewing && (Boolean(editing && !interacting) || !events.enabled) || visibility.reducedMotion}
            events={{ click: point => emit('click', point), dblclick: point => emit('dblclick', point) }} />}
        {result.option.__notice ? <span className="screen-depth-notice" role="status">{String(result.option.__notice)}</span> : null}
    </div>;
}
