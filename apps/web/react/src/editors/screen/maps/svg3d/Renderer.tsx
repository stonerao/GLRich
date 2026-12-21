import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type RefObject } from 'react';
import { record, type DataRecord } from '@w3d/screen-core';
import { Button } from '@w3d/ui';
import { useAssetUrls, usePageAssetScope } from '../../../../api/assets/provider';
import { useComponentEvent, usePageControlContext } from '../../data/provider';
import { modelChannels } from '../../data/model/binding';
import { usePageVisibility } from '../../controls/clock';
import { useComponentMethods } from '../../runtime/useMethods';
import { useRuntimeOutputs } from '../../runtime/useOutputs';
import { useRenderStatus } from '../../runtime/health';
import type { ScreenRendererProps } from '../../types';
import { SvgMapController, emptyMapState, fetchMapText, mapTooltipGap, type SvgMapPreviewCamera, type SvgMapState } from './Controller';
import { layerBinding, layerSourceMode, regionDatasetValues, svgConfig } from './model';
import { CachedModelLayerSource, ModelLayerSource, type ModelPreviewRequest } from './data/Source';
import { registerCanvasCapture } from '../../export/canvasCapture';
import { useScenePaused } from '../../w3d/scope';
import { MapRegionControls } from './RegionControls';
import './style.css';

function tooltipAxis(cursor: number, size: number, extent: number) {
    const after = cursor + mapTooltipGap;
    const position = after + size <= extent ? after : cursor - mapTooltipGap - size;
    return Math.max(0, Math.min(extent - size, position));
}

function MapTooltip({ controller }: { controller: SvgMapController }) {
    const tooltip = useSyncExternalStore(controller.subscribeTooltip, controller.getTooltip);
    const ref = useRef<HTMLDivElement>(null);
    useLayoutEffect(() => {
        const element = ref.current, map = element?.parentElement;
        if (!tooltip || !element || !map) return;
        const rect = map.getBoundingClientRect();
        if (!rect.width || !rect.height || !map.clientWidth || !map.clientHeight) return;
        const scaleX = rect.width / map.clientWidth, scaleY = rect.height / map.clientHeight;
        const x = tooltipAxis(tooltip.clientX - rect.left, element.offsetWidth * scaleX, rect.width) / scaleX;
        const y = tooltipAxis(tooltip.clientY - rect.top, element.offsetHeight * scaleY, rect.height) / scaleY;
        element.style.transform = `translate(${x}px, ${y}px)`;
    }, [tooltip]);
    if (!tooltip) return null;
    return <div ref={ref} role="tooltip" className="screen-svg3d-tooltip">
        <strong>{tooltip.data.name}</strong>{tooltip.data.value !== undefined && <span>{String(tooltip.data.value)}</span>}
    </div>;
}

