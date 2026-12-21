import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Button } from '@w3d/ui';
import { cliRuntimeAnalysisComponentTypeSchema } from '@w3d/contracts/schemas';
import type { CliRuntimeCamera, CliRuntimeCameraFocusResult, CliRuntimeCameraInspectResult, CliRuntimeLayerResult, CliRuntimeLayerVisibility,
    CliRuntimeAnimationAction, CliRuntimeAnimationResult, CliRuntimeModelTargetQuery, CliRuntimeModelTargetResult,
    CliRuntimePageControlAction, CliRuntimePageControlResult, CliRuntimePageControlType,
    CliRuntimeTarget, CliRuntimeTourAction, CliRuntimeTourResult, CliRuntimeVariableAction, CliRuntimeVariableResult } from '@w3d/contracts/schemas';
import type { VariableDefinition } from '@w3d/variables';
import { ApiError, readToken, requestData } from '../../api/client';
import './style.css';

type Command = {
    operationId: string; from: CliRuntimeTarget; target: CliRuntimeTarget;
    action: 'preview.navigate' | 'w3d.camera.apply-view' | 'w3d.camera.focus-component' | 'w3d.camera.inspect' | 'preview.capture' | 'w3d.model.targets' |
        'preview.layer.set-visible' | 'w3d.component.set-visible' | 'preview.layer.inspect' | 'w3d.component.inspect' | CliRuntimeTourAction['type'] |
        CliRuntimeAnimationAction['type'] | CliRuntimeVariableAction['type'] | CliRuntimePageControlAction['type'];
    cameraView?: { id: string; name: string; camera: CliRuntimeCamera };
    focusComponentId?: string;
    modelTargetQuery?: CliRuntimeModelTargetQuery;
    layerVisibility?: CliRuntimeLayerVisibility;
    inspectComponentId?: string;
    tourAction?: CliRuntimeTourAction;
    animationAction?: CliRuntimeAnimationAction;
    variableAction?: CliRuntimeVariableAction;
    variableTarget?: Pick<VariableDefinition, 'id' | 'type' | 'ref'>;
    pageControlAction?: CliRuntimePageControlAction;
    pageControlType?: CliRuntimePageControlType;
    captureId?: string;
};
type Session = {
    sessionId: string; proof: string; projectId: string; releaseId: string; sceneId?: string; pageUid?: string; actor: string;
    allowCapture: boolean; allowModelTargets: boolean; allowLayerControl: boolean; allowCameraFocus: boolean; allowVisibilityRead: boolean;
    allowCameraRead: boolean; allowCameraTours: boolean; allowModelAnimations: boolean; allowPageVariables: boolean; allowPageControls: boolean;
    allowAnalysisControls: boolean;
};
type Poll = { awaitingOperationId?: string; command?: { receipt: Command; remainingMs: number } };
type Preview = {
    projectId: string; actor: string; releaseId: string; pageUid?: string; allowed: boolean; failed: boolean;
    sceneId?: string;
    sceneName?: string;
    navigate?: (pageUid: string) => void;
    applyCamera?: (camera: CliRuntimeCamera) => CliRuntimeCamera;
    focusComponent?: (componentId: string) => CliRuntimeCameraFocusResult;
    inspectCamera?: () => CliRuntimeCameraInspectResult;
    runTour?: (input: CliRuntimeTourAction) => CliRuntimeTourResult;
    runModelAnimation?: (input: CliRuntimeAnimationAction) => CliRuntimeAnimationResult;
    runPageVariable?: (input: CliRuntimeVariableAction, target: NonNullable<Command['variableTarget']>) => CliRuntimeVariableResult;
    runPageControl?: (input: CliRuntimePageControlAction, type: CliRuntimePageControlType, signal: AbortSignal) => CliRuntimePageControlResult | Promise<CliRuntimePageControlResult>;
    capture?: (signal: AbortSignal) => Promise<Blob>;
    modelTargets?: (query: CliRuntimeModelTargetQuery) => CliRuntimeModelTargetResult;
    setLayerVisibility?: (input: CliRuntimeLayerVisibility) => CliRuntimeLayerResult;
    inspectLayerVisibility?: (componentId: string) => CliRuntimeLayerResult;
};

