import { createValueSignal } from '@w3d/screen-core';
import { normalizeIndustrialAgentInput, validateIndustrialAgentEnvelope } from '@w3d/industrial';
import type { AgentClientToolCall } from '../../../api/agent/types';
import type { IndustrialHost } from '../../../editors/screen/w3d/industrial/host';
import type { IndustrialWorkspace, IndustrialWorkspaceScope, IndustrialWorkbenchRegistry } from '../../../editors/screen/industrial/workspace/registry';
import type { IndustrialSemanticRuntime } from './semantic';
import { createIndustrialRunRegistry } from './run';
import { createIndustrialGestures } from './gestures';

export interface RuntimeAgentSource {
    projectId: string; pageUid: string; sceneRef: string;
    sourceProjectId?: string; sourceKind?: string; sourceRevision?: string; sourceReleaseId?: string; businessReleaseId?: string;
}
export interface IndustrialRuntimeHost {
    id: string; name?: string;
    availableTools?(): readonly string[];
    scope(): IndustrialWorkspaceScope;
    scene(): any;
    industrial(): IndustrialHost | undefined;
    getSourceIdentity?(): RuntimeAgentSource | null;
}
export interface IndustrialAgentStatus { ongoingRunIds: string[]; gesture: { kind: 'fullscreen' | 'walk'; message: string } | null; error: string }
type IndustrialToolRuntime = Pick<IndustrialSemanticRuntime, 'host' | 'execute'>;

