import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { walkComponents, type ScreenDocument } from '@w3d/screen-core';
import { usePageControlContext } from '../../data/provider';
import { useEmbeddedScenes } from '../../w3d/scope';
import { useControlClock, usePageVisibility } from '../../controls/clock';
import { readCameraSources, type CameraSource } from './source';

const noSubscribe = () => () => {}, zero = () => 0;
const emptySources: CameraSource[] = [];
export function resolveSceneTarget(document: ScreenDocument | undefined, ref: string) {
    const scenes = document ? [...walkComponents(document.componentList)].filter(item => (item.key || item.chartConfig?.key) === 'W3DEditor') : [];
    const matches = ref.trim() ? scenes.filter(item => item.id === ref || item.chartConfig?.title === ref) : scenes;
    const target = matches.length === 1 ? matches[0] : null;
    return { target, message: !target ? scenes.length > 1 || matches.length > 1 ? '存在多个场景，请明确指定' : '等待三维场景' : '' };
}
export function useVideoScene(ref: string) {
    const embedded = useEmbeddedScenes(), context = usePageControlContext();
    useSyncExternalStore(embedded?.subscribe || noSubscribe, embedded?.getSnapshot || zero, zero);
    const { target, message } = resolveSceneTarget(context ? context.scope.events.project(context.document) : undefined, ref);
    const business = target ? embedded?.industrial(target.id)?.getStatus() : undefined, businessKey = business ? JSON.stringify([business.phase, business.mode, business.sessionId]) : '';
    return { target, businessKey, runtime: target ? embedded?.runtime(target.id) : undefined, message };
}
export function useVideoSceneReadiness(scene: ReturnType<typeof useVideoScene>) {
    const embedded = useEmbeddedScenes(), target = scene.target;
    const fingerprint = useMemo(() => JSON.stringify([target?.option.projectData, target?.option.projectSource]), [target?.option.projectData, target?.option.projectSource]);
    const readiness = target ? embedded?.readiness(target.id) : undefined;
    const wait = (signal: AbortSignal) => {
        if (!embedded || !target) return Promise.reject(Error('三维场景尚未就绪'));
        return embedded.whenDocumentReady(target.id, fingerprint, signal, true);
    };
    return { fingerprint, readiness, wait };
}
export function useVideoCatalog(scene: ReturnType<typeof useVideoScene>, enabled: boolean) {
    const visible = usePageVisibility(), runtime = scene.runtime, identity = enabled ? JSON.stringify([scene.target?.id, scene.businessKey]) : '', generation = useRef(0), pending = useRef<AbortController | null>(null);
    const { fingerprint, readiness, wait } = useVideoSceneReadiness(scene);
    const [state, setState] = useState<{ identity: string; fingerprint: string; readiness: typeof readiness; runtime: typeof runtime; sources: CameraSource[]; error: string }>({ identity: '', fingerprint: '', readiness: undefined, runtime: undefined, sources: [], error: '' });
    const [resumePending, setResumePending] = useState(!visible);
    const refresh = async () => {
        if (!visible || !enabled || !runtime || pending.current) return;
        const run = ++generation.current, controller = new AbortController(); pending.current = controller;
        try { await wait(controller.signal); if (run !== generation.current) return; const sources = readCameraSources(runtime.getScene(), { includePoster: true, includePlaybackAuth: true }); setState({ identity, fingerprint, readiness, runtime, sources, error: '' }); setResumePending(false); }
        catch (reason) { if (run === generation.current) { setState({ identity, fingerprint, readiness, runtime, sources: [], error: reason instanceof Error ? reason.message : '摄像头目录读取失败' }); setResumePending(false); } }
        finally { if (pending.current === controller) pending.current = null; }
    };
    useLayoutEffect(() => { if (!visible) { generation.current++; pending.current?.abort(); pending.current = null; setResumePending(true); } }, [visible]);
    useEffect(() => { if (visible) void refresh(); return () => { generation.current++; pending.current?.abort(); pending.current = null; }; }, [runtime, identity, enabled, fingerprint, readiness, visible]);
    useControlClock(Boolean(enabled && runtime && visible), 5000, () => { void refresh(); });
    const current = state.identity === identity && state.fingerprint === fingerprint && state.readiness === readiness && state.runtime === runtime ? state : null;
    return { sources: current?.sources || emptySources, message: !enabled ? '' : scene.message || (!runtime ? '等待三维场景运行时' : current?.error || (resumePending ? '正在刷新工业摄像头目录' : !current ? '等待工业摄像头目录' : '')), refresh };
}
