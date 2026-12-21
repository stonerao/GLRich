import { walkComponents, type ScreenComponent } from '@w3d/screen-core';
import { industrialToolsForHost } from './capabilities';
import type { AgentComponentReference, CreateAgentRunRequest } from '../../../api/agent/types';
import { readToken } from '../../../api/client';
import { sceneComponentType, sceneFeatureRef } from '../../../editors/screen/monitor/scene-adapter';
import { sha256Text } from '@w3d/agent-react/core/hash';
import type { IndustrialRuntimeHost, IndustrialRuntimeRegistry, RuntimeAgentSource } from './runtime';

export interface RuntimeAgentPage { projectId: string; pageUid: string; pageName: string; components: ScreenComponent[]; sceneRef?: string; scope?: 'CHART' | 'W3D' }
export interface RuntimeAgentContext extends RuntimeAgentPage {
    cacheKey: string; executionKey: string; sceneRef: string; sessionId: string; configVersion: string; generation: number; identitySignature: string;
    source: RuntimeAgentSource; sceneComponents: AgentComponentReference[];
}
const owners = new WeakMap<RuntimeAgentContext, { login: string; host: IndustrialRuntimeHost; scene: any; registry: IndustrialRuntimeRegistry }>();
const instances = new WeakMap<object, string>();
const instanceRef = (value: object) => { if (!instances.has(value)) instances.set(value, crypto.randomUUID()); return instances.get(value)!; };
const fingerprint = (value: unknown) => sha256Text(JSON.stringify(value));
function currentHost(page: RuntimeAgentPage, registry: IndustrialRuntimeRegistry) {
    const scenes = registry.industrialRuntimeSummaries(page.projectId).filter(item => item.pageUid === page.pageUid && (!page.sceneRef || item.sceneRef === page.sceneRef));
    if (scenes.length !== 1) throw Error(scenes.length ? '当前页存在多个运行场景，请先明确唯一场景' : '当前页的场景运行宿主尚未就绪');
    return registry.resolveIndustrialRuntime({ sceneRef: scenes[0].sceneRef, pageUid: page.pageUid }, page.projectId, page.pageUid).host;
}
function identity(host: IndustrialRuntimeHost) {
    const state = host.industrial()?.getStatus(), source = host.getSourceIdentity?.();
    if (state?.phase !== 'ready' || !state.sessionId || !state.sessionState?.configVersion || !source) throw Error('等待当前场景的业务会话和来源身份就绪');
    return { source, sessionId: state.sessionId, configVersion: state.sessionState.configVersion, generation: state.sessionState.generation };
}
export async function readRuntimeAgentContext(page: RuntimeAgentPage, registry: IndustrialRuntimeRegistry): Promise<RuntimeAgentContext> {
    if (!page.projectId || (page.scope === 'W3D' ? Boolean(page.pageUid) : !page.pageUid)) throw Error('缺少已加载预览的真实项目或页面身份');
    const login = readToken(); if (!login) throw Error('请先登录后使用场景助手');
    const host = currentHost(page, registry), scene = host.scene(), current = identity(host);
    if (!scene || current.source.projectId !== page.projectId || current.source.pageUid !== page.pageUid || current.source.sceneRef !== host.id) throw Error('运行场景与当前预览页身份不一致');
    const identitySignature = JSON.stringify(current), cacheKey = await fingerprint([login, current.source, current.sessionId, current.configVersion]), executionKey = await fingerprint([cacheKey, current.generation, instanceRef(host), instanceRef(scene)]);
    if (host !== currentHost(page, registry) || scene !== host.scene() || identitySignature !== JSON.stringify(identity(host)) || login !== readToken()) throw Error('场景或登录身份已变化，请重新打开场景助手');
    const sceneComponents = [...(scene.componentManager?.components || scene.components || new Map()).values()].map((component: any) => ({ id: sceneFeatureRef(component), name: String(component.name || sceneFeatureRef(component)), type: sceneComponentType(component) || 'unknown' }));
    const context = { ...page, ...current, sceneRef: host.id, cacheKey, executionKey, identitySignature, sceneComponents };
    owners.set(context, { login, host, scene, registry }); return context;
}
export function runtimeAgentContextState(context: RuntimeAgentContext): 'ready' | 'pending' | 'expired' {
    try {
        const owner = owners.get(context); if (!owner) return 'expired';
        const host = currentHost(context, owner.registry);
        if (owner.login !== readToken() || owner.host !== host || owner.scene !== host.scene() || JSON.stringify(context.source) !== JSON.stringify(host.getSourceIdentity?.())) return 'expired';
        const state = host.industrial()?.getStatus(); if (!state || state.phase === 'error' || state.phase === 'disabled') return 'expired';
        const sessionId = state.sessionId, configVersion = state.sessionState?.configVersion, generation = state.sessionState?.generation;
        if (sessionId && sessionId !== context.sessionId || configVersion && configVersion !== context.configVersion || generation !== undefined && generation !== context.generation) return 'expired';
        if (state.phase !== 'ready' || !sessionId || !configVersion || generation === undefined) return 'pending';
        return context.identitySignature === JSON.stringify(identity(host)) ? 'ready' : 'expired';
    } catch { return 'expired'; }
}
export async function buildRuntimeAgentRequest(input: string, context: RuntimeAgentContext): Promise<Omit<CreateAgentRunRequest, 'clientRequestId' | 'conversationId' | 'modelId' | 'attachmentIds'>> {
    const state = runtimeAgentContextState(context);
    if (state !== 'ready') throw Error(state === 'pending' ? '运行会话暂未就绪，请等待恢复后再发送' : '运行场景来源或会话已变化，请重新打开场景助手');
    const components = [...walkComponents(context.components)].map(component => ({ id: String(component.id), name: String(component.chartConfig?.title || component.key), type: String(component.key) }));
    const references = [...components, ...context.sceneComponents], sceneComponents = new Map(references.map(component => [component.id, component]));
    if (sceneComponents.size !== references.length) throw Error('页面与场景的组件引用不唯一，请先明确目标场景');
    const contentHash = await fingerprint(context.source);
    if (runtimeAgentContextState(context) !== 'ready') throw Error('运行场景或登录身份已变化，请重新打开场景助手');
    const standalone = context.scope === 'W3D';
    return { input, scope: standalone ? 'W3D' : 'CHART', projectId: context.projectId, ...(!standalone ? { pageUid: context.pageUid } : {}),
        context: { runtimeOnly: true, source: 'GLOBAL_CHAT', editorKind: standalone ? 'w3d' : 'chart', currentPanel: 'industrial-runtime', editorInstanceId: context.executionKey,
            components: [...sceneComponents.values()].slice(0, 200), ...(!standalone ? { pages: [{ id: context.pageUid, pageUid: context.pageUid, name: context.pageName }] } : {}),
            embeddedScenes: [{ componentId: context.sceneRef, name: '当前运行场景', namespace: `runtime:${context.sceneRef}`, features: [], contentHash }],
            availableActions: industrialToolsForHost(owners.get(context)?.host).map(tool => `industrial_${tool.name}`) }
    };
}
