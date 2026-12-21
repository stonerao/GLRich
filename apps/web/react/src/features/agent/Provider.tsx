import { createContext, lazy, Suspense, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Spinner, UIProvider, usePortalContainer } from '@w3d/ui';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { readToken, requestData } from '../../api/client';
import { useAuth } from '../../app/auth';
import type { AgentClient } from '@w3d/agent-react/core/client';
import type { createAgentClient } from './Runtime';
import type { AgentHost } from '@w3d/agent-react/core/types';
import { useResource } from '../data/useResource';
import { createAgentHostRegistry } from './core/hostRegistry';
import { openTemplateMarket, templateMarketTool, workspaceNavigationCommand, workspacePagePath } from './hosts/workspace-pages';

const AgentRuntime = lazy(() => import('./Runtime'));

interface AgentContextValue { client: AgentClient | null; register: (host: AgentHost) => () => void; host: () => AgentHost; activate: (hostKey: string) => boolean; open: (hostKey?: string) => void }
interface PermissionNode { permissionCode: string; status: number; children?: PermissionNode[] }
const platformAccess = (nodes: PermissionNode[]): boolean => nodes.some(node => node.status === 1 && node.permissionCode === 'platform:manage' || platformAccess(node.children || []));
const Context = createContext<AgentContextValue | null>(null);
export const useAgent = () => useContext(Context);
export function useAgentHost(host: AgentHost) {
    const context = useAgent(), register = context?.register, current = useRef(host); current.current = host;
    useEffect(() => register?.({ key: host.key, label: host.label, runtimeOnly: host.runtimeOnly, conversationKey: host.conversationKey,
        get shortcuts() { return current.current.shortcuts; },
        get caption() { return current.current.caption; },
        get selection() { return current.current.selection; },
        get chatContext() { return current.current.chatContext; },
        get sceneDesign() { return current.current.sceneDesign; },
        get modeling() { return current.current.modeling; },
        get modelingTarget() { return current.current.modelingTarget; },
        get launcher() { return current.current.launcher; },
        get availability() { return current.current.availability; },
        get choosePageData() { return current.current.choosePageData; },
        get composerReferences() { return current.current.composerReferences; },
        get composerComponents() { return current.current.composerComponents; },
        get projectId() { return current.current.projectId || current.current.pageTarget?.projectId; },
        get pageTarget() { return current.current.pageTarget; },
        get combinationTarget() { return current.current.combinationTarget; },
        portalContainer: host.portalContainer,
        finishRun: host.finishRun, stopRun: host.stopRun, runtime: host.runtime,
        request: (input, referencedComponentId) => current.current.request(input, referencedComponentId),
        execute: (call, run, signal, fingerprint) => current.current.execute(call, run, signal, fingerprint),
        local: (input, signal) => current.current.local?.(input, signal) || Promise.resolve(null),
        lock: () => current.current.lock?.() || (() => undefined),
        applyBinding: (envelope, options) => {
            if (!current.current.applyBinding) return Promise.reject(new Error('当前页面不支持数据绑定草稿应用'));
            return current.current.applyBinding(envelope, options);
        },
        previewBinding: envelope => current.current.previewBinding ? current.current.previewBinding(envelope) : Promise.reject(new Error('当前页面无法预览该绑定草稿')),
        prepareDashboard: (envelope, selection, signal) => current.current.prepareDashboard ? current.current.prepareDashboard(envelope, selection, signal) : Promise.reject(new Error('当前页面不支持驾驶舱预览')),
        applyDashboard: (envelope, prepared, options) => current.current.applyDashboard ? current.current.applyDashboard(envelope, prepared, options) : Promise.reject(new Error('当前页面不支持驾驶舱应用')),
        undoDashboard: (prepared, options) => current.current.undoDashboard ? current.current.undoDashboard(prepared, options) : Promise.reject(new Error('请回到生成页面撤销')),
        approveDashboard: (prepared, signal) => current.current.approveDashboard ? current.current.approveDashboard(prepared, signal) : Promise.reject(new Error('当前页面不支持布局确认')),
        applyCustom: (envelope, options) => current.current.applyCustom ? current.current.applyCustom(envelope, options) : Promise.reject(new Error('请打开草稿对应的组件编辑器')),
        applyCombination: (envelope, options) => current.current.applyCombination ? current.current.applyCombination(envelope, options) : Promise.reject(new Error('请打开草稿对应的组合编辑器')),
        syncRevision: revision => current.current.syncRevision?.(revision) || Promise.resolve(false) }), [register, host.key, host.label, host.portalContainer, host.pageTarget?.projectId, host.pageTarget?.pageUid, host.pageTarget?.editorInstanceId, host.combinationTarget]);
}
export function AgentScope({ userId, fallbackHost, canChooseModel, hidden = false, children }: { userId: string; fallbackHost: AgentHost; canChooseModel: boolean; hidden?: boolean; children: ReactNode }) {
    const fallback = useRef(fallbackHost); fallback.current = fallbackHost;
    const inheritedPortal = usePortalContainer(), [client, setClient] = useState<AgentClient | null>(null), [, changedHost] = useState(0);
    const [registry] = useState(() => createAgentHostRegistry(() => fallback.current, () => changedHost(value => value + 1)));
    const registered = registry.registered(), runtimeOwner = registered?.runtimeOnly ? registered.key : '', conversationKey = registered?.runtimeOnly ? registered.conversationKey : registered?.projectId ? 'project:' + registered.projectId : undefined;
    const carryVisible = useRef<{ userId: string; runtimeOwner: string } | null>(null);
    const clientOwner = useRef(''), pendingOpen = useRef<{ userId: string; key: string } | null>(null);
    const connect = useCallback((createClient: typeof createAgentClient) => {
        let instanceId = sessionStorage.getItem('mogl.react.agent.client.v1');
        if (!instanceId) { instanceId = crypto.randomUUID(); sessionStorage.setItem('mogl.react.agent.client.v1', instanceId); }
        const next = createClient({ userId, clientInstanceId: instanceId, storage: localStorage, identity: readToken, host: registry.current, conversationKey });
        clientOwner.current = runtimeOwner || conversationKey || '';
        const requested = pendingOpen.current?.userId === userId && pendingOpen.current.key === registry.current().key;
        const wasVisible = carryVisible.current?.userId === userId && carryVisible.current.runtimeOwner === runtimeOwner;
        pendingOpen.current = null; carryVisible.current = null;
        if (requested || wasVisible) next.open();
        setClient(next);
        return () => {
            carryVisible.current = next.getSnapshot().visible ? { userId, runtimeOwner } : null;
            next.dispose();
            setClient(null);
        };
    }, [userId, runtimeOwner, conversationKey, registry]);
    const open = (hostKey?: string) => {
        if (!userId) throw new Error('AI 助手尚未就绪');
        if (hostKey && !registry.activate(hostKey)) throw new Error('当前编辑器的 Agent 上下文已释放');
        const host = registry.current(), owner = host.runtimeOnly ? host.key : host.projectId ? 'project:' + host.projectId : '';
        if (!client || owner !== clientOwner.current) pendingOpen.current = { userId, key: host.key };
        else { pendingOpen.current = null; client.open(); }
    };
    return <Context value={{ client, register: registry.register, host: registry.current, activate: registry.activate, open }}>
        {children}
        <UIProvider portalContainer={registered?.portalContainer || inheritedPortal}>
            <Suspense fallback={null}>
                {userId && <AgentRuntime connect={connect} client={client} host={registry.current} userId={userId} canChooseModel={canChooseModel}
                    receiveTasks={Boolean(conversationKey && !runtimeOwner && clientOwner.current === conversationKey)}
                    showShell={!hidden || Boolean(registered?.runtimeOnly)} shellKey={userId + ':' + runtimeOwner + ':' + (conversationKey || '')} />}
            </Suspense>
        </UIProvider>
    </Context>;
}
export function AgentLayout() {
    const { user } = useAuth(), location = useLocation(), navigate = useNavigate();
    const admin = user?.isSuperAdmin === true || user?.isSuperAdmin === 1;
    const permissions = useResource('agent-permissions:' + user?.id, signal => requestData<PermissionNode[]>('/organization/role/userPermissions', { params: { userId: user?.id }, signal }), Boolean(user) && !admin);
    const fallback = useRef<AgentHost>(null!);
    const dataScope = /\/glrich\/(?:data|datasource)/.test(location.pathname);
    fallback.current = { key: dataScope ? 'data' : 'workspace', label: dataScope ? '数据工作区' : '项目工作区',
        request: async input => ({ input, scope: dataScope ? 'DATA' : 'PROJECT', context: { source: 'GLOBAL_CHAT', editorKind: 'project', route: location.pathname + location.search, locale: navigator.language,
            ...(dataScope ? {} : { availableActions: ['project.page_open', templateMarketTool] }) } }),
        local: async (input, signal) => {
            const navigation = workspaceNavigationCommand(input);
            if (!navigation) return null;
            signal?.throwIfAborted();
            await navigate(navigation.path);
            return '已跳转' + navigation.target + '，权限以页面显示为准。';
        },
        execute: async (call, _run, signal) => {
            signal.throwIfAborted();
            if (call.toolName === templateMarketTool && call.riskLevel === 'READ') {
                return openTemplateMarket(call.input.keyword, async path => { await navigate(path); });
            }
            if (call.toolName === 'project.template') throw new Error('「设为模板」需在项目中枢操作。查找已有模板可发送「打开模板库」，并在市场输入关键词。');
            if (call.toolName === 'project.page_open') {
                const target = String(call.input.target || call.input.name || '');
                const path = workspacePagePath(target);
                if (path) { await navigate(path); return { accepted: true, target }; }
            }
            throw new Error('当前工作区尚未接入该操作：' + call.toolName);
        } };
    const hiddenPreview = /\/glrich\/(?:chart\/preview|w3d-preview|share)\//.test(location.pathname);
    return <AgentScope userId={user?.id || ''} fallbackHost={fallback.current} hidden={hiddenPreview} canChooseModel={admin || Boolean(permissions.data && platformAccess(permissions.data))}>
        <Suspense fallback={<div className="app-loading"><Spinner label="正在加载页面" /></div>}>
            <Outlet />
        </Suspense>
    </AgentScope>;
}
