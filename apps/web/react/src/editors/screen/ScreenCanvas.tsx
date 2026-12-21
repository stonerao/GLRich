import { memo, Suspense, use, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ComponentType, type CSSProperties, type PointerEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { containerBorderWidth, containerChildInsets, containerChildRects, containerSingleLayerExtent, containerGridExtent, containerInsets, containerOverflow, containsPoint, isAutoLayoutChild, isInActiveContainerTab, isLocked, locateComponents, record, resizeRect, selectionBounds, snapMove, transformSelection,
    childLayout, definiteLayoutHeight, effectivePosition, hasIntrinsicHeight, initializeFlowSize, insertComponent, itemSize, placeLayoutItems, resizeComponent,
    type ChildLayout, type ComponentLocation, type ContainerViewport, type LayoutPlacement, type Rect, type ResizeHandle, type ScreenComponent, type ScreenDocument, type ScreenSession, type SnapGuide } from '@w3d/screen-core';
import { createRegisteredComponent, screenRenderer, type RegisteredScreenKey } from './registry';
import { createCustomInstance, parseCustomDrag } from './custom/library';
import { isCustomComponent } from './custom/identity';
import { recordLibraryUse } from './library/preferences';
import { COMBINATION_DRAG_TYPE, createCombinationGroup, insertCombination, parseCombinationDrag } from '../../features/component-combinations/insertion';
import { PageAssetProvider, useAssetUrl } from '../../api/assets/provider';
import type { AssetIdentity } from '../../api/assets/access';
import { PageInsightProvider } from './charts/analysis/scope';
import { componentAnalysisKind } from './charts/analysis/kinds';
import { depthCanvasKeys } from './charts/depth/canvas/keys';
import { Button } from '@w3d/ui';
import { PageDataProvider, useComponentData, useRuntimeCanvas, useRuntimeDocument, useComponentEvent, useComponentRuntime, usePageControlContext } from './data/provider';
import { ComponentLifecycle } from './runtime/scripts/lifecycle';
import { sameRuntime } from './runtime/scripts/clone';
import { ChartOverlayContext, ChartEmptyOverlay } from './runtime/ChartEmptyOverlay';
import { ChartInteractionScope } from './runtime/echarts/interaction-context';
import { sourceMode } from './data/request';
import './data/styles.css';
import { CanvasRenderHealth, ComponentRenderBoundary, RenderLoading, useRenderStatus, type CanvasRenderStatus } from './runtime/health';
import { EmbeddedSceneScope, useEmbeddedScenes } from './w3d/scope';
import { shouldShowForDisplayLayer } from './w3d/layer-visibility';
import { textClickPayload } from './basics/text/data';
import type { ScreenRendererProps } from './types';
import type { ScreenComponentLoader } from './load-component';
import { projectNavigationContainer, projectNavigationDocument } from '@w3d/screen-core';
import { SHARED_COMPONENT_DRAG_TYPE } from './shared-components/Panel';
import { previewDocument, previewFilter, previewMode, previewProfile, previewViewport } from './preview/layout';
import { componentAnimation, componentAppearance } from './appearance/style';
import { monitorModelConsumers } from './monitor/model-fields';
import { CanvasRulers } from './canvas/Rulers';
import { containsContainerDropPoint } from './canvas/dropRegion';
import { createMovePreview } from './canvas/move-preview';
import { editorLayoutViewports } from './canvas/layoutVisibility';
import { commitInspectorInput, inspectorInputError } from './inspector-inputs';
import { sceneSubroutePageUids, subrouteViewportKey } from './subroutes/model';
import { useSubroutes } from './subroutes/Context';
import { canvasComponent, createFlowInsertionProbe, elementRect, flowInsertion, flowItemStyle, LayoutSelectionGeometry, localDropRect, MeasuredItem, nativeChildStyle, parentLayoutBox } from './layout/native';
import 'animate.css';
import './appearance/style.css';

interface TransformGesture {
    mode: 'move' | 'resize'; pointerId: number; clientX: number; clientY: number;
    document: ScreenDocument; locations: ComponentLocation[]; box: Rect; handle?: ResizeHandle;
    rects: Record<string, Rect>; bounds: Rect; guides: SnapGuide[]; parentId?: string | null; placement?: LayoutPlacement;
}
interface MarqueeGesture { mode: 'marquee'; pointerId: number; x: number; y: number; box: Rect; selected: readonly string[]; ids: string[]; candidates?: ComponentLocation[] }
interface PanGesture { mode: 'pan'; pointerId: number; x: number; y: number; offset: { x: number; y: number } }
interface LayoutGesture {
    mode: 'layout'; pointerId: number; document: ScreenDocument; id: string; box: Rect;
    clientX: number; clientY: number; handle?: ResizeHandle; surface?: HTMLElement | null; origin: DOMRect;
}
type Gesture = TransformGesture | MarqueeGesture | PanGesture | LayoutGesture;
export type CanvasContextTarget = { x: number; y: number } & (
    { componentId?: string; candidates?: never } | { candidates: { id: string; title: string }[]; componentId?: never }
);
const handles: ResizeHandle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
const centeredCanvas = { x: 0, y: 0 };
const handleLabels: Record<ResizeHandle, string> = { nw: '左上', n: '上', ne: '右上', e: '右', se: '右下', s: '下', sw: '左下', w: '左' };
function paintBackground(paint: unknown, image: string, size: string) {
    const base = typeof paint === 'string' ? paint : 'transparent';
    return image ? 'url(' + JSON.stringify(image) + ') center / ' + size + ' no-repeat' + (base ? ', ' + base : '') : base;
}

type ComponentBodyProps = ScreenRendererProps & { canvas: ScreenDocument['editCanvasConfig']; editing: boolean; selected: boolean; interacting: boolean; delegateEvents?: boolean };

function ComponentContent({ component, canvas, editing, selected, interacting, renderChildren, delegateEvents, Renderer, naturalHeight }: ComponentBodyProps & { Renderer?: ComponentType<ScreenRendererProps>; naturalHeight?: boolean }) {
    const stableComponent = useRef(component);
    if (!sameRuntime(stableComponent.current, component)) stableComponent.current = component;
    const data = useComponentData(stableComponent.current), events = useComponentEvent(component), owner = useComponentRuntime()?.scope;
    useRenderStatus(data.error || events.error || (!Renderer && !component.groupList && !component.childrenList ? '组件暂不可用：' + (component.chartConfig?.title || component.key) : ''), data.loading);
    const key = component.key || component.chartConfig?.key || '';
    const response = key === 'DataSourceNew' || key === 'ScreenMetricValue' || monitorModelConsumers.has(key) ? data.response : undefined;
    const refresh = data.canRefresh ? data.refresh : undefined;
    const overlay = useMemo(() => ({ editing, loading: data.loading }), [editing, data.loading]);
    // 数据上下文覆盖整页，移动单个对象时，未改变输入的图表仍可沿用原来的渲染结果。
    const renderer = useMemo(() => Renderer && <ComponentRenderBoundary identity={data.component}>
        <Renderer component={data.component} canvas={canvas} editing={editing} selected={selected} interacting={interacting} renderChildren={renderChildren}
            dataState={{ remote: data.remote, loading: data.loading, error: data.error, requestIdentity: data.requestIdentity, updatedAt: data.updatedAt, response, refresh }} />
    </ComponentRenderBoundary>, [Renderer, data.component, canvas, editing, selected, interacting, renderChildren,
        data.remote, data.loading, data.error, data.requestIdentity, data.updatedAt, response, refresh]);
    if (component.groupList && !component.childrenList || component.childrenList && !Renderer) return null;
    const textKind = ['TextCommon', 'TextParagraph', 'TextGradient', 'TextBarrage'].includes(key), mediaKind = ['Image', 'ImageCarousel', 'Iframe', 'Video', 'FlvPlayer'].includes(key),
        analysis = Boolean(componentAnalysisKind(key, component.option)) || (['LineCommon', 'IndicatorCard'].includes(key) && component.option.comparisonMode === 'period') || (key === 'TablesBasic' && ['records', 'detail'].includes(String(component.option.analysisMode))),
        tableOwnsStatus = ['TableList', 'TableScrollBoard', 'TableScrollBoardPro', 'DataCardList'].includes(key) || key === 'TablesBasic' && !['records', 'detail', 'quality'].includes(String(component.option.analysisMode)),
        ownsStatus = tableOwnsStatus || key === 'SvgMap3D',
        keepRuntime = textKind || mediaKind || analysis || ownsStatus || isCustomComponent(key) || ['ThreeEarth01', 'DataSourceNew', 'CountDown', 'InputsTimeline', 'EntityTree', 'StatusMatrix', 'EventFeed', 'StatusIndicator', 'ScreenMetricValue'].includes(key);
    const missingModel = sourceMode(data.component.request) === 3 && !record(record(data.component.request).dataModelConfig).modelId;
    const content = Renderer && data.remote ? <div className="screen-data-content" aria-busy={data.loading}>
        {depthCanvasKeys.has(key) ? <div className="screen-data-preserved" hidden={Boolean(data.error)}>{renderer}</div> : keepRuntime || !data.error ? renderer : null}
        {!keepRuntime && data.error && <ChartEmptyOverlay state={{ status: missingModel ? 'missingModelId' : 'error', message: missingModel ? undefined : data.error }} action={data.canRefresh && <Button size="sm" variant="secondary" data-runtime-control onClick={data.refresh}>重试</Button>} />}
        {keepRuntime && data.error && data.canRefresh && (!ownsStatus || tableOwnsStatus && editing && !interacting) && <Button size="sm" variant="secondary" data-runtime-control onClick={data.refresh}>重试</Button>}
        {data.loading && !tableOwnsStatus && <span className="screen-data-loading" role="status">正在加载数据</span>}
    </div> : Renderer ? renderer :
        <div className="screen-component-error">组件暂不可用：{component.chartConfig?.title || component.key}</div>;
    const ownsTarget = (target: EventTarget) => target instanceof Element && target.closest('.screen-component')?.getAttribute('data-id') === component.id;
    const handleEvents = !delegateEvents && !editing;
    return <ChartInteractionScope owner={owner}><ChartOverlayContext value={overlay}><div style={{ width: '100%', height: naturalHeight ? 'auto' : '100%' }}
        onClick={handleEvents ? event => { if (ownsTarget(event.target) && (!(textKind || mediaKind) || !data.remote || !data.loading && !data.error)) void events.emit('click', { clientX: event.clientX, clientY: event.clientY, timeStamp: event.timeStamp, ...textClickPayload(data.component) }); } : undefined}
        onDoubleClick={handleEvents ? event => { if (ownsTarget(event.target)) void events.emit('dblclick', { clientX: event.clientX, clientY: event.clientY, timeStamp: event.timeStamp }); } : undefined}
        onMouseEnter={handleEvents ? event => { if (ownsTarget(event.target)) void events.emit('mouseenter', {}); } : undefined}
        onMouseLeave={handleEvents ? event => { if (ownsTarget(event.target)) void events.emit('mouseleave', {}); } : undefined}>{content}</div></ChartOverlayContext></ChartInteractionScope>;
}
function ResolvedComponentBody({ original, renderer, ...props }: ComponentBodyProps & {
    original: ScreenComponent; renderer?: ReturnType<ScreenComponentLoader<ScreenRendererProps>>;
    naturalHeight?: boolean;
}) {
    // 载入渲染器后再启动组件生命周期，确保 mounted 脚本能访问已挂载的组件。
    const Renderer = !renderer || typeof renderer === 'function' ? renderer : use(renderer);
    return <ComponentLifecycle component={original}><ComponentContent {...props} Renderer={Renderer} /></ComponentLifecycle>;
}

type SizedComponentProps = ComponentBodyProps & { width: number; height: number; naturalHeight?: boolean };
const ComponentBody = memo(function ComponentBody({ component, width, height, ...props }: SizedComponentProps) {
    const content = useMemo(() => component.attr.w === width && component.attr.h === height ? component :
        { ...component, attr: { ...component.attr, w: width, h: height } }, [component, width, height]);
    if ((component.key || component.chartConfig?.key) === 'MapGIS2D') {
        return <div className="screen-component-error">二维 GIS 组件已下线：{component.chartConfig?.title || component.key}</div>;
    }
    const renderer = screenRenderer(component.key || component.chartConfig?.key)?.Renderer();
    return <ComponentRenderBoundary identity={component}><Suspense fallback={<RenderLoading label="正在加载组件" />}>
        <ResolvedComponentBody original={component} component={content} renderer={renderer} {...props} />
    </Suspense></ComponentRenderBoundary>;
});

const ComponentMotion = memo(function ComponentMotion({ animation, group, children, ...body }: SizedComponentProps & {
    animation: string; group?: ReactNode; children?: ReactNode;
}) {
    const { component, editing, delegateEvents } = body;
    const events = useComponentEvent(component), handleEvents = delegateEvents && !editing, ownsTarget = (target: EventTarget) => target instanceof Element && target.closest('.screen-component')?.getAttribute('data-id') === component.id;
    return <div className={'screen-component-motion' + (animation ? ' animate__animated animate__' + animation : '')}
        onClick={handleEvents ? event => { if (ownsTarget(event.target)) void events.emit('click', { clientX: event.clientX, clientY: event.clientY, timeStamp: event.timeStamp, ...textClickPayload(component) }); } : undefined}
        onDoubleClick={handleEvents ? event => { if (ownsTarget(event.target)) void events.emit('dblclick', { clientX: event.clientX, clientY: event.clientY, timeStamp: event.timeStamp }); } : undefined}
        onMouseEnter={handleEvents ? event => { if (event.currentTarget.contains(event.target as Node)) void events.emit('mouseenter', {}); } : undefined}
        onMouseLeave={handleEvents ? event => { if (event.currentTarget.contains(event.target as Node)) void events.emit('mouseleave', {}); } : undefined}>
        <div className="screen-component-content" data-runtime-control={body.interacting || undefined}>
            <ComponentBody {...body} />
        </div>
        {group}
        {children}
    </div>;
});
function ContainerSurface({ component, showEmpty = true }: { component: ScreenComponent; showEmpty?: boolean }) {
    const config = record(component.containerConfig), border = record(config.border), background = useAssetUrl(typeof config.backgroundImage === 'string' ? config.backgroundImage : '');
    const key = component.key || component.chartConfig?.key;
    const empty = showEmpty && ['Container', 'FlexContainer', 'GridContainer'].includes(String(key)) && !component.childrenList?.length;
    useRenderStatus(background.error);
    return <div className="screen-container-surface" style={{ background: String(config.background || 'transparent'), backgroundImage: background.url ? 'url(' + JSON.stringify(background.url) + ')' : undefined,
        backgroundSize: 'cover', backgroundPosition: 'center', backgroundRepeat: 'no-repeat', border: `${Number(border.width) || 0}px ${border.style || 'solid'} ${border.color || 'transparent'}`, borderRadius: Number(border.radius) || 0,
        overflow: empty && containerOverflow(config.overflow) !== 'visible' ? 'hidden' : undefined }}>
        {empty && <span className="screen-container-empty">拖拽组件到此容器</span>}
    </div>;
}
function ContainerScrollViewport({ id, border, radius, overflow, onViewportChange, children }: {
    id: string; border: number; radius: number; overflow: 'hidden' | 'auto' | 'scroll';
    onViewportChange: (id: string, viewport: ContainerViewport | null) => void; children: ReactNode;
}) {
    const element = useRef<HTMLDivElement>(null);
    const measure = useCallback(() => {
        const target = element.current;
        if (target) onViewportChange(id, { w: target.clientWidth + border * 2, h: target.clientHeight + border * 2, scrollLeft: target.scrollLeft, scrollTop: target.scrollTop });
    }, [id, border, onViewportChange]);
    useLayoutEffect(() => {
        const target = element.current;
        if (!target) return;
        const observer = new ResizeObserver(measure); observer.observe(target); measure();
        return () => { observer.disconnect(); onViewportChange(id, null); };
    }, [id, measure, onViewportChange]);
    return <div ref={element} className="screen-container-scroll" style={{ position: 'absolute', inset: 0, overflow, boxSizing: 'border-box', border: `${border}px solid transparent`, borderRadius: radius }}
        onScroll={measure} onPointerDown={event => {
            const target = event.currentTarget;
            if (event.target !== target) return;
            const bounds = target.getBoundingClientRect(), x = (event.clientX - bounds.left) * target.offsetWidth / bounds.width, y = (event.clientY - bounds.top) * target.offsetHeight / bounds.height;
            if (x >= target.clientLeft + target.clientWidth || y >= target.clientTop + target.clientHeight) event.stopPropagation();
        }}>{children}</div>;
}
function visible(location: ComponentLocation, editing: boolean, displayLayer?: unknown) {
    return shouldShowForDisplayLayer((location.ancestors[0] || location.component).layer, displayLayer) && isInActiveContainerTab(location) && ![location.component, ...location.ancestors].some(component => record(component.status).hide || (editing && record(component.status).editorHide));
}
function selectionGroup(ancestors: ScreenComponent[], component: ScreenComponent, entered: string | null) {
    const start = ancestors.findIndex(parent => parent.id === entered) + 1;
    return ancestors.find((parent, index) => index >= start && parent.groupList?.some(child => child.id === (ancestors[index + 1] || component).id));
}

const noActiveBranches = new Set<string>();
const CanvasBranch = memo(function CanvasBranch({ component, index, render }: {
    component: ScreenComponent; index: number; render: (component: ScreenComponent, index: number) => ReactNode;
}) {
    return render(component, index);
});

function CanvasContent({ document: screen, session, selection = [], zoom, zoomLocked = false, onZoomChange, onScaleChange, onError, onContainerViewportsChange, snap = true, grid = false, alignRange, fitPadding = 64, onContextMenu, presentation = false, disabled = false, hintContainer, onDropSharedComponent }: {
    document: ScreenDocument; session?: ScreenSession; selection?: readonly string[]; zoom?: number;
    onZoomChange?: (zoom: number) => void; onScaleChange?: (scale: number) => void; zoomLocked?: boolean; onError?: (message: string) => void; snap?: boolean; grid?: boolean; onContextMenu?: (target: CanvasContextTarget) => void;
    assetIdentity?: AssetIdentity; fitPadding?: number; alignRange?: number; presentation?: boolean; disabled?: boolean;
    hintContainer?: HTMLElement | null;
    onContainerViewportsChange?: (viewports: ReadonlyMap<string, ContainerViewport>) => void;
    onDropSharedComponent?: (id: string, location: { x: number; y: number }) => void;
}) {
    const sourceDocument = useRuntimeDocument(screen);
    const canvasConfig = useRuntimeCanvas(sourceDocument.editCanvasConfig);
    const [hostSize, setHostSize] = useState({ width: 0, height: 0 });
    const profile = useMemo(() => presentation ? previewProfile(canvasConfig, hostSize) : null, [presentation, canvasConfig, hostSize]);
    const runtimeDocument = useMemo(() => presentation ? previewDocument(sourceDocument, profile) : sourceDocument, [presentation, sourceDocument, profile]);
    const page = usePageControlContext()!;
    const subroutes = useSubroutes();
    const nativeSnapshot = useSyncExternalStore(page.scope.nativeWorkspace.subscribe, page.scope.nativeWorkspace.getSnapshot);
    const host = useRef<HTMLDivElement>(null), canvas = useRef<HTMLDivElement>(null), inputBlocked = useRef(false);
    const [fixedLayer, setFixedLayer] = useState<HTMLDivElement | null>(null);
    const [contentHeight, setContentHeight] = useState(0);
    const [insertionProbe] = useState(createFlowInsertionProbe);
    const layoutGuide = useRef<HTMLDivElement>(null);
    const gestureFrame = useRef(0);
    const movePreview = useRef<ReturnType<typeof createMovePreview> | null>(null);
    const dragTargets = useRef<{ locations: ComponentLocation[]; layer: unknown; selected: ComponentLocation[]; rects: Rect[]; containers: ComponentLocation[] } | null>(null);
    const gesture = useRef<Gesture | null>(null);
    const [preview, setPreview] = useState<Gesture | null>(null);
    const [spaceDown, setSpaceDown] = useState(false);
    const [panOffset, setPanOffset] = useState(centeredCanvas);
    const [entered, setEntered] = useState<string | null>(null);
    const [nativeId, setNativeId] = useState<string | null>(null);
    const [rulerGuides, setRulerGuides] = useState<readonly SnapGuide[]>([]);
    const [measuredViewports, setMeasuredViewports] = useState<ReadonlyMap<string, ContainerViewport>>(() => new Map());
    const updateContainerViewport = useCallback((id: string, viewport: ContainerViewport | null) => setMeasuredViewports(previous => {
        const current = previous.get(id);
        if ((!viewport && !current) || (viewport && current && viewport.w === current.w && viewport.h === current.h && viewport.scrollLeft === current.scrollLeft && viewport.scrollTop === current.scrollTop)) return previous;
        const next = new Map(previous);
        if (viewport) next.set(id, viewport); else next.delete(id);
        return next;
    }), []);
    const containerViewports = useMemo(() => session ? editorLayoutViewports(runtimeDocument, measuredViewports, page.eventsEnabled,
        component => page.scope.nativeWorkspace.requested(component.id, String(component.option.sceneRef || ''))) : measuredViewports,
    [session, runtimeDocument, measuredViewports, page.eventsEnabled, page.scope.nativeWorkspace, nativeSnapshot]);
    const layoutDocument = useMemo(() => projectNavigationDocument(presentation ? runtimeDocument : screen, containerViewports), [presentation, runtimeDocument, screen, containerViewports]);
    useLayoutEffect(() => { onContainerViewportsChange?.(containerViewports); }, [containerViewports, onContainerViewportsChange]);
    const [fit, setFit] = useState(1);
    const rootLayout = childLayout(canvasConfig);
    const flowPage = rootLayout === 'flow';
    const design = presentation ? runtimeDocument.editCanvasConfig : screen.editCanvasConfig;
    const width = presentation && flowPage ? hostSize.width || design.width : design.width;
    const height = presentation && flowPage ? hostSize.height || design.height : design.height;
    const renderCanvasConfig = useMemo(() => presentation ? { ...canvasConfig, width, height } : canvasConfig, [presentation, canvasConfig, width, height]);
    const mode = previewMode(runtimeDocument.editCanvasConfig.previewScaleType);
    const viewport = presentation && !flowPage ? previewViewport({ width, height }, { width: hostSize.width || width, height: hostSize.height || height }, mode) : null;
    const scale = presentation && flowPage ? 1 : viewport?.scaleX ?? zoom ?? fit, scaleY = viewport?.scaleY ?? scale;
    const background = useAssetUrl(canvasConfig.selectColor ? '' : String(canvasConfig.backgroundImage || ''));
    useRenderStatus(background.error);
    const scaleRef = useRef(scale); scaleRef.current = scale;
    const zoomLockedRef = useRef(zoomLocked); zoomLockedRef.current = zoomLocked;
    const zoomCallback = useRef(onZoomChange); zoomCallback.current = onZoomChange;
    useLayoutEffect(() => { onScaleChange?.(scale); }, [scale, onScaleChange]);
    const locations = useMemo(() => locateComponents(layoutDocument, containerViewports), [layoutDocument, containerViewports]);
    const byId = useMemo(() => new Map(locations.map(item => [item.component.id, item])), [locations]);
    const nativeLayoutPresent = useMemo(() => flowPage || locations.some(({ component, runtimeBounds }) =>
        runtimeBounds || record(component.containerConfig).layoutEngine === 'css'), [flowPage, locations]);
    const runtimeSelection = useMemo(() => session ? selection.filter(id => byId.get(id)?.runtimeBounds) : [], [session, selection, byId]);
    const selectionLocations = (ids: readonly string[]) => {
        const selected = new Set(ids);
        return ids.flatMap(id => {
            const item = byId.get(id);
            if (!item || item.ancestors.some(parent => selected.has(parent.id))) return [];
            return [item];
        });
    };
    const selectedLocations = selectionLocations(selection).filter(item => visible(item, Boolean(session), canvasConfig.displayLayer));
    const selectedBounds = selectionBounds(selectedLocations);
    const interactionTarget = selectedLocations.length === 1 && screenRenderer(selectedLocations[0].component.key || selectedLocations[0].component.chartConfig?.key)?.hasNativeInteraction ? selectedLocations[0] : null;
    const interacting = nativeId && interactionTarget?.component.id === nativeId ? nativeId : null;
    const transformPreview = preview?.mode === 'move' || preview?.mode === 'resize' ? preview : null;
    const previousSelection = useRef(selection);
    const stableSelection = sameRuntime(previousSelection.current, selection) ? previousSelection.current : selection;
    const displayedSelection = preview?.mode === 'marquee' ? preview.ids : stableSelection;
    const cancel = () => {
        gesture.current = null;
        cancelAnimationFrame(gestureFrame.current);
        gestureFrame.current = 0;
        movePreview.current?.reset();
        movePreview.current = null;
        dragTargets.current = null;
        insertionProbe.reset();
        if (layoutGuide.current) layoutGuide.current.hidden = true;
        setPreview(null);
    };
    const enterInteraction = () => { if (interactionTarget) { cancel(); setNativeId(interactionTarget.component.id); host.current?.focus({ preventScroll: true }); } };
    const prepareInspectorInput = (element: HTMLElement) => {
        if (!commitInspectorInput(element.closest<HTMLElement>('.screen-workspace'))) { inputBlocked.current = true; onError?.(inspectorInputError); return false; }
        if (inputBlocked.current) { inputBlocked.current = false; onError?.(''); }
        return true;
    };

    useEffect(() => { if (nativeId && nativeId !== interactionTarget?.component.id) setNativeId(null); }, [nativeId, interactionTarget?.component.id]);
    useEffect(() => { setNativeId(null); }, [session]);
    useLayoutEffect(() => { setPanOffset(centeredCanvas); }, [session]);
    useLayoutEffect(() => {
        if (!disabled) return;
        setSpaceDown(false);
        if (!gesture.current) return;
        const pointerId = gesture.current.pointerId;
        cancel();
        if (host.current?.hasPointerCapture(pointerId)) host.current.releasePointerCapture(pointerId);
    }, [disabled]);
    useEffect(() => {
        const element = host.current;
        if (!element || !session || presentation || disabled || interacting) return;
        const owner = element.ownerDocument;
        const releaseSpace = () => setSpaceDown(false);
        const keyDown = (event: KeyboardEvent) => {
            if (event.code !== 'Space' || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
            const target = event.target;
            if (target instanceof Element && target.closest('input,textarea,select,[contenteditable],[role="combobox"],[role="menu"],[role="dialog"],[data-runtime-control]')) return;
            if (!element.contains(target as Node | null) && !element.matches(':hover')) return;
            event.preventDefault();
            setSpaceDown(true);
        };
        const keyUp = (event: KeyboardEvent) => { if (event.code === 'Space') releaseSpace(); };
        owner.addEventListener('keydown', keyDown);
        owner.addEventListener('keyup', keyUp);
        owner.defaultView?.addEventListener('blur', releaseSpace);
        return () => {
            owner.removeEventListener('keydown', keyDown);
            owner.removeEventListener('keyup', keyUp);
            owner.defaultView?.removeEventListener('blur', releaseSpace);
            releaseSpace();
        };
    }, [session, presentation, disabled, interacting]);

    useLayoutEffect(() => {
        const target = host.current;
        if (!target) return;
        const measure = () => {
            const { clientWidth, clientHeight } = target;
            setFit(Math.max(.05, Math.min((clientWidth - fitPadding) / design.width, (clientHeight - fitPadding) / design.height, 1)));
            setHostSize(previous => previous.width === clientWidth && previous.height === clientHeight ? previous : { width: clientWidth, height: clientHeight });
        };
        const observer = new ResizeObserver(measure); observer.observe(target); measure();
        return () => observer.disconnect();
    }, [design.width, design.height, fitPadding]);
    useLayoutEffect(() => {
        const element = canvas.current;
        if (!element || !flowPage || presentation || scaleY === 1) return;
        const observer = new ResizeObserver(([entry]) => setContentHeight(entry.contentRect.height));
        observer.observe(element);
        return () => observer.disconnect();
    }, [flowPage, presentation, scaleY]);
    useEffect(() => () => { cancelAnimationFrame(gestureFrame.current); insertionProbe.reset(); }, [insertionProbe]);
    useEffect(() => { if (presentation && host.current) { host.current.scrollLeft = 0; host.current.scrollTop = 0; } }, [presentation, mode]);
    useEffect(() => {
        const current = gesture.current;
        if ((current?.mode === 'move' || current?.mode === 'resize' || current?.mode === 'layout') && current.document !== screen) cancel();
    }, [screen]);
    useEffect(() => {
        const element = host.current;
        if (!element) return;
        const wheel = (event: WheelEvent) => {
            if (event.target instanceof Element && event.target.closest('[data-runtime-control]')) return;
            if (!(event.ctrlKey || event.metaKey) || !zoomCallback.current) return;
            event.preventDefault();
            if (zoomLockedRef.current) return;
            const next = Math.max(.05, Math.min(4, scaleRef.current * Math.exp(-event.deltaY * .002)));
            zoomCallback.current(next);
        };
        element.addEventListener('wheel', wheel, { passive: false });
        return () => element.removeEventListener('wheel', wheel);
    }, []);

    const point = (event: { clientX: number; clientY: number }) => {
        const rect = canvas.current!.getBoundingClientRect();
        return { x: (event.clientX - rect.left) / scale, y: (event.clientY - rect.top) / scaleY };
    };
    function showLayoutGuide(rect: Rect, insert = false) {
        const guide = layoutGuide.current;
        if (!guide) return;
        guide.hidden = false;
        guide.toggleAttribute('data-insert', insert);
        guide.style.left = rect.x + 'px';
        guide.style.top = rect.y + 'px';
        guide.style.width = rect.w + 'px';
        guide.style.height = rect.h + 'px';
    }
    function layoutHit(input: { clientX: number; clientY: number; altKey: boolean }, source?: ComponentLocation) {
        const owner = host.current, root = canvas.current;
        if (!owner || !root) return;
        const { clientX, clientY } = input;
        for (const hit of owner.ownerDocument.elementsFromPoint(clientX, clientY)) {
            const surface = hit.closest<HTMLElement>('[data-layout-owner]');
            if (!surface || surface.closest('.screen-canvas-host') !== owner) continue;
            const id = surface.dataset.layoutOwner || null;
            const parent = id ? byId.get(id) : undefined;
            if (id && (!parent || isLocked(parent) || parent.component.id === source?.component.id ||
                parent.ancestors.some(item => item.id === source?.component.id))) continue;
            const mode = surface.dataset.childLayout;
            const sameParent = id === (source?.parent?.id ?? null);
            const overlay = sameParent && source?.component.layoutItem?.position === 'absolute';
            const flow = !input.altKey && !overlay && (mode === 'flow' || mode === 'flex' || mode === 'free' && (source?.position === 'flow' && sameParent ||
                hit.closest('[data-layout-position="flow"]')?.parentElement === surface));
            return { surface, id, flow, native: surface.classList.contains('screen-native-children') || surface === root && flowPage };
        }
        return { surface: root, id: null, flow: flowPage && !input.altKey, native: flowPage };
    }
    function layoutResizeAxes(item: ComponentLocation) {
        if (item.position !== 'flow') return { width: true, height: true };
        const width = itemSize(item.component, 'width').mode, height = itemSize(item.component, 'height').mode;
        return {
            width: width === 'px' || width === 'percent',
            height: height === 'px' || height === 'percent' && definiteLayoutHeight(canvasConfig, item.ancestors)
        };
    }
    function beginLayout(event: PointerEvent<HTMLElement>, document: ScreenDocument, item: ComponentLocation, handle?: ResizeHandle) {
        const root = canvas.current, owner = host.current;
        const element = owner && canvasComponent(owner, item.component.id);
        if (!element || !root) return;
        const origin = root.getBoundingClientRect();
        capture(event, {
            mode: 'layout', pointerId: event.pointerId, document, id: item.component.id, box: elementRect(element, origin, scale, scaleY),
            clientX: event.clientX, clientY: event.clientY, handle, surface: parentLayoutBox(element), origin
        });
    }
    function resizeLayoutBox(item: ComponentLocation, box: Rect, handle: ResizeHandle, dx: number, dy: number, shift = false, alt = false) {
        const axes = layoutResizeAxes(item);
        const next = resizeRect(box, handle, axes.width ? dx : 0, axes.height ? dy : 0, shift && axes.width && axes.height, alt);
        if (!axes.width) { next.x = box.x; next.w = box.w; }
        if (!axes.height) { next.y = box.y; next.h = box.h; }
        return next;
    }
    function commitLayoutResize(item: ComponentLocation, box: Rect, next: Rect, surface?: HTMLElement | null) {
        if (!session || box.w === next.w && box.h === next.h && box.x === next.x && box.y === next.y) return;
        session.updateComponent(item.component.id, component => {
            if (item.position !== 'flow') {
                const fixed = item.position === 'fixed', sx = fixed ? scale : 1, sy = fixed ? scaleY : 1;
                const right = fixed && component.layoutItem?.horizontalAnchor === 'right', bottom = fixed && component.layoutItem?.verticalAnchor === 'bottom';
                const x = (right ? box.w + box.x - next.w - next.x : next.x - box.x) * sx;
                const y = (bottom ? box.h + box.y - next.h - next.y : next.y - box.y) * sy;
                resizeComponent(component, { x: component.attr.x + x, y: component.attr.y + y, w: next.w * sx, h: next.h * sy });
                return;
            }
            for (const axis of ['width', 'height'] as const) {
                const key = axis === 'width' ? 'w' : 'h';
                if (box[key] === next[key]) continue;
                const rule = itemSize(component, axis), ref = axis === 'width' ? surface?.clientWidth : surface?.clientHeight;
                if (rule.mode === 'px') component.layoutItem = { ...component.layoutItem, [axis]: { mode: 'px', value: Math.round(next[key]) } };
                if (rule.mode === 'percent' && ref) component.layoutItem = { ...component.layoutItem, [axis]: { mode: 'percent', value: Math.round(next[key] / ref * 10000) / 100 } };
            }
        }, { label: '调整组件大小' });
    }
    function layoutDrag(current: LayoutGesture, input: { clientX: number; clientY: number; shiftKey: boolean; altKey: boolean }, commit = false) {
        const root = canvas.current, item = byId.get(current.id);
        if (!root || !session || !item || isLocked(item)) return;
        const dx = (input.clientX - current.clientX) / scale, dy = (input.clientY - current.clientY) / scaleY;
        if (Math.hypot(input.clientX - current.clientX, input.clientY - current.clientY) < 3) return;
        if (current.handle) {
            const next = resizeLayoutBox(item, current.box, current.handle, dx, dy, input.shiftKey, input.altKey);
            if (commit) commitLayoutResize(item, current.box, next, current.surface);
            else showLayoutGuide(next);
            return;
        }
        const origin = root.getBoundingClientRect();
        const box = { ...current.box, x: current.box.x + dx + (current.origin.left - origin.left) / scale,
            y: current.box.y + dy + (current.origin.top - origin.top) / scaleY };
        if (item.position === 'fixed') {
            if (!commit) { showLayoutGuide(box); return; }
            session.updateComponent(current.id, component => {
                component.attr.x += dx * scale * (component.layoutItem?.horizontalAnchor === 'right' ? -1 : 1);
                component.attr.y += dy * scaleY * (component.layoutItem?.verticalAnchor === 'bottom' ? -1 : 1);
            }, { label: '移动固定组件' });
            return;
        }
        const target = layoutHit(input, item);
        if (!target) return;
        if (!target.flow) insertionProbe.reset();
        const insertion = target.flow ? flowInsertion(target.surface, current.id, input.clientX, input.clientY, origin, scale, scaleY, commit ? undefined : insertionProbe) : undefined;
        if (!commit) { showLayoutGuide(insertion?.guide || box, Boolean(insertion)); return; }
        const placement: LayoutPlacement = insertion ? { parentId: target.id, position: 'flow', anchorId: insertion.anchorId, side: insertion.side } :
            { parentId: target.id, position: 'absolute', rects: { [current.id]: localDropRect(target.surface, box, origin, scale, scaleY) } };
        session.placeLayout([current.id], placement);
    }
    const capture = (event: PointerEvent<HTMLElement>, current: Gesture) => {
        gesture.current = current;
        if (current.mode !== 'move') setPreview(current);
        host.current?.focus({ preventScroll: true }); host.current?.setPointerCapture(event.pointerId);
    };
    function startPan(event: PointerEvent<HTMLElement>) {
        event.preventDefault(); event.stopPropagation();
        if (!gesture.current) capture(event, { mode: 'pan', pointerId: event.pointerId, x: event.clientX, y: event.clientY, offset: panOffset });
    }
    function start(event: PointerEvent<HTMLElement>, component: ScreenComponent, ancestors: ScreenComponent[]) {
        // Portal 事件沿 React 树冒泡，DOM 不属于画布的输入应留给浮层。
        if (!event.currentTarget.contains(event.target as Node)) return;
        if (event.target instanceof Element && event.target.closest('[data-runtime-control]')) { event.stopPropagation(); return; }
        if (!session || event.button !== 0) return;
        event.stopPropagation(); event.preventDefault();
        const group = event.ctrlKey || event.metaKey || selection.includes(component.id) ? undefined : selectionGroup(ancestors, component, entered);
        const target = group || component;
        const current = session.getSnapshot().selection;
        const additive = event.shiftKey || event.ctrlKey || event.metaKey;
        if (additive && current.includes(target.id)) { session.select(current.filter(id => id !== target.id)); return; }
        const ids = additive ? [...current, target.id] : current.includes(target.id) ? [...current] : [target.id];
        session.select(ids);
        const currentDocument = session.getSnapshot().document;
        const currentLocations = currentDocument === screen ? locations : locateComponents(projectNavigationDocument(currentDocument, containerViewports), containerViewports);
        const selectedIds = new Set(ids), selected = currentLocations.filter(item => selectedIds.has(item.component.id) && !item.ancestors.some(parent => selectedIds.has(parent.id))), box = selectionBounds(selected);
        if (selected.length === 1 && selected[0].runtimeBounds && !isLocked(selected[0]) && (selected[0].position !== 'absolute' || !isAutoLayoutChild(selected[0]))) {
            beginLayout(event, currentDocument, selected[0]);
            return;
        }
        if (!box || selected.some(item => isLocked(item) || isAutoLayoutChild(item))) return;
        capture(event, { mode: 'move', pointerId: event.pointerId, clientX: event.clientX, clientY: event.clientY,
            document: currentDocument, locations: selected, box, bounds: box, rects: {}, guides: [] });
    }
    function startResize(event: PointerEvent<HTMLElement>, handle: ResizeHandle) {
        if (!session || disabled || !selectedBounds || selectedLocations.some(isLocked)) return;
        event.preventDefault(); event.stopPropagation();
        if (selectedLocations.length === 1 && selectedLocations[0].runtimeBounds && (selectedLocations[0].position !== 'absolute' || !isAutoLayoutChild(selectedLocations[0]))) {
            beginLayout(event, screen, selectedLocations[0], handle);
            return;
        }
        if (selectedLocations.some(isAutoLayoutChild)) return;
        capture(event, { mode: 'resize', pointerId: event.pointerId, clientX: event.clientX, clientY: event.clientY,
            document: screen, locations: selectedLocations, box: selectedBounds, bounds: selectedBounds, handle, rects: {}, guides: [] });
    }
    function beginMarquee(event: PointerEvent<HTMLDivElement>) {
        if (!event.currentTarget.contains(event.target as Node)) return;
        if (event.target instanceof Element && event.target.closest('[data-runtime-control]')) return;
        if (!session || event.button !== 0) return;
        setNativeId(null);
        event.preventDefault();
        const origin = point(event), selected = event.shiftKey ? selection : [];
        capture(event, { mode: 'marquee', pointerId: event.pointerId, ...origin, box: { ...origin, w: 0, h: 0 }, selected, ids: [...selected] });
    }
    function move(event: PointerEvent<HTMLDivElement>) {
        const current = gesture.current;
        if (!current || current.pointerId !== event.pointerId) return;
        const { clientX, clientY, shiftKey, altKey } = event;
        cancelAnimationFrame(gestureFrame.current);
        gestureFrame.current = requestAnimationFrame(() => {
            gestureFrame.current = 0;
            if (gesture.current === current) updateGesture(current, { clientX, clientY, shiftKey, altKey });
        });
    }
    function targetsFor(selected: ComponentLocation[]) {
        const cached = dragTargets.current;
        if (cached && cached.locations === locations && cached.layer === canvasConfig.displayLayer && cached.selected === selected) return cached;
        const ids = new Set(selected.map(item => item.component.id));
        const candidates = locations.filter(item => !ids.has(item.component.id) &&
            !item.ancestors.some(parent => ids.has(parent.id)) && visible(item, true, canvasConfig.displayLayer));
        const containers = candidates.filter(item => item.component.childrenList && !item.runtimeBounds && !isLocked(item)).reverse();
        return dragTargets.current = { locations, layer: canvasConfig.displayLayer, selected, rects: candidates.map(item => item.world), containers };
    }
    function updateGesture(current: Gesture, event: Pick<PointerEvent, 'clientX' | 'clientY' | 'shiftKey' | 'altKey'>) {
        if (current.mode === 'layout') {
            layoutDrag(current, event);
            return;
        }
        if (current.mode === 'pan') {
            setPanOffset({ x: current.offset.x + event.clientX - current.x, y: current.offset.y + event.clientY - current.y });
            return;
        }
        if (current.mode === 'marquee') {
            const end = point(event);
            const box = { x: Math.min(current.x, end.x), y: Math.min(current.y, end.y), w: Math.abs(current.x - end.x), h: Math.abs(current.y - end.y) };
            const candidates = current.candidates || locations.filter(item => (entered ? item.parent?.id === entered : !item.parent) && !isLocked(item) && visible(item, true, canvasConfig.displayLayer))
                .flatMap(item => {
                    if (!item.runtimeBounds) return [item];
                    const origin = canvas.current?.getBoundingClientRect(), element = host.current && canvasComponent(host.current, item.component.id);
                    return element && origin ? [{ ...item, world: elementRect(element, origin, scale, scaleY) }] : [];
                });
            const ids = candidates.filter(({ world }) => containsPoint(box, world.x, world.y) && containsPoint(box, world.x + world.w, world.y + world.h)).map(item => item.component.id);
            gesture.current = { ...current, box, candidates, ids: [...new Set([...current.selected, ...ids])] }; setPreview(gesture.current); return;
        }
        let x = (event.clientX - current.clientX) / scale, y = (event.clientY - current.clientY) / scaleY;
        if (x === 0 && y === 0) {
            if (Object.keys(current.rects).length || current.placement || current.parentId !== undefined || current.guides.length) {
                gesture.current = { ...current, rects: {}, bounds: current.box, guides: [], parentId: undefined, placement: undefined };
                if (layoutGuide.current) layoutGuide.current.hidden = true;
                if (movePreview.current) movePreview.current.reset();
                else setPreview(gesture.current);
            }
            return;
        }
        let bounds: Rect, guides: SnapGuide[] = [];
        if (current.mode === 'move') {
            if (event.shiftKey) { if (Math.abs(x) >= Math.abs(y)) y = 0; else x = 0; }
            const lockedAxis = event.shiftKey ? Math.abs(x) >= Math.abs(y) ? 'y' : 'x' : null;
            if ((snap || grid) && !event.altKey) {
                const targets = snap ? targetsFor(current.locations).rects : [];
                const snapped = snapMove(current.box, x, y, snap ? [{ x: 0, y: 0, w: width, h: height }, ...targets] : [], alignRange ?? 6 / scale, grid ? 10 : 0, snap && !presentation ? rulerGuides : []);
                x = snapped.x; y = snapped.y; guides = snapped.guides;
            }
            if (lockedAxis === 'x') { x = 0; guides = guides.filter(guide => guide.axis !== 'x'); }
            if (lockedAxis === 'y') { y = 0; guides = guides.filter(guide => guide.axis !== 'y'); }
            bounds = { ...current.box, x: current.box.x + x, y: current.box.y + y };
        } else bounds = resizeRect(current.box, current.handle!, x, y, event.shiftKey, event.altKey);
        const rects = transformSelection(current.locations, bounds);
        for (const rect of Object.values(rects)) { rect.x = Math.round(rect.x); rect.y = Math.round(rect.y); rect.w = Math.round(rect.w); rect.h = Math.round(rect.h); }
        let parentId: string | null | undefined;
        if (current.mode === 'move') {
            const native = nativeLayoutPresent && current.locations.length === 1 && canvas.current ? layoutHit(event, current.locations[0]) : undefined;
            if (native && native.flow) {
                movePreview.current?.reset();
                const insertion = flowInsertion(native.surface, current.locations[0].component.id, event.clientX, event.clientY, canvas.current!.getBoundingClientRect(), scale, scaleY, insertionProbe);
                showLayoutGuide(insertion.guide, true);
                gesture.current = { ...current, rects: {}, bounds, guides: [], placement: { parentId: native.id, position: 'flow', anchorId: insertion.anchorId, side: insertion.side } };
                return;
            }
            insertionProbe.reset();
            if (layoutGuide.current) layoutGuide.current.hidden = true;
            const { containers } = targetsFor(current.locations);
            const cursor = containers.length ? point(event) : null;
            const container = cursor && containers.find(item => containsContainerDropPoint(item, cursor.x, cursor.y));
            if (container && current.locations.some(item => item.containerId !== container.component.id)) parentId = container.component.id;
            else if (!container && current.locations.some(item => item.containerId)) parentId = null;
        }
        gesture.current = { ...current, rects, bounds, guides, parentId, placement: undefined };
        if (current.mode === 'move' && current.locations.every(item => item.position === 'absolute' && !item.runtimeBounds)) {
            movePreview.current ??= createMovePreview(host.current!, canvas.current!, current.locations);
            movePreview.current.show(rects, x, y, guides, parentId);
        } else setPreview(gesture.current);
    }
    function finish(event: PointerEvent<HTMLDivElement>) {
        if (gesture.current?.pointerId !== event.pointerId) return;
        // 松手可能早于下一帧，先按最终坐标结算，再取消预览。
        if (gestureFrame.current && gesture.current.mode !== 'layout') updateGesture(gesture.current, event);
        const current = gesture.current;
        cancel();
        if (host.current?.hasPointerCapture(event.pointerId)) host.current.releasePointerCapture(event.pointerId);
        if (!session || disabled || current.mode === 'pan') return;
        if (current.mode === 'marquee') { session.select(current.box.w < 2 && current.box.h < 2 ? current.selected : current.ids); return; }
        if (session.getSnapshot().document !== current.document) { onError?.('页面已更新，此次拖动已取消'); return; }
        try {
            if (current.mode === 'layout') layoutDrag(current, event, true);
            else if (current.placement) {
                const ids = current.locations.map(item => item.component.id), placement = current.placement;
                session.placeLayout(ids, placement, { label: '移入文档流' });
            } else if (Object.keys(current.rects).length) session.setRects(current.rects, { label: current.mode === 'move' ? '移动组件' : '调整组件大小' }, current.parentId, containerViewports);
            onError?.('');
        }
        catch (reason) { onError?.(reason instanceof Error ? reason.message : '调整组件失败'); }
    }
    const activeBranches = useMemo(() => {
        if (!page.eventsEnabled || !nativeSnapshot) return noActiveBranches;
        const active = new Set<string>();
        const visit = (component: ScreenComponent) => {
            let requested = page.scope.nativeWorkspace.requested(component.id, String(component.option.sceneRef || ''));
            for (const child of component.groupList || []) requested = visit(child) || requested;
            for (const child of component.childrenList || []) requested = visit(child) || requested;
            if (requested) active.add(component.id);
            return requested;
        };
        runtimeDocument.componentList.forEach(visit);
        return active.size ? active : noActiveBranches;
    }, [runtimeDocument, nativeSnapshot, page.eventsEnabled, page.scope.nativeWorkspace]);

    // 复用未改动的根节点时，手势仍须读取最近一次提交的文档、布局和路由。
    const actions = useRef({ start, subroutes });
    useLayoutEffect(() => {
        actions.current = { start, subroutes };
        previousSelection.current = stableSelection;
    });
    const childPageUid = subroutes?.child?.pageUid;
    const renderBranch = useCallback(function renderComponent(inputComponent: ScreenComponent, index: number,
        ancestors: ScreenComponent[] = [], parentScale = { x: 1, y: 1 }, projected?: Map<string, Rect>,
        parentLayout: ChildLayout = rootLayout, runtimeParent = false, grouped = false): ReactNode {
        const parent = ancestors.at(-1);
        const vertical = String(record(record(parent?.containerConfig).flexConfig).direction).startsWith('column');
        const status = record(inputComponent.status);
        // 明确唤起的原生面板按运行态挂载，内部页签和视频操作不能进入作者历史。
        const controlled = runtimeParent || activeBranches.has(inputComponent.id);
        if (status.hide || (session && !controlled && status.editorHide) || !ancestors.length && !shouldShowForDisplayLayer(inputComponent.layer, canvasConfig.displayLayer)) return null;
        const position = effectivePosition(inputComponent, parentLayout, grouped);
        const attr = transformPreview?.rects[inputComponent.id] || (position === 'absolute' && projected?.get(inputComponent.id)) || {
            ...inputComponent.attr, x: inputComponent.attr.x * parentScale.x, y: inputComponent.attr.y * parentScale.y,
            w: inputComponent.attr.w * parentScale.x, h: inputComponent.attr.h * parentScale.y
        };
        const component = projectNavigationContainer(inputComponent, attr);
        const config = record(component.containerConfig);
        const childrenMode = childLayout(canvasConfig, component);
        const nativeChildren = Boolean(component.childrenList && (childrenMode === 'flow' || childrenMode === 'flex' ||
            childrenMode === 'free' && (config.layoutEngine === 'css' || component.childrenList.some(child => child.layoutItem?.position === 'flow'))));
        const natural = position === 'flow' && itemSize(component, 'height').mode === 'auto' && hasIntrinsicHeight(component);
        const inset = containerChildInsets(component);
        const legacyLayout = childrenMode === 'legacy-flex' || childrenMode === 'grid';
        const editing = Boolean(session) && !controlled, componentKey = component.key || component.chartConfig?.key;
        const overflow = containerOverflow(config.overflow);
        const cardContainer = ['ScreenPanelBase', 'ScreenContentCard', 'ScreenSectionCard'].includes(String(componentKey));
        const clippedContainer = !nativeChildren && (['Container', 'FlexContainer', 'GridContainer'].includes(String(componentKey)) || editing && cardContainer) && overflow !== 'visible';
        const viewportBorder = componentKey === 'Container' ? containerBorderWidth(component) : 0;
        const hidden = new Set(containerViewports.get(component.id)?.hiddenFromLayout || []), layoutChildren = component.childrenList?.filter(child => !hidden.has(child.id));
        const scrollSize = measuredViewports.get(component.id) || attr;
        const gridExtent = clippedContainer && componentKey === 'Container' && config.layout === 'grid' && layoutChildren?.some(child => !record(child.status).hide) ? containerGridExtent(component, scrollSize, layoutChildren) : null;
        const flowExtent = clippedContainer && componentKey !== 'Container' && legacyLayout && layoutChildren?.some(child => !record(child.status).hide) ? containerSingleLayerExtent(component, scrollSize, layoutChildren) : null;
        const childLayerStyle: CSSProperties = { left: inset.left, top: inset.top, right: inset.right, bottom: inset.bottom,
            overflow };
        if (componentKey === 'Container' && !clippedContainer) {
            childLayerStyle.overflow = 'visible';
        }
        if (!editing && cardContainer) {
            childLayerStyle.overflow = 'visible';
            if (componentKey !== 'ScreenSectionCard') {
                const padding = legacyLayout ? containerInsets(component) : { top: 0, right: 0, bottom: 0, left: 0 };
                const radius = Math.max(0, Number(component.option.bodyRadius) - (inset.left - padding.left) || 0);
                childLayerStyle.clipPath = `inset(${-padding.top}px ${-padding.right}px ${-padding.bottom}px ${-padding.left}px round ${radius}px)`;
            }
        }
        const ownsBody = screenRenderer(component.key || component.chartConfig?.key)?.ownsContainerBody;
        const delegateEvents = Boolean(component.childrenList) && !ownsBody;
        const renderNativeChildren = (children: ScreenComponent[], owned = false) => <div className="screen-native-children" data-layout-owner={component.id}
            data-child-layout={childrenMode} data-empty={editing && natural && !children.some(child => !record(child.status).hide && !record(child.status).editorHide) || undefined}
            style={nativeChildStyle(component, childrenMode, natural && !owned, owned)}>
            {renderItems(children)}
        </div>;
        const renderChildren: ScreenRendererProps['renderChildren'] = ownsBody ? (children, size) => nativeChildren ? renderNativeChildren(children, true) :
            renderItems(children, containerChildRects(component, size || attr, children.filter(child => !hidden.has(child.id)))) : undefined;
        const selected = displayedSelection.includes(component.id);
        const fadeMask = (component.key || component.chartConfig?.key) === 'ScreenFadeMask' || component.chartConfig?.chartKey === 'VScreenFadeMask';
        const cockpitOverlay = componentKey === 'SceneToolbar' && component.option.runtimeMode === 'industrial' && component.option.variant === 'workspace' && component.option.presentation === 'alumina-cockpit';
        const transparentContainer = cockpitOverlay || ['OverlayContainer', subrouteViewportKey].includes(String(componentKey)) || component.chartConfig?.chartKey === 'VOverlayContainer';
        const sceneRoutes = componentKey === 'W3DEditor' && !editing ? sceneSubroutePageUids(component.option) : [];
        const inactiveScene = sceneRoutes.length > 0 && !sceneRoutes.includes(childPageUid);
        const horizontal = position === 'fixed' && component.layoutItem?.horizontalAnchor === 'right' ? 'right' : 'left';
        const verticalAnchor = position === 'fixed' && component.layoutItem?.verticalAnchor === 'bottom' ? 'bottom' : 'top';
        const geometry: CSSProperties = position === 'flow' ? flowItemStyle(component, parentLayout, vertical)
            : { position: 'absolute', [horizontal]: attr.x, [verticalAnchor]: attr.y, width: attr.w, height: attr.h };
        const style: CSSProperties = {
            ...geometry, zIndex: index + 1,
            ...componentAppearance(component.styles),
            visibility: inactiveScene ? 'hidden' : undefined,
            pointerEvents: !editing ? (Boolean(component.option?.eventPenetrate) || fadeMask || transparentContainer ? 'none' : 'auto') : undefined
        };
        const animation = componentAnimation(component.styles);
        const key = JSON.stringify([component.id, componentKey]);
        const node = <div key={key} style={style} className="screen-component" role="group" aria-label={String(component.chartConfig?.title || component.key || '组件')}
            inert={inactiveScene || undefined}
            data-layout-position={position === 'absolute' ? undefined : position} data-layout-auto={natural || undefined}
            data-selected={selected || undefined} data-interacting={controlled || interacting === component.id || undefined} data-runtime-control={controlled || undefined} data-id={component.id} data-drop-target={transformPreview?.parentId === component.id || undefined}
            onContextMenu={event => {
                if (!event.currentTarget.contains(event.target as Node)) return;
                if (!session || !onContextMenu) return;
                event.preventDefault(); event.stopPropagation();
                const group = selectionGroup(ancestors, component, entered);
                const target = group || component;
                if (!session.getSnapshot().selection.includes(target.id)) session.select([target.id]);
                onContextMenu({ x: event.clientX, y: event.clientY, componentId: target.id });
            }}
            onPointerDown={event => { if (!event.currentTarget.contains(event.target as Node)) return; if (event.target instanceof Element && event.target.closest('[data-runtime-control]')) { event.stopPropagation(); return; } if (entered && event.target instanceof Element && event.target.closest('.screen-component')?.getAttribute('data-id') === entered) return; actions.current.start(event, component, ancestors); }}
            onDoubleClick={event => {
                if (!session || !event.currentTarget.contains(event.target as Node)) return;
                const { subroutes } = actions.current;
                if (componentKey === subrouteViewportKey && subroutes?.viewportId === component.id && subroutes.child) {
                    event.stopPropagation(); subroutes.edit?.(subroutes.child.pageUid);
                } else if (component.groupList || component.childrenList) {
                    event.stopPropagation(); setEntered(component.id); session.select([]);
                }
            }}>
            {renderItem(attr)}
        </div>;
        return position === 'fixed' ? fixedLayer && createPortal(node, fixedLayer, key) : node;

        function renderItems(items: readonly ScreenComponent[], rects?: Map<string, Rect>, groupScale?: { x: number; y: number }) {
            const parents = [...ancestors, component];
            return items.map((child, i) => renderComponent(child, i, parents, groupScale, rects, groupScale ? 'free' : childrenMode, controlled, Boolean(groupScale)));
        }

        function renderItem(initial: Rect) {
            const content = (size: Rect) => <ComponentMotion component={component} editing={editing} delegateEvents={delegateEvents} animation={animation}
                width={size.w} height={size.h} canvas={renderCanvasConfig} naturalHeight={natural} selected={stableSelection.includes(component.id)}
                interacting={controlled || interacting === component.id} renderChildren={renderChildren}
                group={component.groupList && renderItems(component.groupList, undefined, { x: component.attr.w ? size.w / component.attr.w : 1, y: component.attr.h ? size.h / component.attr.h : 1 })}>
                {component.childrenList && !ownsBody && <>
                    <ContainerSurface component={component} showEmpty={!nativeChildren || editing} />
                    {nativeChildren ? renderNativeChildren(component.childrenList) : clippedContainer ? <ContainerScrollViewport id={component.id} border={viewportBorder} radius={componentKey === 'Container' ? Number(record(config.border).radius) || 0 : 0} overflow={overflow} onViewportChange={updateContainerViewport}>
                        <div className="screen-container-children" data-layout-owner={component.id} data-child-layout={childrenMode} style={{ ...childLayerStyle, left: inset.left - viewportBorder, top: inset.top - viewportBorder, right: legacyLayout ? inset.right : inset.right - viewportBorder, bottom: legacyLayout ? inset.bottom : inset.bottom - viewportBorder, overflow: 'visible' }}>
                            {gridExtent && <span style={{ position: 'absolute', left: -containerInsets(component).left, top: -containerInsets(component).top, width: gridExtent.w, height: gridExtent.h, visibility: 'hidden', pointerEvents: 'none' }} />}
                            {flowExtent && <span style={{ position: 'absolute', left: 0, top: 0, width: flowExtent.w, height: flowExtent.h, visibility: 'hidden', pointerEvents: 'none' }} />}
                            {renderItems(component.childrenList, containerChildRects(component, scrollSize, layoutChildren))}
                        </div>
                    </ContainerScrollViewport> : <div className="screen-container-children" data-layout-owner={component.id} data-child-layout={childrenMode} style={childLayerStyle}>
                        {renderItems(component.childrenList, containerChildRects(component, size, layoutChildren))}
                    </div>}
                </>}
            </ComponentMotion>;
            const observe = position === 'flow' && (component.groupList || ownsBody || !component.childrenList && !hasIntrinsicHeight(component) ||
                component.childrenList && !nativeChildren);
            return observe ? <MeasuredItem size={initial}>{content}</MeasuredItem> : content(initial);
        }
    }, [rootLayout, activeBranches, session, canvasConfig, transformPreview, containerViewports, measuredViewports,
        displayedSelection, childPageUid, interacting, onContextMenu, entered, fixedLayer, renderCanvasConfig, stableSelection, updateContainerViewport]);
    const hints = session && <>
        {interactionTarget && <div className="screen-interaction-hint" data-runtime-control>
            <span>{interacting ? '组件交互中 · Esc 返回画布编辑' : '双击图表进入交互'}</span>
            <Button size="sm" variant="secondary" disabled={disabled} onClick={() => { if (interacting) { setNativeId(null); host.current?.focus({ preventScroll: true }); } else enterInteraction(); }}>{interacting ? '退出组件交互' : '进入组件交互'}</Button>
        </div>}
        <div className="screen-canvas-hint">空格拖动平移 · Ctrl 滚轮缩放 · Shift 多选 · 参考线可吸附 · Alt 暂停吸附 · 缩放组件时 Shift 等比、Alt 居中{entered && ' · Esc 退出内部编辑'}</div>
    </>;
    return <><div className="screen-canvas-host" ref={host} tabIndex={disabled ? -1 : 0} inert={Boolean(session && disabled) || undefined} aria-busy={session && disabled || undefined} aria-label={presentation ? '预览画布' : '编辑画布'} data-editing={session ? true : undefined} data-presentation-mode={presentation ? flowPage ? 'flow' : mode : undefined} data-presentation-profile={presentation && profile ? String(profile.key) : undefined} style={viewport ? { overflowX: viewport.overflowX, overflowY: viewport.overflowY } : undefined} data-pan={preview?.mode === 'pan' ? 'dragging' : spaceDown ? 'ready' : undefined}
        onPointerDownCapture={event => {
            if (!session || !event.currentTarget.contains(event.target as Node)) return;
            if (disabled || !prepareInspectorInput(event.currentTarget)) { event.preventDefault(); event.stopPropagation(); return; }
            const runtimeControl = event.target instanceof Element && event.target.closest('[data-runtime-control]');
            const middlePan = event.button === 1 && !interacting && !runtimeControl;
            if (!presentation && (spaceDown && event.button === 0 || middlePan)) startPan(event);
            else if (onContextMenu && event.button === 2 && (event.ctrlKey || event.metaKey)) event.stopPropagation();
        }}
        onContextMenuCapture={event => {
            if (!session || !event.currentTarget.contains(event.target as Node)) return;
            if (disabled || !prepareInspectorInput(event.currentTarget)) { event.preventDefault(); event.stopPropagation(); return; }
            if (!onContextMenu || !(event.ctrlKey || event.metaKey)) return;
            const { clientX: x, clientY: y } = event;
            // 浏览器按叠放顺序返回命中的元素，缩放、旋转和容器裁剪均以实际渲染为准。
            const candidates = event.currentTarget.ownerDocument.elementsFromPoint(x, y)
                .filter(element => element.matches('.screen-component[data-id]') && element.closest('.screen-canvas-host') === host.current)
                .map(element => ({ id: element.getAttribute('data-id')!, title: element.getAttribute('aria-label') || '组件' }));
            if (!candidates.length) return;
            event.preventDefault(); event.stopPropagation();
            onContextMenu({ x, y, candidates });
        }}
        onDoubleClickCapture={event => { if (disabled && event.currentTarget.contains(event.target as Node)) { event.preventDefault(); event.stopPropagation(); } }}
        onKeyDownCapture={event => { if (disabled && event.currentTarget.contains(event.target as Node)) { event.preventDefault(); event.stopPropagation(); } }}
        onDragOver={event => { if (session && !disabled && event.dataTransfer.types.some(type => ['application/x-mogl-component-key', 'application/x-mogl-custom-component', COMBINATION_DRAG_TYPE, ...(onDropSharedComponent ? [SHARED_COMPONENT_DRAG_TYPE] : [])].includes(type))) { event.preventDefault(); event.dataTransfer.dropEffect = 'copy'; } }}
        onDrop={event => {
            if (!session || !event.currentTarget.contains(event.target as Node)) return;
            if (disabled) { event.preventDefault(); event.stopPropagation(); return; }
            const key = event.dataTransfer.getData('application/x-mogl-component-key');
            const custom = event.dataTransfer.getData('application/x-mogl-custom-component');
            const combination = event.dataTransfer.getData(COMBINATION_DRAG_TYPE);
            const shared = event.dataTransfer.getData(SHARED_COMPONENT_DRAG_TYPE);
            if (!(shared && onDropSharedComponent) && !combination && !custom && !screenRenderer(key)) return;
            if (!prepareInspectorInput(event.currentTarget)) { event.preventDefault(); event.stopPropagation(); return; }
            event.preventDefault(); event.stopPropagation();
            try {
                if (shared && onDropSharedComponent) { onDropSharedComponent(shared, point(event)); return; }
                const currentDocument = session.getSnapshot().document;
                const currentLocations = currentDocument === screen ? locations : locateComponents(projectNavigationDocument(currentDocument, containerViewports), containerViewports);
                const cursor = point(event), target = [...currentLocations].reverse().find(item => item.component.childrenList && !isLocked(item) && visible(item, true, canvasConfig.displayLayer) && containsContainerDropPoint(item, cursor.x, cursor.y));
                const native = nativeLayoutPresent && layoutHit(event);
                if (native && canvas.current && (native.flow || native.native)) {
                    const source = combination ? parseCombinationDrag(combination) : undefined;
                    const customSource = custom ? parseCustomDrag(custom) : undefined;
                    const component = source ? createCombinationGroup(source, currentDocument) : customSource ?
                        createCustomInstance(customSource, crypto.randomUUID()) : createRegisteredComponent(key as RegisteredScreenKey, crypto.randomUUID());
                    const origin = canvas.current.getBoundingClientRect();
                    const insertion = native.flow ? flowInsertion(native.surface, component.id, event.clientX, event.clientY, origin, scale, scaleY) : undefined;
                    if (insertion) initializeFlowSize(component);
                    const box = { ...component.attr, x: cursor.x - component.attr.w / 2, y: cursor.y - component.attr.h / 2 };
                    const placement: LayoutPlacement = insertion ? { parentId: native.id, position: 'flow', anchorId: insertion.anchorId, side: insertion.side } :
                        { parentId: native.id, position: 'absolute', rects: { [component.id]: localDropRect(native.surface, box, origin, scale, scaleY) } };
                    session.execute({ label: '添加组件' }, document => {
                        insertComponent(document, component);
                        placeLayoutItems(document, [component.id], placement);
                        return [component.id];
                    });
                    recordLibraryUse(source ? 'combination:' + source.id : 'component:' + (customSource ? 'CustomComponent_' + customSource.id : key));
                    onError?.('');
                    return;
                }
                if (combination) { const source = parseCombinationDrag(combination); insertCombination(session, source, cursor, { centerAtPoint: true, parentId: target?.component.id, viewports: containerViewports }); recordLibraryUse('combination:' + source.id); onError?.(''); return; }
                const source = custom ? parseCustomDrag(custom) : undefined;
                const component = source ? createCustomInstance(source, crypto.randomUUID()) : createRegisteredComponent(key as RegisteredScreenKey, crypto.randomUUID());
                component.attr.x = Math.round(Math.max(0, Math.min(width - component.attr.w, cursor.x - component.attr.w / 2)));
                component.attr.y = Math.round(Math.max(0, Math.min(height - component.attr.h, cursor.y - component.attr.h / 2)));
                session.addComponent(component, undefined, target?.component.id, containerViewports); session.select([component.id]); recordLibraryUse('component:' + (source ? 'CustomComponent_' + source.id : key)); onError?.('');
            } catch (reason) { onError?.(reason instanceof Error ? reason.message : '添加组件失败'); }
        }}
        onContextMenu={event => { if (event.currentTarget.contains(event.target as Node) && session && onContextMenu) { event.preventDefault(); onContextMenu({ x: event.clientX, y: event.clientY }); } }}
        onPointerDown={beginMarquee} onPointerMove={move} onPointerUp={finish} onPointerCancel={cancel} onLostPointerCapture={cancel}
        onDoubleClick={event => {
            if (!event.currentTarget.contains(event.target as Node)) return;
            if (!session || !interactionTarget || event.target instanceof Element && event.target.closest('[data-runtime-control]')) return;
            const cursor = point(event);
            const live = interactionTarget.runtimeBounds && host.current && canvasComponent(host.current, interactionTarget.component.id);
            const rect = live && canvas.current ? elementRect(live, canvas.current.getBoundingClientRect(), scale, scaleY) : interactionTarget.world;
            if (containsPoint(rect, cursor.x, cursor.y)) { event.preventDefault(); event.stopPropagation(); enterInteraction(); }
        }}
        onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget as Node)) setSpaceDown(false); }}
        onKeyDown={event => {
            if (!event.currentTarget.contains(event.target as Node)) return;
            if (disabled) { event.preventDefault(); event.stopPropagation(); return; }
            if (event.key === 'Escape' && interacting) { event.preventDefault(); event.stopPropagation(); setNativeId(null); host.current?.focus({ preventScroll: true }); return; }
            if (interacting && !((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's')) { event.stopPropagation(); return; }
            if (event.target instanceof Element && event.target.closest('[data-runtime-control]')) return;
            if (event.key === 'Escape' && gesture.current) { event.preventDefault(); event.stopPropagation(); cancel(); }
            else if (event.key === 'Escape' && entered) { event.preventDefault(); event.stopPropagation(); setEntered(locations.find(item => item.component.id === entered)?.parent?.id || null); }
        }}>
        {locations.some(item => item.position === 'fixed') && <div className="screen-fixed-sticky">
            <div className="screen-fixed-layer" ref={setFixedLayer} style={{ height: hostSize.height }} />
        </div>}
        <div className="screen-stage" style={{
            width: width * scale, height: flowPage ? scaleY === 1 ? undefined : (contentHeight || height) * scaleY : height * scaleY,
            ...(viewport ? { margin: 0, left: viewport.left, top: viewport.top } : presentation ? { margin: 0 } : { translate: panOffset.x || panOffset.y ? panOffset.x + 'px ' + panOffset.y + 'px' : undefined })
        }}>
            {session && !presentation && <span className="screen-stage-size">{width} × {height} px</span>}
            <div className="screen-canvas" data-w3d-label-scope="" data-layout-owner="" data-child-layout={rootLayout} ref={canvas} style={{ '--screen-scale': scale, '--screen-scale-y': scaleY, width,
                height: flowPage ? undefined : height, minHeight: flowPage ? height : undefined,
                transform: scale === 1 && scaleY === 1 && flowPage ? undefined : 'scale(' + scale + ', ' + scaleY + ')',
                ...previewFilter(canvasConfig),
                background: paintBackground(canvasConfig.background, background.url, 'cover') } as CSSProperties & { '--screen-scale': number; '--screen-scale-y': number }}>
                {runtimeDocument.componentList.map((component, index) => <CanvasBranch key={component.id} component={component} index={index} render={renderBranch} />)}
                {session && preview?.mode !== 'marquee' && <LayoutSelectionGeometry host={host} canvas={canvas} ids={runtimeSelection} scale={scale} scaleY={scaleY} document={layoutDocument} viewRevision={nativeSnapshot}>
                    {measured => {
                    const live = selectedLocations.flatMap(item => {
                        if (!item.runtimeBounds) return [item];
                        const world = measured.get(item.component.id);
                        return world ? [{ ...item, world }] : [];
                    });
                    const currentBounds = transformPreview?.bounds || selectionBounds(live);
                    return currentBounds && <div className="screen-selection" style={{ left: currentBounds.x, top: currentBounds.y, width: currentBounds.w, height: currentBounds.h }}>
                    <span className="screen-selection-size">{Math.round(currentBounds.w)} × {Math.round(currentBounds.h)}</span>
                    {!selectedLocations.some(isLocked) && handles.filter(handle => {
                        if (!selectedLocations.some(isAutoLayoutChild)) return true;
                        if (selectedLocations.length !== 1 || selectedLocations[0].position !== 'flow') return false;
                        const axes = layoutResizeAxes(selectedLocations[0]);
                        return (axes.width || !/[we]/.test(handle)) && (axes.height || !/[ns]/.test(handle));
                    }).map(handle => <button key={handle} type="button" className="screen-resize-handle" data-handle={handle} disabled={disabled}
                        aria-label={'调整' + handleLabels[handle] + '大小'} onPointerDown={event => startResize(event, handle)}
                        onKeyDown={event => {
                            if (disabled || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
                            event.preventDefault(); event.stopPropagation(); const step = event.shiftKey ? 10 : 1;
                            const dx = event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0;
                            const dy = event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0;
                            try {
                                if (selectedLocations.length === 1 && selectedLocations[0].runtimeBounds) {
                                    const item = selectedLocations[0], element = host.current && canvasComponent(host.current, item.component.id);
                                    commitLayoutResize(item, currentBounds, resizeLayoutBox(item, currentBounds, handle, dx, dy), element ? parentLayoutBox(element) : undefined);
                                } else session.setRects(transformSelection(live, resizeRect(currentBounds, handle, dx, dy)));
                            } catch (reason) { onError?.(reason instanceof Error ? reason.message : '调整大小失败'); }
                        }} />)}
                </div>;
                }}</LayoutSelectionGeometry>}
                {preview?.mode === 'marquee' && <div className="screen-marquee" style={{ left: preview.box.x, top: preview.box.y, width: preview.box.w, height: preview.box.h }} />}
                {session && <><div className="screen-guide screen-guide--x" hidden /><div className="screen-guide screen-guide--y" hidden /></>}
                {transformPreview?.guides.map(guide => <div key={guide.axis} className={'screen-guide screen-guide--' + guide.axis} style={guide.axis === 'x' ? { left: guide.value } : { top: guide.value }} />)}
                {session && <div ref={layoutGuide} className="screen-layout-guide" hidden aria-hidden="true" />}
            </div>
        </div>
        {session && !presentation && <CanvasRulers host={host} canvas={canvas} scale={scale} width={width} height={height} panOffset={panOffset} identity={session} onGuidesChange={setRulerGuides} />}
        {!hintContainer && hints}
        {background.error && <div className="screen-canvas-asset-error" role="alert">{background.error}</div>}
    </div>{hintContainer && createPortal(hints, hintContainer)}</>;
}

export function ScreenCanvas({ onStatus, eventsEnabled = true, savedDataMode = false, runtimeOverlay, sceneOwner, actor, embedded = false, ...props }: Parameters<typeof CanvasContent>[0] & { onStatus?: (status: CanvasRenderStatus) => void; eventsEnabled?: boolean; savedDataMode?: boolean; runtimeOverlay?: ReactNode; sceneOwner?: object; actor?: string; embedded?: boolean }) {
    const parentScenes = useEmbeddedScenes(), authoring = Boolean(props.session || embedded && parentScenes?.authoring);
    return <EmbeddedSceneScope owner={sceneOwner || props.session || props.document} session={props.session} authoring={authoring}><CanvasRenderHealth identity={props.session || props.document} onStatus={onStatus}><PageAssetProvider identity={props.assetIdentity}><PageDataProvider document={props.document} identity={props.assetIdentity} owner={props.session} session={props.session} actor={actor} eventsEnabled={eventsEnabled} savedDataMode={savedDataMode}>
        <PageInsightProvider identity={props.session}><CanvasContent {...props} />{runtimeOverlay}</PageInsightProvider>
    </PageDataProvider></PageAssetProvider></CanvasRenderHealth></EmbeddedSceneScope>;
}