const sessionPath = (projectId: string) => '/project/' + encodeURIComponent(projectId) + '/cli-runtime/sessions';
const endpoint = (session: Session, action: string) => sessionPath(session.projectId) + '/' + encodeURIComponent(session.sessionId) + '/' + action;
const matches = (view: Preview, target: CliRuntimeTarget) => view.releaseId === target.releaseId &&
    view.pageUid === ('pageUid' in target ? target.pageUid : undefined) && view.sceneId === ('sceneId' in target ? target.sceneId : undefined);
const sameOwner = (view: Preview, session: Session) => view.projectId === session.projectId && view.releaseId === session.releaseId && view.actor === session.actor &&
    view.sceneId === session.sceneId && (!view.sceneId || view.pageUid === session.pageUid) && readToken() === session.actor;

function targetOf({ releaseId, pageUid, sceneId }: Preview): CliRuntimeTarget | undefined {
    if (pageUid) return sceneId ? { releaseId, pageUid, sceneId } : { releaseId, pageUid };
    if (sceneId === 'standalone') return { releaseId, sceneId };
}

function close(session: Session) {
    void fetch('/api' + endpoint(session, 'close'), {
        method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + session.actor },
        body: JSON.stringify({ proof: session.proof }),
    }).catch(() => undefined);
}

function message(error: unknown) {
    if (error instanceof ApiError && typeof error.body.error === 'object' && error.body.error && 'message' in error.body.error) {
        return String(error.body.error.message);
    }
    if (error instanceof Error && !(error instanceof ApiError)) return error.message;
    return '无法连接预览控制服务';
}

async function uploadCapture(session: Session, captureId: string, target: CliRuntimeTarget, image: Blob, signal: AbortSignal, isCurrent: () => boolean) {
    const form = new FormData();
    form.set('metadata', JSON.stringify({ proof: session.proof, target, capturedAt: new Date().toISOString() }));
    form.set('file', image, 'preview.png');
    const send = () => requestData(endpoint(session, 'captures/' + encodeURIComponent(captureId)), { method: 'POST', data: form, signal, timeout: 15000 });
    try { await send(); }
    catch (reason) {
        if (signal.aborted || !isCurrent() || !(reason instanceof ApiError) || reason.status > 0 && reason.status < 500) throw reason;
        await send();
    }
}

