import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Button, Dialog, DialogContent } from '@w3d/ui';
import { record, type DataRecord, type ScreenComponent } from '@w3d/screen-core';
import type { ScreenRendererProps } from '../../../types';
import { useComponentEvent } from '../../../data/provider';
import { useRenderStatus } from '../../../runtime/health';
import { ChartEmptyOverlay } from '../../../runtime/ChartEmptyOverlay';
import { cloneRuntime, sameRuntime } from '../../../runtime/scripts/clone';
import { display, numberOf } from '../../standard/data';
import { useDepthVisibility } from '../visibility';
import { createCanvasClock } from './clock';
import { canvasProjection } from './projection';
import { createEngine as barEngine } from './bar/engine';
import { createEngine as areaEngine } from './area/engine';
import { createEngine as pieEngine } from './pie/engine';
import { createEngine as mixedEngine } from './mixed/engine';
import type { CanvasEngine, EngineContext } from './types';
import '../styles.css';

const factories: Record<string, (context: EngineContext) => CanvasEngine> = { Bar25D: barEngine, Area25D: areaEngine, Pie25D: pieEngine, Mixed25D: mixedEngine };
const viewportScrollKeys = new Set(['Space', 'Home', 'End', 'PageUp', 'PageDown', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']);
export function DepthCanvas({ component, editing, interacting, previewing, dataState }: ScreenRendererProps) {
    const key = component.key || component.chartConfig?.key || '', host = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), tooltip = useRef<HTMLDivElement>(null), visibility = useDepthVisibility(host), events = useComponentEvent(component), [engine, setEngine] = useState<CanvasEngine | null>(null), [error, setError] = useState(''), [version, update] = useState(0), [image, setImage] = useState('');
    // 样式预览启用视觉时钟，事件派发仍由编辑状态单独阻断。
    const animate = (previewing === true || !editing && events.enabled) && !visibility.reducedMotion;
    // 页面事件会复制文档；按绘图配置比较并保留运行时函数和数据来源标记。
    const input = { id: component.id, key, chartConfig: component.chartConfig, option: component.option, request: component.request, attr: { x: 0, y: 0, w: component.attr.w, h: component.attr.h } } as ScreenComponent;
    const cached = useRef<ScreenComponent | null>(null);
    if (!cached.current || !sameRuntime(cached.current, input)) cached.current = cloneRuntime(input);
    const projectionSource = cached.current;
    const unavailable = Boolean(dataState?.loading || dataState?.error), sourceIdentity = JSON.stringify([key, component.id, component.request, dataState?.requestIdentity]);
    const projection = useMemo(() => canvasProjection(projectionSource, animate), [projectionSource, animate]), current = useRef({ projection, editing, events, unavailable });
    current.current = { projection, editing, events, unavailable };
    const owned = useRef<{ engine: CanvasEngine; clock: ReturnType<typeof createCanvasClock>; request: number } | null>(null), areaHover = useRef('');
    useEffect(() => { areaHover.current = ''; }, [projectionSource, editing, events.enabled]);
    useRenderStatus(error);
    useLayoutEffect(() => {
        const element = canvas.current;
        if (!element) return;
        const context = element.getContext('2d');
        if (!context) return;
        context.save();
        context.setTransform(1, 0, 0, 1, 0, 0);
        context.clearRect(0, 0, element.width, element.height);
        context.restore();
    }, [sourceIdentity]);
    useEffect(() => {
        if (!host.current || !canvas.current || !tooltip.current) return;
        let disposed = false;
        const changed = () => { if (!disposed) update(value => value + 1); }, fail = (reason: unknown) => { if (!disposed) setError(reason instanceof Error ? reason.message : '图表绘制失败'); };
        const clock = createCanvasClock(changed, fail), emit = (payload: DataRecord) => { const { projection, editing, events } = current.current; if (editing || !events.enabled) return;
            const row = record(payload.row), original = projection.rowMeta.get(row); void events.emit('click', { ...payload, row: original?.row ?? payload.row, dataIndex: original?.dataIndex ?? payload.dataIndex });
        };
        const value = factories[key]({ component: { get value() { return current.current.projection.component; } }, host: { value: host.current }, canvas: { value: canvas.current }, tooltip: { value: tooltip.current }, clock, events: { click: emit } });
        const state = { engine: value, clock, request: -1 }; owned.current = state; setEngine(value);
        let legendSignature = '[]';
        const draw = () => { if (current.current.unavailable) return; try { const previous = value.scrollSize?.value; if (current.current.projection.valid) value.render(); else canvas.current?.getContext('2d')?.clearRect(0, 0, canvas.current.width, canvas.current.height); const nextLegend = JSON.stringify(value.legendControls?.value || []), legendChanged = nextLegend !== legendSignature; legendSignature = nextLegend; if (legendChanged || value.scrollSize && (previous?.width !== value.scrollSize.value.width || previous?.height !== value.scrollSize.value.height)) changed(); setError(''); } catch (reason) { clock.setEnabled(false); fail(reason); } };
        const observer = new ResizeObserver(draw); observer.observe(host.current); draw();
        if (key === 'Bar25D' || key === 'Mixed25D') { const tick = () => { draw(); state.request = clock.request(tick); }; state.request = clock.request(tick); }
        return () => { disposed = true; observer.disconnect(); value.stop?.(); clock.dispose(); owned.current = null; };
    }, [sourceIdentity]);
    useEffect(() => { const state = owned.current; if (!state || unavailable) return; try { state.engine.stop?.(); state.engine.reset(); if (projection.valid) { state.engine.start?.(); state.engine.render(); } else canvas.current?.getContext('2d')?.clearRect(0, 0, canvas.current.width, canvas.current.height); update(value => value + 1); setError(''); } catch (reason) { state.clock.setEnabled(false); setError(reason instanceof Error ? reason.message : '图表配置无效'); } }, [projection, sourceIdentity, unavailable]);
    useEffect(() => { owned.current?.clock.setEnabled(animate && projection.valid && visibility.visible && !dataState?.loading && !dataState?.error && !error); }, [animate, projection.valid, visibility.visible, dataState?.loading, dataState?.error, error, engine]);
    const redraw = () => { try { engine?.render(); update(value => value + 1); } catch (reason) { setError(reason instanceof Error ? reason.message : '图表交互失败'); } };
    const interactive = !editing || interacting, tools = record(engine?.tools?.value), tip = record(engine?.tooltipData.value), items = Array.isArray(tip.items) ? tip.items.map(record) : [], tipVisible = engine?.tooltipVisible.value && record(engine.tooltipConfigComputed.value).show !== false;
    const scrollable = key === 'Bar25D' && record(component.option.bar25D).barWidthType === 'fixed' && (interactive || previewing === true);
    const snapshot = () => { try { return canvas.current?.toDataURL('image/png') || ''; } catch (reason) { setError(reason instanceof Error ? reason.message : '图表图片无法读取'); return ''; } };
    return <div className="screen-depth-chart" data-depth-kind={key} data-version={version} style={engine?.containerStyle?.value as CSSProperties} onClick={event => event.stopPropagation()}>
        <div ref={host} className="screen-depth-canvas-host" data-bar-scroll={scrollable ? record(component.option.bar25D).direction === 'horizontal' ? 'y' : 'x' : undefined} data-runtime-control={scrollable ? '' : undefined}
            role={scrollable ? 'region' : undefined} aria-label={scrollable ? (component.chartConfig?.title || key) + '绘图视口' : undefined} tabIndex={scrollable ? 0 : undefined}
            onScroll={scrollable ? () => { if (engine) engine.tooltipVisible.value = false; redraw(); } : undefined}
            onWheel={scrollable ? event => { const node = event.currentTarget; if (!event.ctrlKey && !event.metaKey && (node.scrollWidth > node.clientWidth || node.scrollHeight > node.clientHeight)) event.stopPropagation(); } : undefined}
            onKeyDown={scrollable ? event => { if (viewportScrollKeys.has(event.code)) event.stopPropagation(); } : undefined}
            onKeyUp={scrollable ? event => { if (viewportScrollKeys.has(event.code)) event.stopPropagation(); } : undefined}
            onPointerMove={event => {
                if (!interactive || !projection.valid) return;
                engine?.move(event.nativeEvent); update(value => value + 1);
                if (key !== 'Area25D' || editing || !events.enabled) return;
                const hit = engine?.hit(event.nativeEvent), marker = hit ? JSON.stringify([hit.dataIndex, hit.seriesIndex]) : '';
                if (areaHover.current === marker) return;
                areaHover.current = marker;
                if (hit) { const original = projection.rowMeta.get(record(hit.row)); void events.emit('hover', { ...hit, row: original?.row ?? hit.row, dataIndex: original?.dataIndex ?? hit.dataIndex }); }
            }} onPointerLeave={() => { areaHover.current = ''; engine?.leave(); update(value => value + 1); }} onClick={event => {
            event.stopPropagation(); if (!interactive || !engine || !projection.valid) return; engine.move(event.nativeEvent); engine.click(event.nativeEvent); const hit = engine.hit(event.nativeEvent);
            if (hit && !editing) { const original = projection.rowMeta.get(record(hit.row)); void events.emit('click', { ...hit, row: original?.row ?? hit.row, dataIndex: original?.dataIndex ?? hit.dataIndex }); } redraw();
        }}>{engine?.scrollSize && <div aria-hidden="true" className="screen-depth-scroll-size" style={{ width: engine.scrollSize.value.width, height: engine.scrollSize.value.height }} />}<canvas ref={canvas} role="img" aria-label={component.chartConfig?.title || key} />
            {engine?.legendControls?.value.map(control => <Button key={control.key} variant="ghost" className="screen-pie-legend-hit" data-runtime-control
                aria-label={control.label} title={control.description} aria-pressed={control.pressed} disabled={!interactive || control.disabled}
                style={{ left: control.x, top: control.y, width: control.width, height: control.height, pointerEvents: !interactive || control.disabled ? 'none' : undefined }}
                onKeyDown={event => { if (event.code === 'Space') event.stopPropagation(); }}
                onKeyUp={event => { if (event.code === 'Space') event.stopPropagation(); }}
                onClick={event => { event.stopPropagation(); engine.activateLegend?.(control.key); redraw(); }}>
                <span className="mogl-visually-hidden">{control.label}</span>
            </Button>)}
            <div ref={tooltip} className="screen-depth-tooltip" style={{ ...engine?.tooltipStyle.value as CSSProperties, display: tipVisible ? undefined : 'none' }} role={tipVisible ? 'tooltip' : undefined}>
                <strong>{display(tip.category ?? tip.name)}</strong>{items.length ? items.map((item, index) => {
                    const requested = String(item.icon || (key === 'Mixed25D' ? 'circle' : 'rect'));
                    const marker = key === 'Bar25D' || key === 'Mixed25D' ? ['circle', 'rect', 'roundRect', 'triangle', 'diamond'].includes(requested) ? requested : key === 'Mixed25D' ? 'square' : 'rect' : undefined;
                    const color = String(item.color || '#31c7d5');
                    return <div key={index}><i aria-hidden="true" data-marker={marker} style={marker === 'triangle' ? { borderBottomColor: color } : { background: color }} /><span>{display(item.name)}</span><span>{display(numberOf(item.value))}{String(item.suffix || '')}</span></div>;
                }) : <div><span>{display(numberOf(tip.value))}{tip.percent ? ' · ' + String(tip.percent) + '%' : ''}</span></div>}
            </div>
        </div>
        <ChartEmptyOverlay state={{ status: error ? 'error' : !projection.valid ? 'empty' : 'ok', message: error || (projection.zeroTotal ? '总量为 0，暂无可分配扇区' : undefined) }} />
        {projection.missing > 0 && <span className="screen-depth-notice" role="status">{projection.missing} 条记录含缺测{key === 'Pie25D' ? '或无效占比，未计入扇区' : '，缺口保持未知'}</span>}
        {Boolean(tools.exportImage || tools.zoomPreview) && <div className="screen-depth-tools" data-runtime-control>{tools.exportImage ? <Button size="sm" disabled={editing || !events.enabled} onClick={() => { const url = snapshot(); if (!url) return; const link = document.createElement('a'); link.href = url; link.download = (component.chartConfig?.title || key) + '.png'; link.click(); }}>导出图片</Button> : null}{tools.zoomPreview ? <Button size="sm" onClick={() => setImage(snapshot())}>放大预览</Button> : null}</div>}
        {Boolean(tools.dataZoom) && engine?.zoomStart && engine.zoomEnd && <div className="screen-depth-zoom" data-runtime-control><label>起点<input aria-label="数据缩放起点" type="range" min="0" max={engine.zoomEnd.value - 1} value={engine.zoomStart.value} onChange={event => { if (engine.zoomStart) engine.zoomStart.value = Number(event.target.value); redraw(); }} /></label><label>终点<input aria-label="数据缩放终点" type="range" min={engine.zoomStart.value + 1} max="100" value={engine.zoomEnd.value} onChange={event => { if (engine.zoomEnd) engine.zoomEnd.value = Number(event.target.value); redraw(); }} /></label></div>}
        <Dialog open={Boolean(image)} onOpenChange={open => { if (!open) setImage(''); }}><DialogContent title="图表预览" className="screen-depth-image-dialog"><img src={image || undefined} alt={component.chartConfig?.title || key} /></DialogContent></Dialog>
    </div>;
}
