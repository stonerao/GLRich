import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { W3DViewer, type W3DViewerStatus, type W3DViewerHandle } from '@w3d/editor-w3d-react';
import { applyPreviewCamera, applyPreviewComponentVisibility, capturePreviewScene, focusPreviewComponent, inspectPreviewCamera,
    readPreviewComponentVisibility, readPreviewModelTargets, runPreviewModelAnimation, runPreviewTour } from '@w3d/editor-w3d-react/host';
import { record, type DataRecord } from '@w3d/screen-core';
import { Button, IconButton } from '@w3d/ui';
import { Focus } from 'lucide-react';
import { usePageAssetScope } from '../../../../../../api/assets/provider';
import { executePublicShareDataAccess } from '../../../../../../api/public-shares';
import { executeW3DDataAccess, fetchW3DDataAccess } from '../../../../../../api/w3d-data';
import { useRenderStatus } from '../../../../runtime/health';
import { useEmbeddedScenes, useScenePaused } from '../../../../w3d/scope';
import { projectSceneLayerVisibility } from '../../../../w3d/projection';
import { useLiveLayerCatalog, type SceneRuntime } from '../../../../w3d/live-layer-catalog';
import type { ScreenRendererProps } from '../../../../types';
import { usePageVariableContext, useComponentEvent, usePageControlContext } from '../../../../data/provider';
import { InlineSceneEditor } from '../../../../w3d/InlineEditor';
import { useEmbeddedIndustrial } from '../../../../w3d/industrial/useHost';
import { useSceneRuntimeCommands } from '../../../../w3d/commands';
import { sceneWrapperBackground } from '../../../../w3d/background';
import { embeddedProjectData } from '../../../../w3d/source-model';
import { useEmbeddedCliRuntime } from '../../../../w3d/cli-runtime';
import { useSubroutes } from '../../../../subroutes/Context';
import { sceneSubroutePageUids } from '../../../../subroutes/model';
import { useCliPreviewRuntime } from '../../../../../cli-runtime/preview';
import '@w3d/editor-w3d-react/style.css';
import './style.css';

function sceneEventVariants(payload: DataRecord) {
    return payload.trigger === 'w3dSelect' ? [payload, { ...payload, trigger: 'w3dSelectionChange' }] : [payload];
}

export function EmbeddedSceneRenderer(props: ScreenRendererProps) {
    const { component, editing } = props, option = component.option;
    const scenes = useEmbeddedScenes();
    const childUid = useSubroutes()?.child?.pageUid;
    const sceneRoutes = sceneSubroutePageUids(option);
    const [retained, setRetained] = useState<string>();
    // 打开室内子页时不启动被遮住的室外场景。已完成加载的场景继续沿用暂停与恢复流程。
    if (!editing && sceneRoutes.length && !sceneRoutes.includes(childUid) && retained !== component.id) return null;
    const inline = Boolean(
        editing && scenes?.session && option.editMode === true && option.readonly !== true && !option.projectSource
    );
    if ((scenes?.authoring ?? editing) && option.skipLoadInEditor === true && !inline) {
        return <div className="embedded-scene" data-scene-export-state="skipped" style={{
            background: sceneWrapperBackground(embeddedProjectData(component), option.backgroundColor),
            borderRadius: Number(option.borderRadius) || 0
        }}>
            <div className="embedded-scene-empty"><strong>编辑画布已跳过三维加载</strong></div>
        </div>;
    }
    return <LoadedEmbeddedScene {...props} inline={inline} retain={() => setRetained(component.id)} />;
}

