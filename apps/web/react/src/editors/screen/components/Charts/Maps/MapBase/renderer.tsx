import { useMemo } from 'react';
import { record } from '@w3d/screen-core';
import { Button } from '@w3d/ui';
import type { ScreenRendererProps } from '../../../../types';
import { useComponentEvent } from '../../../../data/provider';
import { EChartsView } from '../../../../runtime/EChartsView';
import { chartHasData, resolveChartOption, resolveChartRenderer, resolveChartTheme } from '../../../../runtime/echarts/options';
import { useRenderStatus } from '../../../../runtime/health';
import { useRegion } from '../../../../maps/region/useRegion';
import { applyRegionData } from '../../../../maps/region/model';
import { usePageVisibility } from '../../../../controls/clock';
import './style.css';

export function MapBaseRenderer({ component, canvas, editing, interacting }: ScreenRendererProps) {
    const events = useComponentEvent(component), interactive = events.enabled && (!editing || interacting === true), visible = usePageVisibility(), region = useRegion(component, interactive), config = record(component.option.mapRegion);
    const renderer = resolveChartRenderer(component.option, canvas), svgTrail = renderer === 'svg' && Array.isArray(component.option.series) && component.option.series.some(item => record(item).type === 'lines' && record(record(item).effect).show !== false && Number(record(record(item).effect).trailLength) > 0);
    const result = useMemo(() => { try { return { option: applyRegionData(resolveChartOption({ ...component, request: undefined }, canvas), component, region.key, interactive, renderer), error: '' }; } catch (reason) { return { option: {}, error: reason instanceof Error ? reason.message : '地图数据无效' }; } }, [component, canvas, region.key, interactive, renderer]);
    const theme = useMemo(() => resolveChartTheme(component, canvas), [component.theme, canvas]), error = region.error || result.error;
    useRenderStatus(error, region.loading);
    return <div className="screen-region-map" data-runtime-control={interactive || undefined}>
        {region.data ? <EChartsView option={result.option} theme={theme} renderer={renderer} label={component.chartConfig?.title || '区域地图'} empty={!chartHasData(result.option)} paused={!interactive || !visible} events={{ click: region.drill }} /> : <p role={error ? 'alert' : 'status'}>{error || '正在加载地图…'}</p>}
        {config.enter === true && (region.current.adcode !== 'china' || editing) && <nav className="screen-region-actions" aria-label="区域地图导航"><Button size="sm" disabled={!interactive || region.loading || region.current.adcode === 'china'} onClick={region.back} style={{ color: String(config.backColor ?? '#fff'), fontSize: Number(config.backSize ?? 20) }}>← 返回上级</Button><span>{region.current.name}</span></nav>}
        {(region.notice || region.data && error || svgTrail) && <p className="screen-region-notice" role="status">{error || region.notice || 'SVG 显示移动箭头；飞线尾迹需要 Canvas 渲染。'}</p>}
    </div>;
}