export function createIndustrialRuntimeRegistry(workbenches: IndustrialWorkbenchRegistry) {
    const hosts = new Map<string, { host: IndustrialRuntimeHost; runtime: IndustrialToolRuntime; dispose: () => void }>();
    const runs = createIndustrialRunRegistry(), gestures = createIndustrialGestures();
    const status = createValueSignal<IndustrialAgentStatus>({ ongoingRunIds: [], gesture: null, error: '' });
    const publish = () => {
        const pending = gestures.industrialGesture.value;
        status.value = { ongoingRunIds: runs.industrialRetainedRunIds.value, gesture: pending ? { kind: pending.kind, message: pending.message } : null, error: gestures.industrialGestureError.value };
    };
    runs.industrialRetainedRunIds.subscribe(publish); gestures.industrialGesture.subscribe(publish); gestures.industrialGestureError.subscribe(publish);
    function registerIndustrialRuntimeHost(host: IndustrialRuntimeHost, subscribe: (listener: () => void) => () => void) {
        if (hosts.has(host.id)) throw Error('工业场景运行引用已登记');
        const nativeRuns = new Set<string>();
        let installedScene: any = null, installedService: any = null, disposed = false;
        let semantic: IndustrialSemanticRuntime | undefined;
        const runtime: IndustrialToolRuntime = {
            host,
            async execute(...args) {
                if (!semantic) {
                    const { IndustrialSemanticRuntime } = await import('./semantic');
                    if (disposed) throw Error('工业运行宿主已关闭');
                    args[2].signal.throwIfAborted();
                    semantic ??= new IndustrialSemanticRuntime(host, { workbenches, gestures });
                }
                return semantic.execute(...args);
            }
        };
        const pendingNativeGesture = () => {
            const pending = gestures.industrialGesture.value;
            return pending && pending.owner.startsWith(`industrial-agent:ui:${host.id}:`) && pending.valid() ? pending : null;
        };
        const executeTool = async (name: string, params: Record<string, any>, options: { runId: string; callId: string; userInput: string; signal: AbortSignal; confirmed: boolean }) => {
            if (disposed) throw Error('工业运行宿主已关闭');
            if (['create_task', 'advance_task', 'update_alarm', 'recover_signal', 'save_inspection_record'].includes(name) && !options.confirmed) throw Error('正式业务动作需要确认');
            const input = normalizeIndustrialAgentInput(name, params), scope = host.scope();
            validateIndustrialAgentEnvelope(name, input);
            if (input.sceneRef !== undefined && ![host.id, scope.sceneRef].includes(input.sceneRef) || input.pageUid !== undefined && input.pageUid !== scope.pageUid) throw Error('工业工具不能切换当前宿主的场景或页面');
            const context = runs.industrialRunContext(options.runId, options.callId, options.userInput, options.signal);
            nativeRuns.add(options.runId); context.onRelease(() => nativeRuns.delete(options.runId));
            return { success: true, data: await runtime.execute(name, input.args ?? {}, context, input) };
        };
        const syncScene = () => {
            const scene = host.scene(); if (disposed || scene === installedScene) return;
            semantic?.dispose();
            if (installedScene?.getRuntimeService('industrialAgent') === installedService) installedScene.removeRuntimeService('industrialAgent');
            installedScene = scene; installedService = null;
            if (!scene) return;
            const boundScene = scene;
            installedService = {
                executeTool, releaseRun: runs.finishIndustrialAgentRun,
                hasOngoingControls: () => runs.industrialRetainedRunIds.value.some(id => nativeRuns.has(id)),
                getPendingGesture: pendingNativeGesture,
                confirmGesture: (event: MouseEvent) => { if (!pendingNativeGesture()) throw Error('当前场景没有待确认手势'); return gestures.confirmIndustrialGesture(event); },
                stopRuns: () => { for (const id of [...nativeRuns]) { runs.stopIndustrialAgentRun(id); runs.finishIndustrialAgentRun(id); } },
                dispose: () => { if (host.scene() === boundScene) semantic?.dispose(); }
            };
            scene.setRuntimeService('industrialAgent', installedService);
        };
        const stop = subscribe(syncScene);
        const registration = { host, runtime, dispose() {
            if (disposed) return; disposed = true; stop();
            if (hosts.get(host.id) === registration) hosts.delete(host.id);
            semantic?.close();
            if (installedScene?.getRuntimeService('industrialAgent') === installedService) installedScene.removeRuntimeService('industrialAgent');
            installedScene = null; installedService = null;
        } };
        hosts.set(host.id, registration); syncScene();
        return registration;
    }
    function resolveIndustrialRuntime(input: { sceneRef?: string; pageUid?: string }, projectId: string, pageUid?: string) {
        const rows = [...hosts.values()].filter(({ host }) => {
            const scope = host.scope();
            return scope.businessProjectId === projectId && (!input.sceneRef || [host.id, scope.sceneRef, host.name].includes(input.sceneRef)) && (!(input.pageUid || pageUid) || scope.pageUid === (input.pageUid || pageUid));
        });
        if (rows.length !== 1) throw Error(rows.length ? '存在多个工业场景，请查询后指定 sceneRef/pageUid' : '当前页面尚未注册匹配的工业运行宿主');
        return rows[0].runtime;
    }
    function industrialRuntimeSummaries(projectId: string) {
        return [...hosts.values()].filter(({ host }) => host.scope().businessProjectId === projectId).map(({ host }) => ({ ...host.scope(), name: host.name, phase: host.industrial()?.getStatus().phase || 'waiting' }));
    }
    async function executeIndustrialClientTool(call: AgentClientToolCall, execution: { projectId: string; pageUid: string; userInput: string; signal: AbortSignal }) {
        const match = /^(?:chart|w3d)\.industrial_(.+)$/.exec(call.toolName); if (!match) return null;
        if (!execution.projectId) throw Error('工业工具缺少可信项目执行上下文');
        execution.signal.throwIfAborted();
        const { sceneRef, pageUid, workspace, process, args } = call.input as { sceneRef?: string; pageUid?: string; workspace?: IndustrialWorkspace; process?: string; args?: Record<string, unknown> };
        validateIndustrialAgentEnvelope(match[1], call.input);
        if (pageUid && pageUid !== execution.pageUid) throw Error('工业工具不能切换当前页面');
        if (match[1] === 'get_page_state' && !sceneRef) { const scenes = industrialRuntimeSummaries(execution.projectId); if (scenes.length > 1) return { scenes, needsDisambiguation: true }; }
        const runtime = resolveIndustrialRuntime({ sceneRef, pageUid }, execution.projectId, execution.pageUid), context = runs.industrialRunContext(call.runId, call.callId, execution.userInput, execution.signal);
        const data = await runtime.execute(match[1], args || {}, context, { workspace, process });
        return { accepted: true, action: match[1], data };
    }
    return { registerIndustrialRuntimeHost, resolveIndustrialRuntime, industrialRuntimeSummaries, executeIndustrialClientTool, runs, gestures, status,
        stopRuns() { for (const id of runs.industrialRetainedRunIds.value) { runs.stopIndustrialAgentRun(id); runs.finishIndustrialAgentRun(id); } },
        dispose() { for (const registration of [...hosts.values()]) registration.dispose(); runs.dispose(); gestures.dispose(); }
    };
}
export type IndustrialRuntimeRegistry = ReturnType<typeof createIndustrialRuntimeRegistry>;
