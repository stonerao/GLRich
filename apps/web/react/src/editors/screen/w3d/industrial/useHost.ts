import { useEffect, useMemo, useRef, useState } from 'react';
import { record, type ScreenComponent } from '@w3d/screen-core';
import { readToken } from '../../../../api/client';
import type { IndustrialResumeResponse } from '../../../../api/industrial';
import { usePageAssetScope } from '../../../../api/assets/provider';
import { usePageControlContext } from '../../data/provider';
import { useEmbeddedScenes } from '../scope';
import { embeddedProjectData, type SceneProjectSource } from '../source-model';
import { IndustrialHost } from './host';
import { canonical, type IndustrialHostState, type IndustrialHostTarget } from './model';

const disabled: IndustrialHostState = { phase: 'disabled', mode: null, canWriteBusiness: false, message: '' };
const statusKey = (value: IndustrialHostState) => canonical([value.phase, value.mode, value.canWriteBusiness, value.message, value.sessionId, value.businessProjectId, value.version]);
export function useEmbeddedIndustrial(component: ScreenComponent, allowed: boolean) {
    const scope = useEmbeddedScenes(), context = usePageControlContext(), assets = usePageAssetScope();
    const option = component.option, canvas = context?.document.editCanvasConfig, projectData = embeddedProjectData(component);
    const sourceKey = useMemo(() => canonical([option.projectSource, projectData]), [option.projectSource, projectData]);
    const businessReleaseId = context?.identity?.releaseId || (typeof canvas?.businessReleaseId === 'string' ? canvas.businessReleaseId : '');
    const identity = canonical([canvas?.projectId, canvas?.pageUid, context?.eventsEnabled && !context.session, context?.identity?.shareCode, businessReleaseId, sourceKey, readToken()]);
    const [retained, setRetained] = useState<{ identity: string; assets: typeof assets; nonce: number; view: IndustrialResumeResponse['sourceView'] } | null>(null), nonce = useRef(0);
    const enabled = Boolean(allowed && context?.eventsEnabled && record(record(projectData).businessRuntime).enabled);
    const effective = enabled && retained?.identity === identity && retained.assets === assets ? retained : null;
    const pendingRestore = useRef<{ host: IndustrialHost; nonce: number; resolve: () => void; reject: (reason: Error) => void } | null>(null);
    const target: IndustrialHostTarget = { projectId: String(canvas?.projectId || ''), pageUid: String(canvas?.pageUid || ''), sceneInstanceId: component.id,
        preview: Boolean(context?.eventsEnabled && !context.session), shareCode: context?.identity?.shareCode,
        businessReleaseId: effective ? effective.view.businessReleaseId || undefined : businessReleaseId || undefined,
        source: effective?.view.projectSource || (option.projectSource ? option.projectSource as SceneProjectSource : null), projectData: effective?.view.projectData || (projectData ? record(projectData) : null), retainedSource: Boolean(effective), savedSourceKey: sourceKey };
    const latest = useRef(target); latest.current = target;
    const name = useRef(String(component.chartConfig?.title || '三维场景')); name.current = String(component.chartConfig?.title || '三维场景');
    const currentHost = useRef<IndustrialHost | null>(null), [state, setState] = useState<IndustrialHostState>(disabled);
    useEffect(() => { if (retained && (!enabled || retained.identity !== identity || retained.assets !== assets)) setRetained(null); }, [enabled, identity, assets, retained]);
    useEffect(() => {
        if (!enabled || !scope || !assets) { setState(disabled); return; }
        let active = true, stamp = '';
        const host = new IndustrialHost({ getScene: () => scope.runtime(component.id)?.getScene() || null, getTarget: () => latest.current, ensureAssetsReady: async () => {
            assets.resolver.assertActive();
            await assets.resolver.ready;
            assets.resolver.assertActive();
        }, restoreSource: view => new Promise<void>((resolve, reject) => {
            if (!active) { reject(Error('场景宿主已关闭')); return; }
            pendingRestore.current?.reject(Error('来源恢复已被替换'));
            const id = ++nonce.current; pendingRestore.current = { host, nonce: id, resolve, reject };
            setRetained({ identity, assets, nonce: id, view });
        }),
            onStatus: value => {
                if (!active) return;
                const key = statusKey(value);
                if (key === stamp) return;
                stamp = key; setState(value);
                scope.runtime(component.id)?.getScene()?.getRuntimeService('readiness')?.setBusiness({
                    state: value.phase === 'waiting' || value.phase === 'connecting' ? 'pending' : value.phase,
                    mode: value.mode, canWriteBusiness: value.canWriteBusiness, message: value.message
                });
                queueMicrotask(() => { if (active) scope.industrialChanged(component.id, host); });
            } });
        currentHost.current = host; scope.registerIndustrial(component.id, host);
        const nativeRegistration = context?.scope.industrialAgent.registerIndustrialRuntimeHost({ id: component.id, get name() { return name.current; },
            scope: () => ({ businessProjectId: latest.current.projectId, pageUid: latest.current.pageUid, sceneRef: component.id }),
            scene: () => scope.runtime(component.id)?.getScene() || null, industrial: () => host,
            getSourceIdentity: () => ({ projectId: latest.current.projectId, pageUid: latest.current.pageUid, sceneRef: component.id,
                sourceProjectId: latest.current.source?.projectId, sourceKind: latest.current.source?.kind, sourceRevision: latest.current.source?.revision,
                sourceReleaseId: latest.current.source?.releaseId, businessReleaseId: latest.current.businessReleaseId })
        }, scope.subscribe);
        return () => {
            active = false; if (currentHost.current === host) currentHost.current = null;
            nativeRegistration?.dispose();
            if (scope.industrial(component.id) === host) scope.registerIndustrial(component.id, null);
            if (pendingRestore.current?.host === host) { pendingRestore.current.reject(Error('来源恢复已取消')); pendingRestore.current = null; }
            host.dispose(); scope.runtime(component.id)?.getScene()?.getRuntimeService('industrial')?.connect({ mode: 'remote' });
        };
    }, [scope, assets, context?.scope, enabled, component.id, identity]);
    const viewerReady = () => {
        const pending = pendingRestore.current;
        if (pending && pending.nonce === effective?.nonce) { pendingRestore.current = null; pending.resolve(); }
        currentHost.current?.viewerReady();
    };
    const viewerStatus = (status: { error: string }) => {
        const pending = pendingRestore.current;
        if (status.error && pending && pending.nonce === effective?.nonce) { pendingRestore.current = null; pending.reject(Error(status.error)); }
    };
    return { state: enabled ? state : disabled, projectData: target.projectData, retained: Boolean(effective), viewerKey: effective ? `${component.id}:retained:${effective.nonce}` : component.id,
        viewerReady, viewerStatus, retry: () => currentHost.current?.retry() };
}
