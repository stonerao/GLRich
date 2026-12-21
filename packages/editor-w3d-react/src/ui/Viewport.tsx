import { useEffect, useImperativeHandle, useRef, useState, useSyncExternalStore, type Ref } from 'react';
import { mountW3DScene, type W3DRuntime, type W3DRuntimeOptions } from '../runtime/scene.js';
import { createDocumentComponent, type Config, type W3DProject, type W3DSession } from '../core/index.js';
import { createDocumentReadiness } from './scene/readiness.js';
import { rendererContextKey, sceneBackgroundTransparent } from '../runtime/options.js';
import { observeSceneStatus, sameSceneLoadStatus, type SceneLoadStatus } from './scene/status.js';
import { SceneLoadingOverlay } from './scene/LoadingOverlay.js';
import { assetCommand } from './assets/use.js';
import { CameraVideoLayer } from './camera/Video.js';
import { InspectionVideoLayer } from './inspection/video/Layer.js';
import { BimQuery } from './bim/Query.js';
import { AlarmEffectsLayer } from './alarms/Effects.js';
import { EventErrorNotice } from './events/ErrorNotice.js';
import { commitTrafficTransform, deviceRows } from './traffic/devices/data.js';
import { TrafficTransformToolbar } from './traffic/devices/TransformToolbar.js';
import { ComponentTransformToolbar } from './transform/Toolbar.js';
import { commitComponentTransform } from './transform/commit.js';
import { transformableTypes, type ComponentTransformMode } from '../runtime/transform.js';
import { CanvasMenu } from './canvas/Menu.js';
import { CanvasStatus } from './canvas/Status.js';
import { FireDrillLayer } from './fire-drill/Panel.js';