function LoadedEmbeddedScene({ component, canvas, editing, interacting, inline, retain }: ScreenRendererProps & { inline: boolean; retain: () => void }) {
    const assets = usePageAssetScope(),
        scenes = useEmbeddedScenes(),
        paused = useScenePaused(component.id),
        option = component.option;
    const variables = usePageVariableContext();
    const control = usePageControlContext(), view = control?.session;
    const shareCode = control?.identity?.shareCode, shareToken = control?.identity?.shareToken || '';
    const executeDataAccess = useMemo(() => shareCode
        ? ({ accessCode, accessId, params, signal }: Parameters<typeof executeW3DDataAccess>[0]) =>
            executePublicShareDataAccess(shareCode, shareToken, { accessCode, accessId, params }, signal)
        : executeW3DDataAccess, [shareCode, shareToken]);
    const events = useComponentEvent(component);
    const industrial = useEmbeddedIndustrial(component, !paused && !inline);
    const source = industrial.projectData,
        hasScene = source !== null && typeof source === 'object';
    const layerSync = record(option.layerVisibilitySync), trackLayers = layerSync.enabled === true && Array.isArray(layerSync.items) && layerSync.items.length > 0;
    const viewer = useRef<W3DViewerHandle>(null), [runtime, setRuntime] = useState<SceneRuntime | null>(null);
    const live = useLiveLayerCatalog(runtime, source, viewer, Boolean(trackLayers && !paused && !inline && hasScene && assets), industrial.viewerKey);
    const projection = useMemo(
        () => projectSceneLayerVisibility(record(source), option.layerVisibilitySync, canvas?.displayLayer, live.entries),
        [source, option.layerVisibilitySync, canvas?.displayLayer, live.entries]
    );
    const modelCacheEnabled = Boolean(assets?.modelCacheEnabled && !editing && !scenes?.authoring);
    const project = useMemo(() => modelCacheEnabled ? { ...projection.project, scene: {
        ...record(projection.project.scene), indexedDB: { enabled: true, dbName: 'MoglPreviewModelCache', cacheTypes: ['model'] }
    } } : projection.project, [projection.project, modelCacheEnabled]);
    const visibilityFilter = trackLayers ? projection.filter : undefined;
    live.project.current = project;
    useSceneRuntimeCommands(component.id, project, events.enabled && !editing && !paused, option);
    const [status, setStatus] = useState<W3DViewerStatus>({ loading: true, error: '' });
    const frameIntervalMs = (scenes?.authoring ?? editing) && !interacting && !status.loading ? 3000 : 0;
    useEffect(() => {
        runtime?.getScene()?.setMinFrameInterval(frameIntervalMs);
    }, [runtime, frameIntervalMs]);
    const child = useSubroutes()?.child;
    const childUid = child?.pageUid ?? '', childCode = child?.pageCode ?? '', childName = child?.pageName ?? '';
    const sceneRoutes = sceneSubroutePageUids(option);
    const activeRoute = sceneRoutes.includes(childUid);
    const inactiveRoute = !editing && sceneRoutes.length > 0 && !activeRoute;
    useEffect(() => {
        const handle = viewer.current;
        if (!inactiveRoute || !runtime || inline || paused || status.loading || status.error
            || !handle?.isProjectReady(project) || handle.getRuntime() !== runtime || !handle.isRunning()) return;
        // 共享底图在子页面仅被 CSS 隐藏，保留已加载模型，停止后台渲染。
        handle.pause();
        return () => {
            if (handle.getRuntime() === runtime) handle.resume();
        };
    }, [inactiveRoute, runtime, inline, paused, status.loading, status.error, project]);
    const lastRoute = useRef<{ runtime: SceneRuntime; uid: string; code: string }>(null);
    useEffect(() => {
        if (editing || inline || paused || !events.enabled || !runtime || status.loading || status.error || !viewer.current?.isProjectReady(project)) return;
        const previous = lastRoute.current;
        if (previous?.runtime === runtime && previous.uid === childUid) return;
        lastRoute.current = { runtime, uid: childUid, code: childCode };
        if (activeRoute) runtime.getActions().dispatchSubrouteChange({
            pageUid: childUid, pageCode: childCode, pageName: childName,
            previousPageUid: previous?.uid ?? '', previousPageCode: previous?.code ?? ''
        });
    }, [activeRoute, childCode, childName, childUid, editing, events.enabled, inline, paused, project, runtime, status.error, status.loading]);
    const cli = useEmbeddedCliRuntime();
    const savedCliSource = cli?.sources.get(component.id);
    const matchesCliSource = useMemo(() => Boolean(savedCliSource && savedCliSource === JSON.stringify(source)), [savedCliSource, source]);
    const runtimeForPreview = () => {
        if (!runtime || !viewer.current?.isProjectReady(project) || viewer.current.getRuntime() !== runtime) {
            throw Error('内嵌三维场景已变化，请重新选择会话');
        }
        return runtime;
    };
    const cameraControls = useCliPreviewRuntime({
        projectId: cli?.projectId || '', actor: cli?.actor || '', releaseId: cli?.releaseId || '', pageUid: cli?.pageUid,
        sceneId: component.id, sceneName: component.chartConfig?.title || '内嵌三维', failed: Boolean(status.error),
        allowed: Boolean(cli?.container && !paused && !industrial.retained && !status.loading && !status.error && runtime && matchesCliSource),
        applyCamera: camera => applyPreviewCamera(runtimeForPreview(), camera),
        focusComponent: id => focusPreviewComponent(runtimeForPreview(), id),
        inspectCamera: () => inspectPreviewCamera(runtimeForPreview()),
        runTour: input => runPreviewTour(runtimeForPreview(), input),
        runModelAnimation: input => runPreviewModelAnimation(runtimeForPreview(), input),
        capture: signal => capturePreviewScene(runtimeForPreview(), signal),
        modelTargets: query => readPreviewModelTargets(runtimeForPreview(), query),
        setLayerVisibility: input => applyPreviewComponentVisibility(runtimeForPreview(), input),
        inspectLayerVisibility: id => readPreviewComponentVisibility(runtimeForPreview(), id),
    });
    useEffect(() => {
        if (!scenes || paused || inline || !hasScene || !assets) return;
        const fingerprint = JSON.stringify([option.projectData, option.projectSource]);
        const authored = !industrial.retained && JSON.stringify(source) === JSON.stringify(option.projectData);
        return scenes.registerReadiness(component.id, fingerprint, authored, project, () => viewer.current?.isProjectReady(project) === true, signal => {
            if (!viewer.current) return Promise.reject(Error('三维场景尚未挂载'));
            return viewer.current.whenProjectReady(project, signal);
        });
    }, [scenes, component.id, paused, inline, hasScene, assets, industrial.retained, source, option.projectData, option.projectSource, project]);
    useEffect(() => {
        scenes?.clearEventSamples(component.id);
    }, [scenes, component.id, project]);
    const reportStatus = hasScene && !paused && !inline && (editing || !sceneRoutes.length || activeRoute);
    useRenderStatus(reportStatus ? status.error : '', reportStatus && (!assets || status.loading));
    const interactive = (!editing || interacting === true) && !paused;
    if (inline && !paused) return <InlineSceneEditor component={component} parent={scenes!.session!} view={view} />;
    return (
        <div
            className="embedded-scene"
            data-w3d-label-scene={component.id}
            data-scene-export-state={paused ? 'paused' : !hasScene ? 'empty' : !assets || status.loading ? 'loading' : status.error ? 'error' : 'ready'}
            style={{
                background: sceneWrapperBackground(project, option.backgroundColor),
                borderRadius: Number(option.borderRadius) || 0
            }}
        >
            {cli?.container && cameraControls && createPortal(cameraControls, cli.container)}
            {paused ? (
                <div className="embedded-scene-empty">正在独立窗口中编辑场景</div>
            ) : !hasScene ? (
                <div className="embedded-scene-empty">
                    <strong>三维场景待配置</strong>
                    <span>选择已有三维项目，或编辑独立场景</span>
                </div>
            ) : assets ? (
                <W3DViewer
                    ref={viewer}
                    key={industrial.viewerKey}
                    projectData={project}
                    modelCacheEnabled={modelCacheEnabled}
                    assetUrlResolver={assets.resolver}
                    dracoDecoderPath={import.meta.env.BASE_URL + 'draco/'}
                    executeDataAccess={executeDataAccess}
                    fetchDataAccess={shareCode ? undefined : fetchW3DDataAccess}
                    sharedVariables={option.projectSource || industrial.retained ? undefined : variables.runtime}
                    visibilityFilter={visibilityFilter}
                    industrialMode="remote"
                    eventsEnabled={!editing && events.enabled}
                    cameraVideoHandler={(request) => scenes?.requestCameraVideo(component.id, request) === true}
                    onRuntimeEvent={(payload) => {
                        for (const event of sceneEventVariants(payload))
                            void events.emit(String(event.trigger || ''), event, { preservePayload: true });
                    }}
                    onRuntimeEventSample={(payload) => {
                        for (const event of sceneEventVariants(payload)) scenes?.captureEvent(component.id, event);
                    }}
                    interactive={interactive}
                    onStatus={(value) => {
                        setStatus(value);
                        industrial.viewerStatus(value);
                    }}
                    onReady={(readyRuntime) => { retain(); industrial.viewerReady(); live.refresh.current(readyRuntime); }}
                    onRuntime={(nextRuntime) => { scenes?.register(component.id, nextRuntime); setRuntime(nextRuntime); }}
                />
            ) : (
                <div className="embedded-scene-empty">准备场景资源…</div>
            )}
            {industrial.state.phase !== 'disabled' && (
                <div className="embedded-industrial-status" role="status" data-runtime-control>
                    <span>
                        {industrial.state.message ||
                            (industrial.state.mode === 'remote' ? '正式业务会话已连接' : '本地演示，不写入业务记录')}
                    </span>
                    {industrial.state.phase === 'error' && (
                        <Button size="sm" onClick={industrial.retry}>
                            重试业务连接
                        </Button>
                    )}
                    {industrial.retained && <span>正在使用历史会话保留的固定场景</span>}
                </div>
            )}
            {option.showToolbar === true && hasScene && !paused && (
                <div className="embedded-scene-toolbar">
                    <span>{String(option.headerTitle || '')}</span>
                    <IconButton
                        label="聚焦三维场景"
                        size="sm"
                        disabled={!interactive || status.loading || Boolean(status.error)}
                        onClick={() => scenes?.runtime(component.id)?.focus()}
                    >
                        <Focus size={14} />
                    </IconButton>
                </div>
            )}
        </div>
    );
}
