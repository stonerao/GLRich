import { useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from 'react';
import { asRecord, normalizeW3DProject, type Config, type W3DProject } from '../core/index.js';
import { mountW3DScene, type W3DRuntime, type W3DRuntimeOptions } from '../runtime/scene.js';
import type { VariableRuntime } from '@w3d/variables';
import { rendererContextKey, sceneBackgroundTransparent } from '../runtime/options.js';
import { observeSceneStatus, sameSceneLoadStatus, type SceneLoadStatus } from './scene/status.js';
import { SceneLoadingOverlay } from './scene/LoadingOverlay.js';
import { CameraVideoLayer, type CameraVideoOpenRequest } from './camera/Video.js';
import { InspectionVideoLayer } from './inspection/video/Layer.js';
import { useVideoSource } from './video/source.js';
import { BimQuery } from './bim/Query.js';
import { AlarmEffectsLayer } from './alarms/Effects.js';
import { EventErrorNotice } from './events/ErrorNotice.js';
import { createDocumentReadiness } from './scene/readiness.js';
import { executeRuntimeComponentCommand, listRuntimeComponents, type RuntimeComponentCommand } from '../host/runtime/components.js';
import { executeRuntimeVariableCommand, type RuntimeVariableCommand } from '../host/runtime/variables.js';
import { FireDrillLayer } from './fire-drill/Panel.js';

export interface W3DViewerHandle {
    refresh(): Promise<void>;
    loadProject(): Promise<void>;
    updateScene(projectData: Config, forceUpdate?: boolean): Promise<Config>;
    whenProjectReady(projectData: Config, signal: AbortSignal): Promise<void>;
    isProjectReady(projectData: Config): boolean;
    getRuntime(): W3DRuntime | null;
    getSceneInstance(): ReturnType<W3DRuntime['getScene']>;
    readonly sceneInstance: ReturnType<W3DRuntime['getScene']>;
    executeComponentCommand(command?: RuntimeComponentCommand, signal?: AbortSignal): Promise<Config>;
    executeVariableCommand(command: RuntimeVariableCommand): Config;
    listSceneComponents(): Config;
    pause(): boolean;
    resume(): boolean;
    isRunning(): boolean;
}

export interface W3DViewerStatus extends SceneLoadStatus {}
export interface W3DViewerProps {
    ref?: Ref<W3DViewerHandle>;
    projectData: Config;
    onReady?: (runtime: W3DRuntime) => void;
    onRuntime?: (runtime: W3DRuntime | null) => void;
    onStatus?: (status: W3DViewerStatus) => void;
    onEventError?: (message: string) => void;
    interactive?: boolean;
    assetUrlResolver?: unknown;
    dracoDecoderPath?: string;
    sharedVariables?: VariableRuntime;
    eventsEnabled?: boolean;
    // 仅发布宿主显式开启；草稿预览不因作者配置而读写持久模型缓存。
    modelCacheEnabled?: boolean;
    onRuntimeEvent?: (payload: Config) => void;
    onRuntimeEventSample?: (payload: Config) => void;
    visibilityFilter?: W3DRuntimeOptions['visibilityFilter'];
    industrialMode?: W3DRuntimeOptions['industrialMode'];
    executeDataAccess?: W3DRuntimeOptions['executeDataAccess'];
    fetchDataAccess?: W3DRuntimeOptions['fetchDataAccess'];
    cameraVideoHandler?: (request: CameraVideoOpenRequest) => boolean;
}

export function W3DViewer({ projectData, onReady, onRuntime, onStatus, onEventError, interactive = true, assetUrlResolver, dracoDecoderPath, sharedVariables, eventsEnabled = true, modelCacheEnabled = false, onRuntimeEvent, onRuntimeEventSample, visibilityFilter, industrialMode, executeDataAccess, fetchDataAccess, cameraVideoHandler, ref }: W3DViewerProps) {
    const normalized = useMemo(() => normalizeW3DProject(projectData), [projectData]);
    const normalizedSource = useRef(normalized); normalizedSource.current = normalized;
    const [override, setOverride] = useState<{ source: Config; document: W3DProject } | null>(null);
    const document = override?.source === projectData ? override.document : normalized;
    const source = useRef(projectData); source.current = projectData;
    const contextKey = rendererContextKey(asRecord(document.scene), modelCacheEnabled);
    const container = useRef<HTMLDivElement>(null), runtimeRef = useRef<W3DRuntime | null>(null);
    const [videoRuntime, setVideoRuntime] = useState<W3DRuntime | null>(null), videoSource = useVideoSource(document);
    const callbacks = useRef({ onReady, onRuntime, onStatus, onEventError, onRuntimeEvent, onRuntimeEventSample }); callbacks.current = { onReady, onRuntime, onStatus, onEventError, onRuntimeEvent, onRuntimeEventSample };
    const latest = useRef(document); latest.current = document;
    const paused = useRef(false), updates = useRef(0);
    const readiness = useMemo(() => createDocumentReadiness(() => latest.current), []);
    const commands = useMemo(() => ({ getSnapshot: () => ({ document: latest.current }) }), []);
    const interactiveRef = useRef(interactive); interactiveRef.current = interactive;
    const eventsRef = useRef(eventsEnabled); eventsRef.current = eventsEnabled;
    const eventSamplingEnabled = Boolean(onRuntimeEventSample);
    const applied = useRef<W3DProject | null>(null), readyDocument = useRef<W3DProject | null>(null), observer = useRef<ReturnType<typeof observeSceneStatus> | null>(null);
    const [attempt, retry] = useState(0);
    const [eventError, setEventError] = useState('');
    const [status, setStatus] = useState<W3DViewerStatus>({ loading: true, error: '' });
    const report = (next: W3DViewerStatus) => {
        readyDocument.current = !next.loading && !next.error ? applied.current : null;
        if (applied.current) readiness.report(applied.current, next);
        setStatus(current => sameSceneLoadStatus(current, next) ? current : next);
    };
    const syncControls = (runtime: W3DRuntime) => {
        runtime.setEventSamplingEnabled(interactiveRef.current && Boolean(callbacks.current.onRuntimeEventSample));
        runtime.setEventsEnabled(eventsRef.current);
        const controls = runtime.getScene()?.controls?.instance;
        if (controls) controls.enabled = interactiveRef.current && asRecord(asRecord(latest.current.scene).controls).enabled !== false;
        if (paused.current) runtime.getScene()?.pause();
    };
    const refresh = () => {
        if (!runtimeRef.current) return Promise.reject(new Error('三维预览尚未挂载或已卸载'));
        updates.current++;
        latest.current = normalizedSource.current; setOverride(null);
        readiness.report(latest.current, { loading: true, error: '' });
        retry(value => value + 1);
        return readiness.wait(latest.current, new AbortController().signal);
    };
    useImperativeHandle(ref, () => ({
        refresh, loadProject: refresh,
        async updateScene(input, forceUpdate = false) {
            const runtime = runtimeRef.current;
            if (!runtime?.getScene()) return { success: false, reason: 'scene_not_initialized' };
            const currentSource = source.current, sequence = ++updates.current, previous = latest.current, next = normalizeW3DProject(input);
            const updatedItems = Object.keys(next).filter(key => forceUpdate || JSON.stringify(previous[key]) !== JSON.stringify(next[key]));
            latest.current = next; applied.current = next; setOverride({ source: currentSource, document: next });
            // 暂停中的增量更新仍需真实首帧，完成后恢复当前暂停意图。
            if (paused.current) runtime.getScene()?.resume();
            const work = runtime.update(next, forceUpdate);
            observer.current?.run(() => work, () => { syncControls(runtime); callbacks.current.onReady?.(runtime); });
            try {
                await work;
                const targetCurrent = runtimeRef.current === runtime && source.current === currentSource && updates.current === sequence;
                return { success: targetCurrent, targetCurrent, ...(targetCurrent ? {} : { reason: 'scene_changed' }), updatedItems, forceUpdate, runtimeEffect: true, persisted: false };
            } catch (reason) { return { success: false, reason: 'scene_update_failed', message: reason instanceof Error ? reason.message : String(reason), persisted: false }; }
            finally { if (runtimeRef.current === runtime) syncControls(runtime); }
        },
        async whenProjectReady(projectData, signal) {
            if (source.current !== projectData) throw new Error('当前场景来源已变化');
            const expected = latest.current;
            await readiness.wait(expected, signal);
            if (source.current !== projectData || latest.current !== expected) throw new Error('当前场景来源已变化');
        },
        isProjectReady: projectData => source.current === projectData && latest.current === readyDocument.current,
        getRuntime: () => runtimeRef.current, getSceneInstance: () => runtimeRef.current?.getScene() ?? null,
        get sceneInstance() { return runtimeRef.current?.getScene() ?? null; },
        executeComponentCommand: (command, signal) => executeRuntimeComponentCommand(commands, () => runtimeRef.current, command, signal),
        executeVariableCommand: command => executeRuntimeVariableCommand(runtimeRef.current, command),
        listSceneComponents: () => listRuntimeComponents(commands, runtimeRef.current),
        pause() { paused.current = true; return runtimeRef.current?.getScene()?.pause() ?? false; },
        resume() { paused.current = false; return runtimeRef.current?.getScene()?.resume() ?? false; },
        isRunning: () => runtimeRef.current?.getScene()?.isRunning === true
    }));
    useEffect(() => () => readiness.clear('三维预览已卸载'), [readiness]);
    useEffect(() => {
        if (paused.current && status.error) runtimeRef.current?.getScene()?.pause();
        callbacks.current.onStatus?.(status);
    }, [status]);
    useEffect(() => {
        if (!container.current) return;
        let active = true;
        setEventError('');
        let monitor: ReturnType<typeof observeSceneStatus> | undefined;
        applied.current = latest.current;
        const runtime = mountW3DScene(container.current, latest.current, {
            readOnly: true, modelCacheEnabled, assetUrlResolver, dracoDecoderPath, sharedVariables, visibilityFilter, industrialMode, executeDataAccess, fetchDataAccess,
            eventsEnabled: eventsRef.current, onRuntimeEvent: payload => callbacks.current.onRuntimeEvent?.(payload), onRuntimeEventSample: payload => callbacks.current.onRuntimeEventSample?.(payload),
            onEventError: message => { if (active) { setEventError(message); callbacks.current.onEventError?.(message); } },
            onError: message => monitor?.externalError(message)
        });
        runtimeRef.current = runtime; setVideoRuntime(runtime); callbacks.current.onRuntime?.(runtime);
        monitor = observeSceneStatus(runtime, report); observer.current = monitor;
        const currentMonitor = monitor;
        currentMonitor.run(() => runtime.ready, () => { syncControls(runtime); callbacks.current.onReady?.(runtime); });
        return () => { active = false; currentMonitor.dispose(); observer.current = null; callbacks.current.onRuntime?.(null); runtime.dispose(); runtimeRef.current = null; setVideoRuntime(null); applied.current = null; readyDocument.current = null; };
    }, [assetUrlResolver, dracoDecoderPath, sharedVariables, industrialMode, executeDataAccess, fetchDataAccess, contextKey, attempt]);
    useEffect(() => {
        const runtime = runtimeRef.current;
        if (!runtime || applied.current === document) return;
        applied.current = document;
        if (observer.current?.isFailed() || !runtime.getScene()) retry(value => value + 1);
        else observer.current?.run(() => runtime.update(document), () => { syncControls(runtime); callbacks.current.onReady?.(runtime); });
    }, [document]);
    useEffect(() => { if (runtimeRef.current) syncControls(runtimeRef.current); }, [interactive, eventsEnabled, eventSamplingEnabled]);
    useEffect(() => { runtimeRef.current?.setVisibilityFilter(visibilityFilter); }, [visibilityFilter]);
    return <div className={'w3dr-viewport' + (sceneBackgroundTransparent(asRecord(document.scene)) ? ' is-transparent-background' : '')} aria-busy={status.loading}><div className="w3dr-scene" ref={container} />
        <BimQuery runtime={videoRuntime} />
        <FireDrillLayer runtime={videoRuntime} components={document.components} preview />
        <AlarmEffectsLayer runtime={videoRuntime} />
        {eventsEnabled && <><CameraVideoLayer session={videoSource} runtime={videoRuntime} onVideoRequest={cameraVideoHandler} /><InspectionVideoLayer session={videoSource} runtime={videoRuntime} /></>}
        <SceneLoadingOverlay status={status} scene={asRecord(document.scene)} label="加载三维预览" retry={() => retry(value => value + 1)} retryModel={ref => {
            if (paused.current) runtimeRef.current?.getScene()?.resume();
            observer.current?.retryModel(ref);
        }} />
        <EventErrorNotice message={eventError} onClose={() => setEventError('')} /></div>;
}