export interface ViewportHandle {
    focus(id?: string): void;
    captureCamera(): Config | null;
    getRuntime(): W3DRuntime | null;
    whenDocumentReady(document: W3DProject, signal: AbortSignal): Promise<void>;
    pickPoint(onPick: (point: number[]) => void): () => void;
}
export function Viewport({ session, readOnly, ref, runtimeOptions, onRuntime, onOpenMesh }: { session: W3DSession; readOnly?: boolean; ref?: Ref<ViewportHandle>; runtimeOptions?: W3DRuntimeOptions; onRuntime?(runtime: W3DRuntime | null): void; onOpenMesh?(id: string): void }) {
    const snapshot = useSyncExternalStore(session.subscribe, session.getSnapshot), contextKey = rendererContextKey(snapshot.document.scene);
    const container = useRef<HTMLDivElement>(null);
    const runtimeRef = useRef<W3DRuntime | null>(null);
    const currentSession = useRef(session); currentSession.current = session;
    const [readiness] = useState(() => createDocumentReadiness(() => currentSession.current.getSnapshot().document));
    const currentOptions = useRef(runtimeOptions); currentOptions.current = runtimeOptions;
    const [videoRuntime, setVideoRuntime] = useState<W3DRuntime | null>(null);
    const [eventError, setEventError] = useState('');
    const [transformError, setTransformError] = useState('');
    const [transformMode, setTransformMode] = useState<ComponentTransformMode>('translate');
    const selected = snapshot.document.components.find(item => item.id === snapshot.selection);
    const trafficComponent = snapshot.document.components.find(item => item.id === snapshot.trafficSelection?.componentId);
    const trafficDevice = trafficComponent && deviceRows(trafficComponent.config).find(item => item.id === snapshot.trafficSelection?.deviceId);
    const [status, setStatus] = useState<SceneLoadStatus>({ loading: true, error: '' }), [attempt, retry] = useState(0), [dragging, setDragging] = useState(''), [dropError, setDropError] = useState('');
    const observer = useRef<ReturnType<typeof observeSceneStatus> | null>(null);
    const report = (next: SceneLoadStatus) => setStatus(previous => sameSceneLoadStatus(previous, next) ? previous : next);
    const assetUrlResolver = runtimeOptions?.assetUrlResolver;
    const dracoDecoderPath = runtimeOptions?.dracoDecoderPath;
    const sharedVariables = runtimeOptions?.sharedVariables;
    const industrialMode = runtimeOptions?.industrialMode;
    const executeDataAccess = runtimeOptions?.executeDataAccess, fetchDataAccess = runtimeOptions?.fetchDataAccess, alarmEvaluationEnabled = runtimeOptions?.alarmEvaluationEnabled;
    useImperativeHandle(ref, () => ({ focus: id => runtimeRef.current?.focus(id), captureCamera: () => runtimeRef.current?.getScene() ? runtimeRef.current.captureCamera() : null,
        getRuntime: () => runtimeRef.current,
        whenDocumentReady: readiness.wait,
        pickPoint: onPick => { if (!runtimeRef.current?.getScene()) throw new Error('场景尚未就绪'); return runtimeRef.current.pickPoint(onPick); } }), []);
    useEffect(() => {
        const element = container.current;
        if (!element) return;
        let active = true;
        setEventError('');
        setTransformError('');
        let lastDocument = session.getSnapshot().document;
        let monitor: ReturnType<typeof observeSceneStatus> | undefined;
        const runtime = mountW3DScene(element, lastDocument, { assetUrlResolver, dracoDecoderPath, sharedVariables, industrialMode, executeDataAccess, fetchDataAccess, alarmEvaluationEnabled, readOnly, onSelect: session.select,
            onCanvasSelect: session.setCanvasSubSelection,
            onTrafficSelect: session.selectTrafficDevice,
            onTrafficTransform: value => { commitTrafficTransform(session, value); setTransformError(''); },
            onComponentTransform: value => { commitComponentTransform(session, value); setTransformError(''); },
            onTransformError: message => { if (active) setTransformError(message); },
            eventsEnabled: currentOptions.current?.eventsEnabled, visibilityFilter: currentOptions.current?.visibilityFilter,
            onRuntimeEvent: payload => currentOptions.current?.onRuntimeEvent?.(payload), onRuntimeEventSample: payload => currentOptions.current?.onRuntimeEventSample?.(payload),
            onCameraChange: config => { const current = session.getSnapshot(); if (!current.applying && !current.agentExecuting) session.captureCamera(config); },
            onEventError: message => { if (active) { setEventError(message); currentOptions.current?.onEventError?.(message); } },
            onError: message => monitor?.externalError(message) });
        runtimeRef.current = runtime;
        runtime.setSelectedComponent(session.getSnapshot().selection, session.getSnapshot().trafficSelection?.deviceId);
        setVideoRuntime(runtime);
        onRuntime?.(runtime);
        monitor = observeSceneStatus(runtime, next => { readiness.report(lastDocument, next); report(next); });
        observer.current = monitor;
        const currentMonitor = monitor;
        currentMonitor.run(() => runtime.ready);
        const unsubscribe = session.subscribe(capture => {
            const { document: next, selection, trafficSelection } = session.getSnapshot();
            runtime.setSelectedComponent(selection, trafficSelection?.deviceId);
            if (next !== lastDocument) {
                const previous = lastDocument;
                lastDocument = next;
                if (capture?.previous === previous && capture.document === next && !currentMonitor.isFailed() && runtime.adoptCapturedCamera(previous, next, capture.config)) {
                    currentMonitor.reportCurrent();
                    return;
                }
                readiness.report(next, { loading: true, error: '' });
                if (currentMonitor.isFailed() || !runtime.getScene()) retry(value => value + 1);
                else currentMonitor.run(() => runtime.update(next));
            }
        });
        return () => { active = false; unsubscribe(); currentMonitor.dispose(); observer.current = null; runtime.dispose(); runtimeRef.current = null; setVideoRuntime(null); onRuntime?.(null); };
    }, [session, readOnly, assetUrlResolver, dracoDecoderPath, sharedVariables, industrialMode, executeDataAccess, fetchDataAccess, alarmEvaluationEnabled, contextKey, attempt, onRuntime]);
    useEffect(() => () => readiness.clear('三维画布已卸载'), [session, readiness]);
    useEffect(() => { runtimeRef.current?.setEventsEnabled(runtimeOptions?.eventsEnabled ?? readOnly === true); runtimeRef.current?.setVisibilityFilter(runtimeOptions?.visibilityFilter); }, [runtimeOptions?.eventsEnabled, runtimeOptions?.visibilityFilter, readOnly]);
    useEffect(() => { videoRuntime?.setComponentTransformMode(transformMode); }, [videoRuntime, transformMode]);
    return <div className={'w3dr-viewport' + (sceneBackgroundTransparent(snapshot.document.scene) ? ' is-transparent-background' : '')} tabIndex={readOnly ? undefined : 0} onPointerDownCapture={event => { if (!readOnly && event.target instanceof HTMLCanvasElement) event.currentTarget.focus({ preventScroll: true }); }} aria-label={readOnly ? '三维预览' : '三维场景'} aria-busy={status.loading} onDragOver={event => {
        if (readOnly || !event.dataTransfer.types.some(type => type === 'component-type' || type === 'asset-url')) return;
        event.preventDefault(); event.dataTransfer.dropEffect = 'copy'; setDragging(event.dataTransfer.getData('component-name') || '组件或资源');
    }} onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(''); }} onDrop={event => {
        if (readOnly || !event.dataTransfer.types.some(type => type === 'component-type' || type === 'asset-url')) return;
        event.preventDefault(); setDragging(''); setDropError('');
        try {
            const position = runtimeRef.current?.placement(event.clientX, event.clientY);
            if (!position) throw new Error('场景尚未就绪或放置位置不可用');
            if (!event.dataTransfer.getData('component-type')) {
                const category = event.dataTransfer.getData('asset-type');
                if (!['model', 'splat', 'geojson'].includes(category)) throw new Error('仅支持拖放模型、泼溅或 GeoJSON 资源到画布');
                session.execute(assetCommand({ id: event.dataTransfer.getData('asset-id'), name: '', url: event.dataTransfer.getData('asset-url'), category, type: event.dataTransfer.getData('asset-format') }, session.getSnapshot().document, position)); return;
            }
            const component = createDocumentComponent(event.dataTransfer.getData('component-type'), session.getSnapshot().document.components);
            component.config = { ...component.config, position }; session.execute({ type: 'add_component', component });
        } catch (reason) { setDropError(reason instanceof Error ? reason.message : '添加组件失败'); }
    }}>
        <div className="w3dr-scene" ref={container} />
        <BimQuery runtime={videoRuntime} session={session} />
        <AlarmEffectsLayer runtime={videoRuntime} />
        {runtimeOptions?.eventsEnabled !== false && <CameraVideoLayer session={session} runtime={videoRuntime} />}
        {runtimeOptions?.eventsEnabled !== false && <InspectionVideoLayer session={session} runtime={videoRuntime} />}
        <SceneLoadingOverlay status={status} scene={snapshot.document.scene} label="加载三维场景" retry={() => retry(value => value + 1)} retryModel={ref => observer.current?.retryModel(ref)} />
        {!readOnly && <><div className="w3dr-canvas-hint">拖动旋转 · 滚轮缩放 · Ctrl/⌘ + 点击选择 · 右键操作</div><CanvasMenu runtime={videoRuntime} session={session} openMesh={onOpenMesh} /></>}
        {!readOnly && videoRuntime && <CanvasStatus runtime={videoRuntime} snapshot={snapshot} status={status} />}
        {!readOnly && videoRuntime && trafficDevice && trafficComponent && !trafficComponent.locked && trafficComponent.visible && <TrafficTransformToolbar runtime={videoRuntime} name={String(trafficDevice.name || trafficDevice.id)} />}
        {!readOnly && videoRuntime && selected && transformableTypes.includes(selected.type) && <ComponentTransformToolbar mode={transformMode} disabled={selected.locked || !selected.visible || status.loading} onMode={setTransformMode} onCancel={() => { videoRuntime.cancelComponentTransform(); session.select(null); }} />}
        <EventErrorNotice message={transformError} onClose={() => setTransformError('')} />
        {dragging && <div className="w3dr-drop-hint"><strong>释放以添加</strong><span>{dragging}</span></div>}
        {dropError && <div role="alert" className="w3dr-drop-error">{dropError}</div>}
        <EventErrorNotice message={eventError} onClose={() => setEventError('')} />
        {!readOnly && <FireDrillLayer runtime={videoRuntime} components={snapshot.document.components} />}
    </div>;
}