export function SvgMap3DRenderer(props: ScreenRendererProps & { onController?: (controller: SvgMapController | null) => void; onMapState?: (state: SvgMapState) => void; onRegionPick?: (area: DataRecord) => void; previewCamera?: RefObject<SvgMapPreviewCamera | null>; previewInteractive?: boolean; previewRegionPicking?: boolean; datasetModelSource?: boolean; modelPreviewRequests?: Record<string, ModelPreviewRequest> }) {
    const { component, editing, interacting, previewing, previewInteractive, onController } = props;
    const previewCamera = previewing ? props.previewCamera : undefined;
    const events = useComponentEvent(component), context = usePageControlContext(), assetScope = usePageAssetScope(), visible = usePageVisibility();
    const scenePaused = useScenePaused(component.id);
    const interactive = previewing ? previewInteractive === true : (events.enabled || context?.savedDataMode === true) && (!editing || interacting === true);
    const datasetModelSource = props.datasetModelSource ?? (props.dataState?.remote !== false && Number(record(component.request).requestDataType) === 3);
    const bindings = record(component.request).dataModelConfig;
    const values = useMemo(() => regionDatasetValues(component.option.dataset, modelChannels(record(bindings)), datasetModelSource), [component.option.dataset, bindings, datasetModelSource]);
    const [revision, setRevision] = useState(0), retriedRequests = useRef(new Set<string>()), retryLayers = useRef(new Set<string>());
    const claimRetry = useCallback((layerId: string, key: string) => {
        if (!retryLayers.current.delete(layerId) || !key || retriedRequests.current.has(key)) return false;
        retriedRequests.current.add(key); return true;
    }, []);
    const mapOptions = component.option.svgMap3D;
    const rawConfig = useMemo(() => svgConfig({ svgMap3D: mapOptions }), [mapOptions]);
    const remoteSource = rawConfig.svgSource && !/^\s*(?:<|\{|\[)/u.test(rawConfig.svgSource) ? rawConfig.svgSource : '';
    const { sceneStyle, sideWall } = rawConfig;
    const blockTexture = sceneStyle.surfaceImagery === 'style' ? sceneStyle.blockTexture : '';
    const wallTexture = sideWall.mode === 'texture' ? sideWall.texture : '';
    const sources = [remoteSource, blockTexture, sceneStyle.outBorderTexture, wallTexture], resolved = useAssetUrls(sources, 'object', revision);
    const ready = sources.every((source, i) => !source || Boolean(resolved.urls[i])), urlKey = JSON.stringify(resolved.urls);
    const option = useMemo(() => ({
        ...component.option,
        svgMap3D: {
            ...rawConfig,
            ...(remoteSource ? { svgSource: resolved.urls[0] || remoteSource } : {}),
            sceneStyle: { ...sceneStyle, blockTexture: resolved.urls[1] || blockTexture, outBorderTexture: resolved.urls[2] || sceneStyle.outBorderTexture },
            sideWall: { ...sideWall, texture: resolved.urls[3] || sideWall.texture }
        }
    }), [component.option, rawConfig, urlKey]);
    const previewOwner = useId(), container = useRef<HTMLDivElement>(null), [controller, setController] = useState<SvgMapController | null>(null), [state, setState] = useState<SvgMapState>(emptyMapState), [layerErrors, setLayerErrors] = useState<Record<string, string>>({}), [layerLoading, setLayerLoading] = useState<Record<string, boolean>>({}), [configError, setConfigError] = useState('');
    const activeController = useRef<SvgMapController | null>(null), optionRef = useRef(option), eventRef = useRef(events), observerRef = useRef(onController), stateObserver = useRef(props.onMapState), pickObserver = useRef(props.onRegionPick);
    optionRef.current = option; eventRef.current = events; observerRef.current = onController; stateObserver.current = props.onMapState; pickObserver.current = props.onRegionPick;
    const output = useRuntimeOutputs(component.id, { currentRegion: state.selected ? state.regions.find(region => region.id === state.selected) : null, drillPath: state.path.map(item => ({ name: item.name, adcode: item.adcode, level: item.level })) }, !previewing);
    const writeRef = useRef(output); writeRef.current = output;
    useEffect(() => {
        const element = container.current; if (!element || !ready || resolved.error) return;
        let runtime: SvgMapController | null = null, active = true;
        const setup = () => {
            if (!active || !element.clientWidth || !element.clientHeight) return;
            if (runtime) { runtime.resize(); return; }
            try {
                runtime = new SvgMapController(element, optionRef.current, next => { if (active) { setState(next); stateObserver.current?.(next); } }, (name, data) => {
                    if (name === 'onMouseDown') pickObserver.current?.(data);
                    if (previewing || !eventRef.current.enabled) return;
                    if (['onSelected', 'onMouseDown', 'onCarousel'].includes(name)) writeRef.current({ currentRegion: data });
                    if (name === 'dataLoaded' || name === 'onDrillDown' || name === 'onDrillBack') writeRef.current({ currentRegion: null, drillPath: (Array.isArray(data.path) ? data.path : []).map(item => ({ name: record(item).name, adcode: record(item).adcode, level: record(item).level })) });
                    void eventRef.current.emit(name, data);
                }, previewCamera?.current, async (url, signal) => {
                    if (!assetScope?.resolver.isManaged(url)) return fetchMapText(url, signal);
                    const child = assetScope.resolver.fork();
                    const cancel = () => child.dispose();
                    signal.addEventListener('abort', cancel, { once: true });
                    try { return await fetchMapText(await child.objectUrl(url), signal); }
                    finally { signal.removeEventListener('abort', cancel); child.dispose(); }
                });
                activeController.current = runtime; setController(runtime); observerRef.current?.(runtime);
            } catch (reason) { if (active) setState({ ...emptyMapState(), loading: false, error: reason instanceof Error ? reason.message : '三维地图初始化失败' }); }
        };
        const observer = new ResizeObserver(setup); observer.observe(element); setup();
        return () => {
            active = false;
            observer.disconnect();
            if (runtime && previewCamera) previewCamera.current = runtime.previewCamera();
            if (activeController.current === runtime) activeController.current = null;
            runtime?.dispose();
            observerRef.current?.(null);
            setController(current => current === runtime ? null : current);
        };
    }, [component.id, assetScope, context?.scope, revision, ready, resolved.error, previewing, previewCamera]);
    useLayoutEffect(() => {
        if (controller && activeController.current === controller) controller.setCovered(!previewing && scenePaused);
    }, [controller, previewing, scenePaused]);
    useEffect(() => { if (controller && activeController.current === controller) { try { controller.update(option, interactive, visible, props.previewRegionPicking, datasetModelSource, values); setConfigError(''); } catch (reason) { setConfigError(reason instanceof Error ? reason.message : '地图配置无效'); } } }, [controller, option, interactive, visible, props.previewRegionPicking, datasetModelSource, values]);
    useEffect(() => controller && activeController.current === controller ? registerCanvasCapture(controller.canvas, () => controller.captureImage()) : undefined, [controller]);
    const methods = useMemo(() => controller?.methods() || null, [controller]); useComponentMethods(component.id, methods, !previewing && events.enabled);
    const report = useCallback((id: string, error: string, loading = false) => { setLayerErrors(before => before[id] === error ? before : { ...before, [id]: error }); setLayerLoading(before => before[id] === loading ? before : { ...before, [id]: loading }); }, []);
    const modelLayers = rawConfig.layers.filter(layer => layerSourceMode(layer.dataBinding) === 'model' && layer.dataBinding?.modelId)
        .map(layer => ({ ...layer, dataBinding: layerBinding(layer, rawConfig.drillDown, state.path) }));
    const visibleLayers = modelLayers.filter(layer => {
        const configured = layer.visible !== false, current = state.layerVisibility?.[layer.id];
        return current?.configured === configured ? current.visible : configured || current?.visible === true;
    });
    const modelLoading = visibleLayers.some(layer => layerLoading[layer.id]);
    const layerFailures = visibleLayers.map(layer => layerErrors[layer.id]), errors = [resolved.error, configError, state.error, props.dataState?.error, ...layerFailures].filter(Boolean), error = errors.join('；');
    const canReload = Boolean(resolved.error || configError || state.error || layerFailures.some(Boolean) || props.dataState?.error && props.dataState.refresh);
    useRenderStatus(error, !ready || state.loading || state.navigating || modelLoading || props.dataState?.loading === true);
    const tags = rawConfig.tags, labelReference = tags.fontSizeReference;
    const labelStyle = {
        '--svg-map-font-pixels': (tags.fontSize || 1.35) * 10,
        '--svg-map-design-width': labelReference?.width ?? component.attr.w,
        '--svg-map-design-height': labelReference?.height ?? component.attr.h
    } as CSSProperties;
    const pathStyle = { left: rawConfig.drillDown.backPath.x, top: rawConfig.drillDown.backPath.y, fontSize: rawConfig.drillDown.backPath.fontSize, color: rawConfig.drillDown.backPath.fontColor };
    return <div className="screen-svg3d" data-runtime-control={interactive || undefined} data-map-layer-revision={state.layerVisibilityRevision ?? 0} data-map-ready={Boolean(controller) && ready && !state.loading && !state.navigating && !error && !modelLoading && !props.dataState?.loading || undefined}>
        <div className="screen-svg3d-surface" data-map-background={sceneStyle.showBackground || undefined} data-font-size-mode={tags.fontSizeMode}
            data-map-base={sceneStyle.showBase || undefined} style={{ ...labelStyle, background: sceneStyle.showBackground ? sceneStyle.backgroundColor : undefined }} ref={container} />
        {controller && modelLayers.map(layer => {
            const request = props.modelPreviewRequests?.[layer.id], explicit = previewing && request?.binding === JSON.stringify(layer.dataBinding);
            return previewing && !explicit ? <CachedModelLayerSource key={layer.id} component={component} layer={layer} controller={controller} /> : <ModelLayerSource key={layer.id + (explicit ? ':' + request.revision : '')} owner={explicit ? previewOwner + ':' + request.revision : undefined} component={component} layer={layer} controller={controller} report={report} retryRevision={revision} claimRetry={claimRetry} />;
        })}
        {state.mapVisible && rawConfig.drillDown.backPath.show && state.path.length > 0 && <nav className="screen-svg3d-path" style={pathStyle} aria-label="地图下钻路径">{state.path.map((item, index) => <Button key={item.adcode} size="sm" disabled={!interactive || state.loading || index === state.path.length - 1} onClick={() => { void controller?.back(index).catch(reason => setState(before => ({ ...before, error: reason instanceof Error ? reason.message : '地图返回失败' }))); }}>{item.name}</Button>)}</nav>}
        {controller && <MapTooltip controller={controller} />}
        {interactive && rawConfig.regionControls.show && state.mapVisible && state.regions.length > 0 &&
            <MapRegionControls style={rawConfig.regionControls.style} regions={state.regions} selected={state.selected}
                disabled={state.loading || state.navigating || Boolean(configError)} onSelect={id => controller?.select(id)}
                onDrill={rawConfig.drillDown.type === '0' ? undefined : () => {
                    if (state.selected) void controller?.drillRegion(state.selected).catch(reason => setConfigError(reason instanceof Error ? reason.message : '下钻失败'));
                }} />}
        {modelLoading && ready && !state.loading && <p className="screen-svg3d-status" role="status">正在读取图层模型…</p>}
        {(!ready || state.loading) && <p className="screen-svg3d-status" role="status">正在加载三维地图…</p>}
        {state.navigating && <p className="screen-svg3d-status" role="status">正在切换地图…</p>}
        {(state.notice || state.layerNotice) && !error && <p className="screen-svg3d-status" role="status">{[state.notice, state.layerNotice].filter(Boolean).join('；')}</p>}
        {error && <div className="screen-svg3d-error" role="alert"><span>{error}</span>{canReload && <Button size="sm" onClick={() => { retriedRequests.current.clear(); retryLayers.current = new Set(visibleLayers.filter(layer => layerErrors[layer.id]).map(layer => layer.id)); if (props.dataState?.error && props.dataState.refresh) { if (props.dataState.requestIdentity) retriedRequests.current.add(props.dataState.requestIdentity); props.dataState.refresh(); } setState(emptyMapState()); setRevision(value => value + 1); }}>重新加载</Button>}</div>}
    </div>;
}
