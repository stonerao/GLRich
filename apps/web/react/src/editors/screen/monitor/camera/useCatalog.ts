import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useEmbeddedScenes } from '../../w3d/scope';
import { useControlClock, usePageVisibility } from '../../controls/clock';
import { useVideoScene, useVideoSceneReadiness } from '../video/scene';
import { cameraSnapshot } from './runtime';
import type { CameraSnapshot } from './model';

export function useCameraCatalog(ref: string, enabled: boolean) {
    const scene = useVideoScene(ref), embedded = useEmbeddedScenes(), visible = usePageVisibility();
    const host = scene.target ? embedded?.industrial(scene.target.id) : undefined, runtime = scene.runtime, generation = useRef(0), pending = useRef<AbortController | null>(null);
    const { fingerprint, readiness, wait } = useVideoSceneReadiness(scene);
    const context = host?.getStatus(), identity = JSON.stringify([scene.target?.id, context?.phase, context?.mode, context?.sessionId, context?.version]);
    const [state, setState] = useState<{ identity: string; fingerprint: string; readiness: typeof readiness; runtime: typeof runtime; snapshot: CameraSnapshot | null; error: string } | null>(null);
    const [resumePending, setResumePending] = useState(!visible);
    const refresh = async () => {
        if (!visible || !enabled || !runtime || !host || pending.current) return;
        const run = ++generation.current, controller = new AbortController(); pending.current = controller;
        try {
            if (host.getStatus().phase !== 'ready') throw Error(host.getStatus().message || '等待工业会话');
            await wait(controller.signal);
            if (run !== generation.current) return;
            const status = host.getStatus(); if (status.phase !== 'ready') throw Error(status.message || '等待工业会话');
            const snapshot = cameraSnapshot(runtime.getScene(), status);
            setState({ identity, fingerprint, readiness, runtime, snapshot, error: '' }); setResumePending(false);
        } catch (reason) {
            if (run === generation.current) { setState({ identity, fingerprint, readiness, runtime, snapshot: null, error: reason instanceof Error ? reason.message : '目录读取失败' }); setResumePending(false); }
        } finally { if (pending.current === controller) pending.current = null; }
    };
    useLayoutEffect(() => { if (!visible) { generation.current++; pending.current?.abort(); pending.current = null; setResumePending(true); } }, [visible]);
    useEffect(() => { if (visible) void refresh(); return () => { generation.current++; pending.current?.abort(); pending.current = null; }; }, [runtime, host, identity, enabled, fingerprint, readiness, visible]);
    useControlClock(Boolean(enabled && runtime && visible), 5000, () => { void refresh(); });
    const current = enabled && state?.identity === identity && state.fingerprint === fingerprint && state.readiness === readiness && state.runtime === runtime ? state : null;
    const refreshing = enabled && resumePending;
    return { ...scene, host, snapshot: current?.snapshot || null, refreshing, message: !enabled ? '' : scene.message || current?.error || (refreshing ? '正在刷新工业摄像头目录' : !current?.snapshot ? '等待工业摄像头目录' : ''), refresh };
}
