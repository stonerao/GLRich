import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { findComponentById, record, walkComponents, type DataRecord } from '@w3d/screen-core';
import { readToken } from '../../../../api/client';
import { useComponentEvent, usePageControlContext } from '../../data/provider';
import { useInsightScope, useInsightValue } from '../../charts/analysis/scope';
import { useVideoScene, useVideoSceneReadiness } from '../../monitor/video/scene';
import { bindSceneEntitySelections } from '../../monitor/scene-adapter';
import { useEmbeddedScenes } from '../../w3d/scope';
import type { ScreenRendererProps } from '../../types';
import { createWorkspaceSession, type WorkspaceSession } from './session';
import { createWorkspaceState, type WorkspaceOption } from './model';
import { createWorkspaceRuntime } from './runtime';
import { loadWorkspaceFacts } from './facts';
import { dashboardRowMetric } from './dashboard';

const noSubscribe = () => () => {}, zero = () => 0;
const outputFields = new Set(['currentSeconds', 'currentDomain', 'currentEntity', 'isPlaying']);
export function useWorkspace({ component, editing, interacting }: ScreenRendererProps) {
    const context = usePageControlContext(), events = useComponentEvent(component), insight = useInsightScope(), location = useLocation(), navigate = useNavigate();
    const option = component.option as unknown as WorkspaceOption, scene = useVideoScene(option.sceneRef || ''), embedded = useEmbeddedScenes();
    const { fingerprint, readiness, wait } = useVideoSceneReadiness(scene);
    const active = Boolean(context?.eventsEnabled && option.dataMode === 'bound' && (!editing || interacting)), scope = context?.scope;
    const configKey = JSON.stringify(Object.fromEntries(Object.entries(component.option).filter(([key]) => !outputFields.has(key)))), actor = readToken();
    const latest = useRef({ context, scene, option, events, location, navigate }); latest.current = { context, scene, option, events, location, navigate };
    const binding = useMemo(() => ({}), [active, scope, context?.session, embedded, scene.runtime, scene.target?.id, scene.businessKey, fingerprint, readiness, component.id, configKey, actor]);
    const liveBinding = useRef(binding); liveBinding.current = binding;
    const [installed, setInstalled] = useState<{ binding: typeof binding; session: WorkspaceSession } | null>(null), [error, setError] = useState('');
    const session = installed?.binding === binding ? installed.session : null;
    const message = useInsightValue(insight.channel(option.interactionScope || ''));
    const routing = useRef(''), appliedRoute = useRef<string | null>(null);
    const revision = useSyncExternalStore(session?.subscribe || noSubscribe, session?.getSnapshot || zero, zero);
    useEffect(() => {
        if (!active || !scope || !scene.runtime || !scene.target) { setInstalled(null); return; }
        const runtime = scene.runtime, sceneId = scene.target.id, getScene = () => runtime.getScene();
        const canvas = record(latest.current.context?.document.editCanvasConfig), identity = { businessProjectId: String(canvas.projectId || ''), pageUid: String(canvas.pageUid || ''), sceneRef: sceneId };
        const transport = createWorkspaceRuntime(component.id, getScene, () => embedded?.industrial(sceneId)), layer = scope.overlays.createOwner();
        let disposed = false, suspended = true, instance: unknown = null, waiting: AbortController | null = null;
        const isCurrent = () => {
            if (disposed || document.hidden || liveBinding.current !== binding || readToken() !== actor || !instance || runtime.getScene() !== instance || embedded?.readiness(sceneId) !== readiness || !readiness?.ready()) return false;
            const live = latest.current.context;
            if (!live?.session) return true;
            const target = findComponentById(scope.events.project(live.session.getSnapshot().document), sceneId);
            return Boolean(target && (target.key || target.chartConfig?.key) === 'W3DEditor' && JSON.stringify([target.option.projectData, target.option.projectSource]) === fingerprint);
        };
        const current = createWorkspaceSession(component.id, {
            option: () => latest.current.option,
            components: () => [...walkComponents(scope.events.project(latest.current.context!.document).componentList)],
            scope: () => identity, sceneId: () => sceneId, current: isCurrent, request: transport.request, releaseProduction: transport.releaseProduction, loadFacts: loadWorkspaceFacts,
            overlays: scope.overlays, workbenches: scope.industrialWorkbenches, nativeControls: scope.nativeWorkspace, industrialEntries: scope.industrialEntries,
            setLayer: value => layer.setCanvas('displayLayer', value),
            route: async (query, replace) => {
                const params = new URLSearchParams(latest.current.location.search);
                for (const [key, value] of Object.entries(query)) { if (value === undefined) params.delete(key); else params.set(key, value); }
                routing.current = '?' + params.toString();
                await latest.current.navigate({ pathname: latest.current.location.pathname, search: routing.current }, { replace });
            }, storage: localStorage, changed: () => {}
        }, (trigger, data) => { void latest.current.events.emit(trigger, data); });
        const stopEntry = scope.industrialEntries.registerRoute(component.id, sceneId, String(option.interactionScope || ''), (entry, signal) => current.openEntry(entry, signal));
        appliedRoute.current = null; setError(''); setInstalled({ binding, session: current });
        let closedOverlay: { componentId: string; trigger: string; data: DataRecord } | null = null;
        const suspend = () => {
            waiting?.abort(); waiting = null; instance = null; closedOverlay = null;
            if (!suspended) { suspended = true; current.suspend(); }
        };
        const refresh = async () => {
            if (disposed || document.hidden) return;
            if (!suspended && !isCurrent()) suspend();
            if (waiting || current.state.busy && !suspended) return;
            const attempt = new AbortController(); waiting = attempt;
            try {
                await wait(attempt.signal);
                if (disposed || attempt.signal.aborted || document.hidden || liveBinding.current !== binding) return;
                instance = runtime.getScene();
                if (!isCurrent()) { instance = null; return; }
                const resuming = suspended; suspended = false; setError('');
                await current.refresh(resuming);
            } catch (reason) {
                if (!disposed && !attempt.signal.aborted && !document.hidden && liveBinding.current === binding) setError(reason instanceof Error ? reason.message : '等待三维场景');
            } finally { if (waiting === attempt) waiting = null; }
        };
        const onVisibility = () => { if (document.hidden) suspend(); else void refresh(); };
        document.addEventListener('visibilitychange', onVisibility);
        void refresh();
        const timer = setInterval(() => { void refresh(); }, 2000);
        const flushClosedOverlay = () => {
            if (disposed || current.state.busy || !current.controller.ready() || !closedOverlay) return;
            const event = closedOverlay; closedOverlay = null;
            if (current.controller.bindings.handlesClosedOverlay(current.state, event)) void current.execute('close_dialog').catch(() => {});
        };
        const stopClosedOverlay = current.subscribe(flushClosedOverlay);
        const stopEvents = scope.events.onEvent(event => {
            if (disposed || !current.controller.ready()) return;
            const visibility = event.trigger === 'overlayVisibility' || event.trigger === 'dataChange' && event.data.type === 'overlayVisibility';
            if (visibility && event.data.value === true && closedOverlay?.componentId === event.componentId) closedOverlay = null;
            if (current.controller.bindings.handlesClosedOverlay(current.state, event)) {
                closedOverlay = event;
                if (current.state.busy) current.cancelOpenEntry();
                else flushClosedOverlay();
                return;
            }
            if (current.state.busy) return;
            const bindings = current.controller.bindings.entries(current.state);
            if (current.state.workspace !== 'dashboard' || !['rowClick', 'slotClick', 'click'].includes(event.trigger)) return;
            const candidates = bindings.filter(binding => binding.componentId === event.componentId && ['metrics', 'summary'].includes(binding.role)); if (candidates.length !== 1) return;
            const ref = dashboardRowMetric(current.state.data?.dashboard, candidates[0], record(event.data.rowData));
            if (ref) void current.execute('open_dashboard_metric', { metric: ref }).catch(() => {});
        });
        const selections = bindSceneEntitySelections(getScene, data => {
            if (!data.entityRef || disposed || current.state.busy || !current.controller.ready() || scope.industrialWorkbenches.consumeIndustrialWorkbenchSelectionEcho(identity, data.featureRef, data.entityRef)) return;
            if (current.controller.getObjects().some(item => item.id === data.entityRef) && current.state.selectedId !== data.entityRef) void current.select(data.entityRef).catch(() => {});
        });
        const sync = setInterval(() => { if (current.controller.ready()) selections.sync(); }, 1000);
        return () => { disposed = true; waiting?.abort(); document.removeEventListener('visibilitychange', onVisibility); clearInterval(timer); clearInterval(sync); stopEvents(); stopClosedOverlay(); stopEntry(); selections.dispose(); current.dispose(); transport.dispose(); layer.dispose(); };
    }, [binding]);
    useEffect(() => {
        if (!session || session.state.busy || !session.controller.ready() || appliedRoute.current === location.search) return;
        if (location.search === routing.current) { appliedRoute.current = location.search; return; }
        appliedRoute.current = location.search;
        void session.applyRoute(new URLSearchParams(location.search)).catch(reason => setError(reason instanceof Error ? reason.message : 'URL 工作区恢复失败'));
    }, [session, location.search, revision]);
    useEffect(() => {
        if (!session || !message?.selection || message.sample || message.sourceId === component.id || !session.controller.ready() || session.state.busy) return;
        const binding = session.controller.bindings.entries(session.state).find(binding => binding.componentId === message.sourceId), row = message.selection.rows?.[0];
        const perform = async () => {
            if (session.state.workspace === 'dashboard') { const ref = binding && dashboardRowMetric(session.state.data?.dashboard, binding, row); if (ref) await session.execute('open_dashboard_metric', { metric: ref }); return; }
            if (binding?.role === 'metrics' && row?.id) { await session.execute('open_entity_metric', { metricRef: row.id }); return; }
            if (binding?.role === 'records' && row?.id) { const rows = session.state.workspace === 'operations' ? session.state.details?.inspections || [] : session.state.details?.records || session.state.data?.records || []; const index = rows.findIndex((item: DataRecord) => item.id === row.id); if (index >= 0) await session.execute('select_record', { index }); return; }
            if (binding?.role === 'summary' && row?.ref) { await session.execute('open_dashboard_metric', { metric: row.ref }); return; }
            const refs = message.selection?.entityValues;
            if (refs?.length === 1 && refs[0] !== session.state.selectedId && session.controller.getObjects().some(item => item.id === refs[0])) await session.select(String(refs[0]));
        };
        void perform().catch(reason => setError(reason instanceof Error ? reason.message : '工作台联动失败'));
    }, [session, message, component.id]);
    const act = async <T,>(work: (value: WorkspaceSession) => Promise<T>) => {
        if (!session) return; setError('');
        try { return await work(session); } catch (reason) { setError(reason instanceof Error ? reason.message : '工作台操作失败'); }
    };
    const select = (ref: string) => act(async value => {
        const entity = await value.select(ref);
        insight.publish(option.interactionScope || '', { sourceId: component.id, ownerId: component.id, sample: false, selection: { kind: 'rows', label: entity.name, rows: [{ ...entity, entity: entity.id }], entityValues: [entity.id] } });
        await events.emit('entityChange', { value: entity.id, data: entity, componentId: component.id }); return entity;
    });
    return { option, session, state: session?.state || createWorkspaceState(option), ready: Boolean(active && session?.controller.ready()), error: error || scene.message, act, select, scene, active };
}