export function useCliPreviewRuntime(view: Preview) {
    const current = useRef(view);
    const mounting = useRef(true);
    const [session, setSession] = useState<Session | null>(null);
    const [starting, setStarting] = useState(false);
    const [error, setError] = useState('');
    const [cameraStatus, setCameraStatus] = useState('');
    const [allowCapture, setAllowCapture] = useState(false);
    const [allowModelTargets, setAllowModelTargets] = useState(false);
    const [allowLayerControl, setAllowLayerControl] = useState(false);
    const [allowCameraFocus, setAllowCameraFocus] = useState(false);
    const [allowCameraRead, setAllowCameraRead] = useState(false);
    const [allowCameraTours, setAllowCameraTours] = useState(false);
    const [allowModelAnimations, setAllowModelAnimations] = useState(false);
    const [allowPageVariables, setAllowPageVariables] = useState(false);
    const [allowPageControls, setAllowPageControls] = useState(false);
    const [allowAnalysisControls, setAllowAnalysisControls] = useState(false);
    const [allowVisibilityRead, setAllowVisibilityRead] = useState(false);
    const [captureFinished, setCaptureFinished] = useState(false);
    useLayoutEffect(() => { current.current = view; });
    useLayoutEffect(() => {
        mounting.current = true;
        return () => { mounting.current = false; };
    }, []);

    useEffect(() => {
        if (session && (view.failed || !sameOwner(view, session) || (targetOf(view) && !view.allowed))) setSession(null);
    }, [session, view]);

    useLayoutEffect(() => {
        if (!session) return;
        const controller = new AbortController();
        const stop = () => {
            if (controller.signal.aborted) return;
            controller.abort();
            close(session);
        };
        const pageHide = () => { stop(); setSession(null); };
        let timer: number;
        let applied: { command: Command; camera?: CliRuntimeCamera } | undefined;
        let cameraFocus: { command: Command; componentId: string; result: CliRuntimeCameraFocusResult } | undefined;
        let cameraInspect: { command: Command; result: CliRuntimeCameraInspectResult } | undefined;
        let cameraTour: { command: Command; componentId: string; result: CliRuntimeTourResult } | undefined;
        let modelAnimation: { command: Command; componentId: string; result: CliRuntimeAnimationResult } | undefined;
        let pageVariable: { command: Command; variableId: string; result: CliRuntimeVariableResult } | undefined;
        let pageControl: { operationId: string; pageUid: string; componentId: string; result: CliRuntimePageControlResult } | undefined;
        let modelTargets: { command: Command; componentId: string; result: CliRuntimeModelTargetResult } | undefined;
        let layerVisibility: { command: Command; componentId: string; result: CliRuntimeLayerResult } | undefined;
        let failedCapture: Command | undefined;
        const poll = async () => {
            const before = current.current;
            if (before.failed || !sameOwner(before, session)) { setSession(null); return; }
            const target = targetOf(before);
            if (!target) { timer = window.setTimeout(() => void poll(), 500); return; }
            const started = performance.now();
            try {
                const confirmed = applied && matches(before, applied.command.target) ? applied : undefined;
                const focused = cameraFocus && matches(before, cameraFocus.command.target) ? cameraFocus : undefined;
                const camera = cameraInspect && matches(before, cameraInspect.command.target) ? cameraInspect : undefined;
                const tour = cameraTour && matches(before, cameraTour.command.target) ? cameraTour : undefined;
                const animation = modelAnimation && matches(before, modelAnimation.command.target) ? modelAnimation : undefined;
                const variable = pageVariable && matches(before, pageVariable.command.target) ? pageVariable : undefined;
                const queried = modelTargets && matches(before, modelTargets.command.target) ? modelTargets : undefined;
                const layer = layerVisibility && matches(before, layerVisibility.command.target) ? layerVisibility : undefined;
                const result = await requestData<Poll>(endpoint(session, 'poll'), {
                    method: 'POST', signal: controller.signal, timeout: 5000,
                    data: { proof: session.proof, target, appliedOperationId: confirmed?.command.operationId, appliedCamera: confirmed?.camera,
                        cameraFocus: focused ? { operationId: focused.command.operationId, componentId: focused.componentId, result: focused.result } : undefined,
                        cameraInspect: camera ? { operationId: camera.command.operationId, result: camera.result } : undefined,
                        cameraTour: tour ? { operationId: tour.command.operationId, componentId: tour.componentId, result: tour.result } : undefined,
                        modelAnimation: animation ? { operationId: animation.command.operationId, componentId: animation.componentId, result: animation.result } : undefined,
                        pageVariable: variable ? { operationId: variable.command.operationId, variableId: variable.variableId, result: variable.result } : undefined,
                        pageControl,
                        modelTargets: queried ? { operationId: queried.command.operationId, componentId: queried.componentId, result: queried.result } : undefined,
                        layerVisibility: layer ? { operationId: layer.command.operationId, componentId: layer.componentId, result: layer.result } : undefined,
                        captureFailedOperationId: failedCapture && matches(before, failedCapture.target) ? failedCapture.operationId : undefined },
                });
                if (controller.signal.aborted) return;
                const latest = current.current;
                if (latest.failed || !sameOwner(latest, session)) { setSession(null); return; }
                if (applied && applied.command.operationId !== result.awaitingOperationId) applied = undefined;
                if (cameraFocus && cameraFocus.command.operationId !== result.awaitingOperationId) cameraFocus = undefined;
                if (cameraInspect && cameraInspect.command.operationId !== result.awaitingOperationId) cameraInspect = undefined;
                if (cameraTour && cameraTour.command.operationId !== result.awaitingOperationId) cameraTour = undefined;
                if (modelAnimation && modelAnimation.command.operationId !== result.awaitingOperationId) modelAnimation = undefined;
                if (pageVariable && pageVariable.command.operationId !== result.awaitingOperationId) pageVariable = undefined;
                if (pageControl && pageControl.operationId !== result.awaitingOperationId) pageControl = undefined;
                if (modelTargets && modelTargets.command.operationId !== result.awaitingOperationId) modelTargets = undefined;
                if (layerVisibility && layerVisibility.command.operationId !== result.awaitingOperationId) layerVisibility = undefined;
                if (failedCapture && failedCapture.operationId !== result.awaitingOperationId) failedCapture = undefined;
                setError('');
                const queued = result.command;
                if (queued && latest.allowed && matches(latest, queued.receipt.from) && performance.now() - started < queued.remainingMs) {
                    const command = queued.receipt;
                    if (command.action === 'preview.navigate' && latest.navigate && 'pageUid' in command.target) {
                        applied = { command };
                        latest.navigate(command.target.pageUid);
                    } else if (command.cameraView && latest.applyCamera) {
                        applied = { command, camera: latest.applyCamera(command.cameraView.camera) };
                        setCameraStatus('已应用视角 ' + command.cameraView.name);
                    } else if (command.action === 'w3d.camera.focus-component' && command.focusComponentId && session.allowCameraFocus && latest.focusComponent) {
                        const componentId = command.focusComponentId;
                        let result: CliRuntimeCameraFocusResult;
                        try { result = latest.focusComponent(componentId); }
                        catch { result = { ok: false }; }
                        cameraFocus = { command, componentId, result };
                        setCameraStatus(result.ok ? '已聚焦组件' : '组件暂无法聚焦');
                    } else if (command.action === 'w3d.camera.inspect' && session.allowCameraRead && latest.inspectCamera) {
                        let result: CliRuntimeCameraInspectResult;
                        try { result = latest.inspectCamera(); }
                        catch { result = { ok: false }; }
                        cameraInspect = { command, result };
                    } else if (command.tourAction?.type === command.action && session.allowCameraTours && latest.runTour) {
                        let result: CliRuntimeTourResult;
                        try { result = latest.runTour(command.tourAction); }
                        catch { result = { ok: false, reason: 'unavailable' }; }
                        cameraTour = { command, componentId: command.tourAction.componentId, result };
                    } else if (command.animationAction?.type === command.action && session.allowModelAnimations && latest.runModelAnimation) {
                        const animationAction = command.animationAction;
                        let result: CliRuntimeAnimationResult;
                        try { result = latest.runModelAnimation(animationAction); }
                        catch { result = { ok: false, reason: 'unavailable' }; }
                        modelAnimation = { command, componentId: animationAction.componentId, result };
                    } else if (command.variableAction?.type === command.action && command.variableTarget && session.allowPageVariables && latest.runPageVariable) {
                        const action = command.variableAction;
                        let result: CliRuntimeVariableResult;
                        try { result = latest.runPageVariable(action, command.variableTarget); }
                        catch { result = { ok: false, reason: action.type === 'preview.variable.set' ? 'unconfirmed' : 'unavailable' }; }
                        pageVariable = { command, variableId: action.variableId, result };
                    } else if (command.pageControlAction?.type === command.action && command.pageControlType && latest.runPageControl && 'pageUid' in command.from &&
                        (cliRuntimeAnalysisComponentTypeSchema.safeParse(command.pageControlType).success ? session.allowAnalysisControls : session.allowPageControls)) {
                        const action = command.pageControlAction;
                        let result: CliRuntimePageControlResult;
                        const remaining = Math.min(6500, queued.remainingMs - (performance.now() - started) - 1000);
                        const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(Math.max(1, Math.floor(remaining)))]);
                        try { result = await latest.runPageControl(action, command.pageControlType, signal); }
                        catch { result = { ok: false, reason: action.type === 'preview.control.act' ? 'unconfirmed' : 'unavailable' }; }
                        if (!matches(current.current, command.from) && action.type === 'preview.control.act') result = { ok: false, reason: 'unconfirmed' };
                        pageControl = { operationId: command.operationId, pageUid: command.from.pageUid, componentId: action.componentId, result };
                    } else if (command.action === 'w3d.model.targets' && command.modelTargetQuery && session.allowModelTargets && latest.modelTargets) {
                        const query = command.modelTargetQuery;
                        let result: CliRuntimeModelTargetResult;
                        try { result = latest.modelTargets(query); }
                        catch { result = { ok: false }; }
                        modelTargets = { command, componentId: query.componentId, result };
                    } else if ((command.action === 'preview.layer.inspect' || command.action === 'w3d.component.inspect') &&
                        command.inspectComponentId && session.allowVisibilityRead && latest.inspectLayerVisibility) {
                        const componentId = command.inspectComponentId;
                        let result: CliRuntimeLayerResult;
                        try { result = latest.inspectLayerVisibility(componentId); }
                        catch { result = { ok: false }; }
                        layerVisibility = { command, componentId, result };
                    } else if ((command.action === 'preview.layer.set-visible' || command.action === 'w3d.component.set-visible') &&
                        command.layerVisibility && session.allowLayerControl && latest.setLayerVisibility) {
                        const input = command.layerVisibility;
                        let result: CliRuntimeLayerResult;
                        try { result = latest.setLayerVisibility(input); }
                        catch { result = { ok: false }; }
                        layerVisibility = { command, componentId: input.componentId, result };
                    } else if (command.action === 'preview.capture' && command.captureId && session.allowCapture && latest.capture) {
                        const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(Math.max(1, Math.floor(queued.remainingMs - (performance.now() - started))))]);
                        const isCurrent = () => current.current.allowed && sameOwner(current.current, session) && matches(current.current, command.target);
                        setCaptureFinished(false);
                        try {
                            const image = await latest.capture(signal);
                            signal.throwIfAborted();
                            if (!isCurrent()) throw Error('截图期间预览目标已变化');
                            if (image.size > 8 * 1024 * 1024) throw Error('截图超过 8 MiB');
                            await uploadCapture(session, command.captureId, command.target, image, signal, isCurrent);
                            if (!controller.signal.aborted && isCurrent()) setCaptureFinished(true);
                        } catch (reason) {
                            if (controller.signal.aborted) return;
                            failedCapture = command;
                            setError(message(reason));
                        }
                    }
                }
            } catch (reason) {
                if (controller.signal.aborted) return;
                setError(message(reason));
                if (reason instanceof ApiError && [400, 401, 403, 404, 409].includes(reason.status)) { setSession(null); return; }
            }
            timer = window.setTimeout(() => void poll(), 2000);
        };
        window.addEventListener('pagehide', pageHide);
        void poll();
        return () => {
            clearTimeout(timer);
            window.removeEventListener('pagehide', pageHide);
            stop();
        };
    }, [session]);

    async function start() {
        const target = targetOf(view);
        if (!view.allowed || !target || view.actor !== readToken()) return;
        setStarting(true);
        setError('');
        setCameraStatus('');
        setCaptureFinished(false);
        try {
            const captureConsent = Boolean(view.capture && allowCapture);
            const modelTargetsConsent = Boolean(view.modelTargets && allowModelTargets);
            const layerControlConsent = Boolean(view.setLayerVisibility && allowLayerControl);
            const cameraFocusConsent = Boolean(view.focusComponent && allowCameraFocus);
            const cameraReadConsent = Boolean(view.inspectCamera && allowCameraRead);
            const cameraToursConsent = Boolean(view.runTour && allowCameraTours);
            const animationConsent = Boolean(view.runModelAnimation && allowModelAnimations);
            const variableConsent = Boolean(view.runPageVariable && allowPageVariables);
            const controlConsent = Boolean(view.runPageControl && allowPageControls);
            const analysisConsent = Boolean(view.runPageControl && allowAnalysisControls);
            const visibilityReadConsent = Boolean(view.inspectLayerVisibility && allowVisibilityRead);
            const opened = await requestData<Pick<Session, 'sessionId' | 'proof'>>(sessionPath(view.projectId), {
                method: 'POST', data: { ...target, ...(captureConsent ? { allowCapture: true } : {}), ...(modelTargetsConsent ? { allowModelTargets: true } : {}),
                    ...(layerControlConsent ? { allowLayerControl: true } : {}), ...(cameraFocusConsent ? { allowCameraFocus: true } : {}),
                    ...(visibilityReadConsent ? { allowVisibilityRead: true } : {}), ...(cameraReadConsent ? { allowCameraRead: true } : {}),
                    ...(cameraToursConsent ? { allowCameraTours: true } : {}), ...(animationConsent ? { allowModelAnimations: true } : {}),
                    ...(variableConsent ? { allowPageVariables: true } : {}), ...(controlConsent ? { allowPageControls: true } : {}),
                    ...(analysisConsent ? { allowAnalysisControls: true } : {}) },
            });
            const next = { ...opened, actor: view.actor, releaseId: view.releaseId, projectId: view.projectId, sceneId: view.sceneId,
                pageUid: view.pageUid, allowCapture: captureConsent, allowModelTargets: modelTargetsConsent, allowLayerControl: layerControlConsent,
                allowCameraFocus: cameraFocusConsent, allowVisibilityRead: visibilityReadConsent, allowCameraRead: cameraReadConsent,
                allowCameraTours: cameraToursConsent, allowModelAnimations: animationConsent, allowPageVariables: variableConsent, allowPageControls: controlConsent,
                allowAnalysisControls: analysisConsent };
            if (mounting.current && sameOwner(current.current, next) && current.current.allowed) setSession(next);
            else close(next);
        } catch (reason) {
            if (mounting.current) setError(message(reason));
        } finally {
            if (mounting.current) setStarting(false);
        }
    }

    if (!view.allowed) return null;
    const visibilityLabel = view.sceneId ? '组件' : '图层';
    return <div className={view.sceneId ? 'cli-w3d-runtime' : 'screen-cli-runtime'}>
        {session ? <>
            <span role="status">{view.sceneId ? (view.sceneName || '三维预览') + ' · ' + (cameraStatus || '已允许 Agent 控制') : '本标签页已允许 Agent 切页'}</span>
            <code title="预览会话 ID">{session.sessionId}</code>
            {session.allowCapture && <span role="status">{captureFinished ? '截图已保存' : '已允许截图'}</span>}
            {session.allowModelTargets && <span role="status">已允许读取模型目标</span>}
            {session.allowLayerControl && <span role="status">已允许{visibilityLabel}显隐</span>}
            {session.allowCameraFocus && <span role="status">已允许聚焦组件</span>}
            {session.allowCameraRead && <span role="status">已允许读取当前相机</span>}
            {session.allowCameraTours && <span role="status">已允许控制定点漫游</span>}
            {session.allowModelAnimations && <span role="status">已允许控制模型动画</span>}
            {session.allowPageVariables && <span role="status">已允许读写页面变量</span>}
            {session.allowPageControls && <span role="status">已允许操作二维控件</span>}
            {session.allowAnalysisControls && <span role="status">已允许操作分析查询</span>}
            {session.allowVisibilityRead && <span role="status">已允许读取{visibilityLabel}显隐</span>}
            <Button size="sm" onClick={() => { setError(''); setAllowCapture(false); setAllowModelTargets(false); setAllowLayerControl(false); setAllowCameraFocus(false); setAllowVisibilityRead(false); setAllowCameraRead(false); setAllowCameraTours(false); setAllowModelAnimations(false); setAllowPageVariables(false); setAllowPageControls(false); setAllowAnalysisControls(false); setSession(null); }}>停止控制</Button>
        </> : <>
            {view.capture && <label><input type="checkbox" checked={allowCapture} disabled={starting} onChange={event => setAllowCapture(event.target.checked)} /> 允许本会话截图</label>}
            {view.modelTargets && <label><input type="checkbox" checked={allowModelTargets} disabled={starting} onChange={event => setAllowModelTargets(event.target.checked)} /> 允许读取模型目标</label>}
            {view.setLayerVisibility && <label><input type="checkbox" checked={allowLayerControl} disabled={starting} onChange={event => setAllowLayerControl(event.target.checked)} /> 允许控制{visibilityLabel}显隐</label>}
            {view.inspectLayerVisibility && <label><input type="checkbox" checked={allowVisibilityRead} disabled={starting} onChange={event => setAllowVisibilityRead(event.target.checked)} /> 允许读取{visibilityLabel}显隐</label>}
            {view.focusComponent && <label><input type="checkbox" checked={allowCameraFocus} disabled={starting} onChange={event => setAllowCameraFocus(event.target.checked)} /> 允许聚焦组件</label>}
            {view.inspectCamera && <label><input type="checkbox" checked={allowCameraRead} disabled={starting} onChange={event => setAllowCameraRead(event.target.checked)} /> 允许读取当前相机</label>}
            {view.runTour && <label><input type="checkbox" checked={allowCameraTours} disabled={starting} onChange={event => setAllowCameraTours(event.target.checked)} /> 允许控制定点漫游</label>}
            {view.runModelAnimation && <label><input type="checkbox" checked={allowModelAnimations} disabled={starting} onChange={event => setAllowModelAnimations(event.target.checked)} /> 允许控制模型动画</label>}
            {view.runPageVariable && <label><input type="checkbox" checked={allowPageVariables} disabled={starting} onChange={event => setAllowPageVariables(event.target.checked)} /> 允许读取和更改预览中的页面变量</label>}
            {view.runPageControl && <label><input type="checkbox" checked={allowPageControls} disabled={starting} onChange={event => setAllowPageControls(event.target.checked)} /> 允许操作二维控件并触发事件</label>}
            {view.runPageControl && <label><input type="checkbox" checked={allowAnalysisControls} disabled={starting} onChange={event => setAllowAnalysisControls(event.target.checked)} /> 允许操作分析查询并读取当前页记录键</label>}
            <Button size="sm" disabled={starting} onClick={() => void start()}>{starting ? '正在开启…' : view.sceneId ? '允许 Agent 控制三维预览' + (view.sceneName ? ' · ' + view.sceneName : '') : '允许 Agent 切页'}</Button>
        </>}
        {error && <span role="alert">{error}</span>}
    </div>;
}
