import { chatTools, chatSession, requestReferenceAssets } from './platform';
import { tableComparisons } from './comparisons';
import { Fragment, lazy, Suspense, useCallback, useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { Blocks, Database, PanelLeft, Plus, Paperclip, Send, SlidersHorizontal, Sparkles, Square, X } from 'lucide-react';
import { Button, FloatingPanel, IconButton, Select, Spinner, usePortalContainer, type PanelPosition, type PanelSize } from '@w3d/ui';
import { updateAgentConversation, fetchAgentModels } from '../../api/agent';
import { desktopAgentAvailable, desktopTabs, workspaceHref } from '../../desktop/tabs';
import { registerReceiver, type Destination } from '../../desktop/handoff';
import { libraryEvent } from '../../desktop/library/api';
import { extensionRequest, type Connection } from '../../desktop/extensions/api';
import { ConversationList } from './Conversations';
import { useResource } from '../data/useResource';
import { clipboardImages, isAgentImage, useAgentAttachments } from './attachments';
import type { AgentClient } from '@w3d/agent-react/core/client';
import type { AgentAvailability, AgentHost } from '@w3d/agent-react/core/types';
import { AgentPlan, planShowsError } from '@w3d/agent-react/Plan';
import { AgentLauncher } from '@w3d/agent-react/Launcher';
import { AgentMarkdown } from '@w3d/agent-react/messages/Markdown';
import { ClarificationForm } from './messages/Clarification';
import { SelectionContext } from '@w3d/agent-react/messages/Selection';
import { useChatConversation } from '@w3d/agent-react/chat/useConversation';
import { ChatBody, ChatComposer } from '@w3d/agent-react/chat/View';
import { useSceneDesignState } from '@w3d/agent-react/artifacts/scene/state';
import { AgentComposerInput } from '@w3d/agent-react/composer/Input';
import { useCommands } from './composer/Commands';
import { asksForBlender, generating, useModeling } from './composer/modeling';
import { ModelCards } from './composer/ModelCards';
import { useAgentDock } from './dock';
import { HeaderActions, useActivity, useTaskFocus } from './desktop/Activity';
import { ComposerBar, ContextLine } from '@w3d/agent-react/desktop/Controls';
import { ThreadMessage, Welcome } from '@w3d/agent-react/desktop/Thread';
import { useThreadScroll } from './desktop/scroll';
import '@w3d/agent-react/style.css';
import './desktop/chat.css';
const HttpDraftReview = lazy(() => import('./artifacts/HttpReview').then(module => ({ default: module.HttpDraftReview })));
const BindingDraftReview = lazy(() => import('./artifacts/binding/Review').then(module => ({ default: module.BindingDraftReview })));
const DashboardReview = lazy(() => import('./artifacts/dashboard/Review').then(module => ({ default: module.DashboardReview })));
const CustomDraftReview = lazy(() => import('./artifacts/custom/Review').then(module => ({ default: module.CustomDraftReview })));
const CombinationDraftReview = lazy(() => import('./artifacts/combination/Review').then(module => ({ default: module.CombinationDraftReview })));
const SceneDesignReview = lazy(() => import('@w3d/agent-react/artifacts/scene/Review').then(module => ({ default: module.SceneDesignReview })));
const noSubscribe = () => () => undefined, readyAvailability: AgentAvailability = { phase: 'ready', message: '' }, getReadyAvailability = () => readyAvailability;

type AgentPanelPosition = PanelPosition & { size?: PanelSize };

function initialPosition(key: string, desktop: boolean): AgentPanelPosition {
    try {
        const value = JSON.parse(localStorage.getItem(key) || 'null') as AgentPanelPosition | null;
        if (value && Number.isFinite(value.x) && Number.isFinite(value.y)) {
            const size = value.size;
            return { x: value.x, y: value.y, size: size && Number.isFinite(size.width) && size.width > 0 && Number.isFinite(size.height) && size.height > 0 ? size : undefined };
        }
    } catch { /* 旧位置损坏时使用视口内默认位置。 */ }
    return { x: Math.max(8, innerWidth - (desktop ? 510 : 730)), y: Math.max(8, innerHeight - 660) };
}
function RuntimeControls({ control }: { control: NonNullable<AgentHost['runtime']> }) {
    const state = useSyncExternalStore(control.subscribe, control.getSnapshot);
    if (!state.ongoingRunIds.length && !state.gesture && !state.error) return null;
    return <section className="react-agent-runtime-controls" aria-label="当前场景运行控制">
        {state.ongoingRunIds.length > 0 && <p role="status">场景控制仍在运行。<Button size="sm" onClick={control.stop}><Square size={12} />停止场景控制</Button></p>}
        {state.gesture && <Button size="sm" onClick={event => { void control.confirmGesture(event.nativeEvent); }}>{state.gesture.message}</Button>}
        {state.error && <p role="alert" className="form-error">{state.error}</p>}
    </section>;
}
export function AgentShell({ client, host, userId, canChooseModel, receiveTasks }: { client: AgentClient; host: () => AgentHost; userId: string; canChooseModel: boolean; receiveTasks?: boolean }) {
    const state = useSyncExternalStore(client.subscribe, client.getSnapshot), portal = usePortalContainer(), positionKey = 'mogl.react.agent.position.v1:' + userId;
    const desktop = desktopAgentAvailable(), [tools] = useState(chatTools);
    const [position, setPosition] = useState(() => initialPosition(positionKey, desktop)), [modelId, setModelId] = useState('');
    const savePosition = (next: PanelPosition, size = position.size) => {
        const value = { ...next, size };
        setPosition(value);
        localStorage.setItem(positionKey, JSON.stringify(value));
    };
    const [sidebar, setSidebar] = useState(!desktop), [managing, setManaging] = useState(false), [view, setView] = useState<'recent' | 'archived'>('recent');
    const [listVersion, setListVersion] = useState(0);
    const input = state.draftText, setInput = client.setDraftText;
    const launcher = useRef<HTMLButtonElement>(null), surface = useRef<HTMLDivElement>(null), fileInput = useRef<HTMLInputElement>(null), composerInput = useRef<HTMLTextAreaElement>(null), previouslyVisible = useRef(false);
    const activeRun = state.run && ['CREATED', 'PLANNING', 'READY', 'AWAITING_CONFIRMATION', 'EXECUTING', 'VERIFYING'].includes(state.run.status);
    const latestMessage = state.messages.at(-1);
    const question = !state.archivedAt && latestMessage?.role === 'assistant' && latestMessage.runId === state.run?.id
        ? state.run?.plan?.clarification : undefined;
    const blockedRequest = Boolean(state.pending || state.pendingContinuation);
    const currentHost = host();
    const reference = state.componentReference;
    const editorInstanceId = currentHost.pageTarget?.editorInstanceId;
    const referenceOutsideHost = Boolean(reference && (reference.hostKey !== currentHost.key || reference.editorInstanceId !== currentHost.pageTarget?.editorInstanceId));
    const availability = useSyncExternalStore(currentHost.availability?.subscribe || noSubscribe, currentHost.availability?.getSnapshot || getReadyAvailability), unavailable = availability.phase !== 'ready';
    const sceneState = useSceneDesignState(currentHost.sceneDesign), working = state.submitting || state.executing || state.stopping || state.approving || state.restoring || state.applyingArtifact || state.continuing || state.loadingExecution || sceneState.busy;
    const [mode, setMode] = useState<'agent' | 'chat'>('agent');
    const chat = useChatConversation(host, userId, { ...chatSession, desktop }), chatMode = mode === 'chat' && (desktop || Boolean(currentHost.chatContext)), chatBusy = chat.state.busy || chat.state.listing;
    const modeling = useModeling(currentHost, client, userId, state.draftKey, state.conversationId, state.visible && !chatMode);
    const [wide, setWide] = useState(false), [floating, setFloating] = useState(false);
    const dock = useAgentDock(currentHost.key, state.visible, wide, floating);
    const target = dock.target || portal;
    const contextName = currentHost.caption || currentHost.label;
    const modelTask = modeling.tasks.find(generating);
    const taskState = chat.state.busy ? '正在问答' : modelTask ? '正在建模' : state.stopping ? '正在停止'
        : state.run?.status === 'AWAITING_CONFIRMATION' ? '待确认' : state.submitting ? '正在规划'
        : state.executing || state.continuing || state.applyingArtifact || sceneState.busy ? '正在执行'
        : state.run?.status === 'READY' ? '等待执行' : activeRun ? '进行中' : blockedRequest ? '待恢复' : '';
    const tasks = useActivity(desktop, client, contextName, taskState);
    const [chatDrafts, setChatDrafts] = useState<Record<string,string>>({});
    const chatKey = currentHost.key + ':' + (chat.state.conversationId || 'new');
    const chatText = chatDrafts[chatKey] || '';
    const setChatText = (text: string) => setChatDrafts(before => ({ ...before, [chatKey]: text }));
    const visibleMessages = chatMode ? chat.state.messages : state.messages;
    const historyOpen = desktop && sidebar;
    const { away, unread, latest } = useThreadScroll(surface, target, state.visible && !historyOpen,
        chatMode ? chatKey : state.draftKey, [visibleMessages.at(-1)?.id, visibleMessages.at(-1)?.content.length, state.run?.status, state.artifact?.key].join(':'), visibleMessages[0]?.id);
    const jump = useCallback(() => {
        if (desktop) setSidebar(false);
        requestAnimationFrame(() => {
            const card = surface.current?.querySelector<HTMLElement>('.agent-placement[data-active]')
                ?? surface.current?.querySelector<HTMLElement>('.react-agent-approval, .react-agent-plan');
            if (card) card.scrollIntoView({ block: 'nearest' }); else latest();
        });
    }, [desktop, latest]);
    useTaskFocus(jump);
    const [menuTicket, setMenuTicket] = useState(0);
    const busy = managing || working || modeling.busy;
    const newConversationBlocked = busy || !client.canStartConversation();
    const composerBlocked = busy || unavailable || Boolean(activeRun) || blockedRequest;
    const [revision, refreshLibrary] = useState(0);
    const [skillId, chooseSkill] = useState(''), [pluginId, choosePlugin] = useState('');
    const [planOnly, setPlanOnly] = useState(false);
    const models = useResource('agent-models:' + userId + ':' + revision, fetchAgentModels, state.visible && (desktop || canChooseModel && !chatMode));
    const plugins = useResource('agent-connections:' + userId + ':' + revision, signal => extensionRequest<Connection[]>('', 'GET', undefined, signal), desktop && state.visible);
    useEffect(() => {
        if (!desktop) return;
        const refresh = () => refreshLibrary(value => value + 1);
        window.parent.addEventListener(libraryEvent, refresh);
        return () => window.parent.removeEventListener(libraryEvent, refresh);
    }, [desktop]);
    useEffect(() => { chooseSkill(''); choosePlugin(''); }, [userId, currentHost.key, state.draftKey]);
    const attachments = useAgentAttachments(userId, state.draftKey, client.recordDraftFiles, async () => { const context = await host().request(''); return { ...(context.projectId ? { projectId: context.projectId } : {}), ...(state.conversationId ? { conversationId: state.conversationId } : {}) }; }, client.reportError);
    useEffect(() => {
        if (!state.composerDraft) return;
        setInput(state.composerDraft.text);
        const frame = requestAnimationFrame(() => {
            const input = composerInput.current;
            input?.focus({ preventScroll: true }); input?.setSelectionRange(input.value.length, input.value.length);
        });
        return () => cancelAnimationFrame(frame);
    }, [state.composerDraft?.id]);
    useEffect(() => {
        if (!reference || referenceOutsideHost || !state.visible) return;
        setMode('agent');
        const frame = requestAnimationFrame(() => composerInput.current?.focus({ preventScroll: true }));
        return () => cancelAnimationFrame(frame);
    }, [reference, referenceOutsideHost, state.visible, busy, activeRun, blockedRequest]);
    const modelKey = desktop ? 'glrich.agent.model:' + userId + ':' + state.draftKey : 'mogl.react.agent.model.v1:' + userId;
    useEffect(() => { if (!models.data) return; const saved = (desktop ? sessionStorage : localStorage).getItem(modelKey), options = models.data.models || [];
        if (desktop) { setModelId(saved === 'site-default' ? '' : saved || models.data.activeModelId || ''); return; }
        setModelId(options.some(item => item.id === saved && item.enabled) ? saved! : options.find(item => item.id === models.data?.activeModelId && item.enabled)?.id || options.find(item => item.enabled)?.id || '');
    }, [models.data, desktop, modelKey]);
    const prepareTask = useRef<(task: Destination) => 'wait' | 'edit' | 'blender'>(() => 'wait');
    prepareTask.current = task => {
        if (models.loading) return 'wait';
        if (!models.data || task.modelId && !models.data.models.some(model => model.enabled && model.id === task.modelId)) throw new Error('目标页签无法使用所选模型，请刷新模型目录');
        if (busy || chatBusy || attachments.items.length || skillId || pluginId || modeling.current.blender || modeling.current.skills.length) throw new Error('请先处理目标页签中的附件、插件或未完成任务');
        if (task.skill && !models.data.skills?.some(skill => skill.id === task.skill)) throw new Error('所选技能已停用或卸载');
        setMode('agent'); setSidebar(false); setPlanOnly(false);
        setModelId(task.modelId || '');
        sessionStorage.setItem(modelKey, task.modelId || 'site-default');
        if (currentHost.modeling && asksForBlender(task.input)) {
            modeling.prepare(task.skill ? [task.skill] : []);
            setInput(task.input);
            return 'blender';
        }
        return 'edit';
    };
    useEffect(() => {
        if (desktop && receiveTasks) return registerReceiver(userId, client, host, task => prepareTask.current(task));
    }, [desktop, receiveTasks, userId, client, host, currentHost.key, editorInstanceId]);
    useEffect(() => {
        if (desktop || !state.visible) return;
        const panel = surface.current?.querySelector<HTMLElement>('.react-agent-panel');
        if (!panel) return;
        const observer = new ResizeObserver(() => { if (panel.clientWidth < 570) setSidebar(false); });
        observer.observe(panel);
        return () => observer.disconnect();
    }, [desktop, state.visible]);
    useEffect(() => {
        if (state.visible) {
            const composer = composerInput.current;
            const handle = surface.current?.querySelector<HTMLButtonElement>('.mogl-floating-panel-handle');
            if (!previouslyVisible.current || document.activeElement === handle) {
                (composer && !composerBlocked ? composer : handle)?.focus({ preventScroll: true });
            }
        } else if (previouslyVisible.current) {
            (launcher.current ?? document.querySelector<HTMLButtonElement>('[data-scene-agent-trigger]'))?.focus({ preventScroll: true });
        }
        previouslyVisible.current = state.visible;
    }, [state.visible, composerBlocked]);
    useEffect(() => { if (!state.visible || !state.run || !['PLANNING', 'EXECUTING', 'VERIFYING'].includes(state.run.status) || state.executing) return;
        let pending = false; const timer = setInterval(() => { if (!pending) { pending = true; void client.refresh().finally(() => { pending = false; }); } }, 1500); return () => clearInterval(timer);
    }, [client, state.visible, state.run?.id, state.run?.status, state.executing]);
    const changeKey = 'mogl.react.agent.conversation-change:' + userId;
    const notifyChanged = (id: string) => localStorage.setItem(changeKey, JSON.stringify({ id, version: crypto.randomUUID() }));
    useEffect(() => {
        const changed = (event: StorageEvent) => {
            if (event.key !== changeKey || !event.newValue) return;
            setListVersion(value => value + 1);
            const current = client.getSnapshot();
            if (current.visible && !current.submitting && !current.restoring && !current.executing && JSON.parse(event.newValue).id === current.conversationId) void client.restore();
        };
        window.addEventListener('storage', changed);
        return () => window.removeEventListener('storage', changed);
    }, [client, changeKey]);
    const closeNarrowSidebar = () => { if (desktop || (surface.current?.querySelector('.react-agent-panel')?.clientWidth || 0) < 570) setSidebar(false); };
    const newConversation = () => {
        client.newConversation(); setView('recent'); closeNarrowSidebar();
        requestAnimationFrame(() => composerInput.current?.focus());
    };
    const restoreCurrent = async () => {
        if (!state.conversationId) return;
        setManaging(true);
        try {
            const row = await updateAgentConversation(state.conversationId, { archived: false });
            client.conversationUpdated(row); notifyChanged(row.id); setView('recent'); setListVersion(value => value + 1);
        } catch (error) { client.reportError(error); } finally { setManaging(false); }
    };
    const send = async (text: string, withAttachments: boolean) => {
        if (state.archivedAt || busy || unavailable || chatBusy || activeRun || blockedRequest || withAttachments && (referenceOutsideHost || attachments.items.some(item => item.phase !== 'ready'))) return;
        const componentReference = withAttachments ? reference : undefined;
        const draftOwner = state.draftKey;
        const files = withAttachments ? attachments.items.map(item => item.attachmentId!) : [];
        if (desktop && !models.data) { client.reportError(new Error(models.error || '模型目录正在刷新，请稍后发送')); return; }
        if (stale) { client.reportError(new Error('当前模型不可用，请重新选择')); return; }
        if (planOnly && (pluginId || modeling.current.blender)) { client.reportError(new Error('仅规划时请移除外部插件，或切换为执行')); return; }
        if (withAttachments && pluginId) {
            if (files.length || reference) { client.reportError(new Error('请先移除编辑附件与组件引用，再使用外部插件')); return; }
            setMode('chat');
            const sent = await chat.client?.send(text, { extensionId: pluginId, modelId: modelId || undefined, skillId: skillId || undefined });
            if (sent) { if (client.getSnapshot().draftText === text) setInput(''); choosePlugin(''); chooseSkill(''); }
            return;
        }
        const useBlender = desktop && !planOnly && currentHost.modeling && !modeling.current.blender && asksForBlender(text);
        if (withAttachments && useBlender && !modeling.catalog?.enabled) {
            modeling.prepare(skillId ? [skillId] : []); chooseSkill(''); return;
        }
        const clearOnStart = desktop && withAttachments && !reference && !imageOnly;
        if (clearOnStart) setInput('');
        const sent = withAttachments && (modeling.current.blender || useBlender)
            ? await modeling.start(text, modelId || undefined, files, useBlender ? (skillId ? [skillId] : []) : undefined)
            : await client.send(text, modelId || undefined, files, false, undefined, { componentReference, autoExecute: !planOnly, skillIds: withAttachments ? modeling.current.skills : undefined, desktopSkillId: skillId || undefined });
        if (!sent && clearOnStart && client.getSnapshot().draftKey === draftOwner && !client.getSnapshot().draftText) setInput(text);
        if (sent && withAttachments && client.getSnapshot().draftKey === draftOwner && client.getSnapshot().componentReference === componentReference) {
            if (!clearOnStart && client.getSnapshot().draftText === input) setInput('');
            attachments.clear();
            modeling.clear();
            chooseSkill('');
        }
    };
    const imageOnly = !input.trim() && !reference && Boolean(currentHost.prepareDashboard) && attachments.items.length > 0 && attachments.items.every(item => isAgentImage(item.file));
    const submit = (event?: FormEvent) => {
        event?.preventDefault();
        void send(imageOnly ? '根据设计图生成当前页草稿' : input, true);
    };
    const choices = [
        ...modeling.choices.map(item => ({ ...item, select: () => { choosePlugin(''); chooseSkill(''); item.select(); } })),
        ...(models.data?.skills || []).filter(item => item.module !== 'Blender' || !currentHost.modeling).map(item => ({
            key: 'skill-' + item.id, label: item.name, detail: '技能 · ' + item.version + ' · ' + item.description,
            select: () => { modeling.clear(); chooseSkill(item.id); },
        })),
        ...(plugins.data || []).filter(item => item.profile !== 'blender' || !currentHost.modeling).map(item => ({
            key: 'plugin-' + item.id, kind: 'plugin' as const, label: item.name, detail: '插件 · ' + (item.enabled ? item.program : '已停用 · 前往管理'),
            select: () => {
                if (!item.enabled) { desktopTabs()?.open(workspaceHref('/glrich/desktop/extensions'), '插件扩展'); return; }
                modeling.clear(); choosePlugin(item.id);
            },
        })),
    ];
    const modelOptions = (models.data?.models || []).map(item => ({ value: item.id, label: item.defaultModel, disabled: !item.enabled }));
    const stale = desktop && modelId && models.data && !modelOptions.some(option => option.value === modelId);
    const modelBlocked = desktop && (!models.data || Boolean(stale));
    const chatModel = desktop ? modelId || undefined : undefined;
    if (desktop) {
        modelOptions.unshift({ value: 'site-default', label: '站点默认', disabled: false });
        if (stale) modelOptions.unshift({ value: modelId, label: '模型已不可用，请重新选择', disabled: true });
        modelOptions.push({ value: 'manage-providers', label: '管理模型…', disabled: false });
    }
    const selectModel = (value: string) => {
        if (desktop && value === 'manage-providers') { desktopTabs()?.open(workspaceHref('/glrich/desktop/providers'), '模型供应商'); return; }
        setModelId(desktop && value === 'site-default' ? '' : value);
        (desktop ? sessionStorage : localStorage).setItem(modelKey, value);
    };
    const currentModel = models.data?.models.find(option => option.id === modelId);
    const modeValue = chatMode ? 'chat' : planOnly ? 'plan' : 'execute';
    const selectMode = (value: string) => {
        setSidebar(false);
        setMode(value === 'chat' ? 'chat' : 'agent');
        if (value !== 'chat') setPlanOnly(value === 'plan');
        requestAnimationFrame(() => composerInput.current?.focus({ preventScroll: true }));
    };
    const edit = (text: string) => {
        const prior = chatMode ? chatText : input;
        if (prior.trim() && text !== prior && !window.confirm('替换输入框中尚未发送的草稿？')) return;
        if (chatMode) setChatText(text); else setInput(text);
        requestAnimationFrame(() => composerInput.current?.focus({ preventScroll: true }));
    };
    const picker = (canChooseModel || desktop) && modelOptions.length ? <Select label="Agent 使用模型" value={modelId || 'site-default'}
        className={desktop ? 'agent-model-select' : undefined}
        valueContent={desktop && currentModel ? <span title={currentModel.defaultModel}>{currentModel.defaultModel.split(' / ').at(-1)}</span> : undefined}
        disabled={busy || chatBusy || Boolean(activeRun)} options={modelOptions} onValueChange={selectModel} /> : <small className="muted">使用平台默认模型</small>;
    const slash = useCommands({
        client, chat, chatMode, host: currentHost, models: modelOptions, modelId, selectModel, managing, setManaging,
        newConversation, conversationChanged: id => { notifyChanged(id); setListVersion(value => value + 1); },
        activeProjectView: () => { setView('recent'); closeNarrowSidebar(); },
        sidebar, toggleSidebar: () => setSidebar(value => !value), planOnly, togglePlan: () => setPlanOnly(value => !value),
        attach: () => fileInput.current?.click(), connections: plugins.data || [], refreshConnections: plugins.reload,
    });
    const canManage = !composerBlocked && !chatBusy && !state.archivedAt;
    const canChat = !!chat.client && !chatBusy && !managing && !modelBlocked;
    const showStop = !!(state.submitting || state.executing || state.continuing || state.stopping || blockedRequest || sceneState.busy || modelTask
        || state.run && ['READY','PLANNING','VERIFYING','EXECUTING','CREATED'].includes(state.run.status));
    const stop = () => {
        if (modelTask) void modeling.act(modelTask, 'cancel');
        else if (sceneState.busy) currentHost.sceneDesign?.stop();
        else void client.stop();
    };
    const toggleHistory = () => {
        if (chatMode && !sidebar) void chat.client?.list();
        setSidebar(value => !value);
    };
    const header = desktop && <HeaderActions tasks={tasks} history={sidebar} toggleHistory={toggleHistory}
        blocked={chatMode ? !canChat : newConversationBlocked}
        onNew={() => {
            if (chatMode) { chat.client?.newConversation(); setSidebar(false); }
            else newConversation();
        }}
        docked={!!dock.target} toggleDock={dock.available ? () => setFloating(value => !value) : undefined}
        wide={wide} resize={() => setWide(value => !value)} />;
    const planMessage = desktop && state.run ? [...state.messages].reverse().find(row => row.runId === state.run?.id && row.role === 'assistant') : null;
    const run = state.run;
    const onSwitchModel = () => {
        const picker = surface.current?.querySelector<HTMLButtonElement>('.agent-model-select');
        picker?.focus();
        picker?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    };
    const plan = !state.archivedAt && run && <AgentPlan comparisons={tableComparisons(run)} key={run.id} run={run} client={client} busy={busy || unavailable}
        state={state} unavailable={unavailable} desktop={desktop} onSwitchModel={onSwitchModel} onEditInput={edit}
        targetLabel={run.projectId === currentHost.projectId && (run.pageUid ?? null) === (currentHost.pageTarget?.pageUid ?? null) ? contextName : undefined} />;
    const canDraft = desktop && !state.restoring && !managing && !unavailable;
    const composer = <form className="react-agent-composer" onSubmit={submit}
        onPaste={event => {
            if (composerBlocked) return;
            const images = clipboardImages(event.clipboardData);
            if (!images.length) return;
            event.preventDefault();
            event.stopPropagation();
            attachments.add(images);
        }}
        onDragOver={event => { if (event.dataTransfer.types.includes('Files')) event.preventDefault(); }}
        onDrop={event => { if (event.dataTransfer.files.length) { event.preventDefault(); if (!composerBlocked) attachments.add([...event.dataTransfer.files]); } }}>
        <fieldset className="react-agent-composer-fields" disabled={unavailable}>
        {currentHost.selection && <SelectionContext key={currentHost.key} selection={currentHost.selection} disabled={busy || chatBusy || modelBlocked || Boolean(activeRun) || blockedRequest || Boolean(currentHost.chatContext) && !chat.client} onAsk={question => { if (host().key !== currentHost.key) return; if (currentHost.chatContext) { setMode('chat'); void chat.client?.send(question, { modelId: chatModel }); } else void send(question, false); }} />}
        {referenceOutsideHost && <p className="form-error" role="status">组件引用属于其他页面或档案。请返回原页面和档案，或删除输入框中的引用。</p>}
        {state.selectedData && <div className="react-agent-selection" aria-label="引用数据">
            <span title={state.selectedData.name}>数据：{state.selectedData.name}</span>
            <IconButton type="button" label="移除数据引用" size="sm" variant="ghost" onClick={() => client.selectData(undefined)}><X size={14} /></IconButton>
        </div>}
        {attachments.items.length > 0 && <ul className="react-agent-attachments" aria-label="待发送附件">{attachments.items.map(item => <li key={item.key}>{item.preview && <img src={item.preview} alt="附件预览" />}<div><strong>{item.file.name}</strong><small>{item.phase === 'uploading' ? '上传 ' + item.progress + '%' : item.phase === 'parsing' ? '解析中…' : item.phase === 'ready' ? '已就绪' : item.error}</small></div>{item.phase === 'failed' && <Button size="sm" disabled={busy} onClick={() => attachments.retry(item)}>重试</Button>}<IconButton label={'移除附件 ' + item.file.name} disabled={busy} onClick={() => attachments.remove(item.key)}><X size={14} /></IconButton></li>)}</ul>}
        {state.dashboardRefinement && <p className="muted" role="status">正在细化 {state.dashboardRefinement.candidateKey} 方案 · {state.dashboardRefinement.candidateCount} 套方案<Button type="button" size="sm" variant="ghost" disabled={busy || blockedRequest} onClick={client.cancelDashboardRefinement}>退出细化</Button></p>}
        {(modeling.current.blender || modeling.current.skills.length > 0) && <div className="agent-skill-chips" aria-label="本轮技能与插件">
            {modeling.current.blender && <Button type="button" size="sm" onClick={() => setMenuTicket(value => value + 1)}>Blender · {modeling.current.parent ? '调整源稿' : modeling.current.skills.length ? '指定技能' : '自动匹配技能'}</Button>}
            {modeling.current.skills.map(id => <Button key={id} type="button" size="sm" title="移除此技能" onClick={() => modeling.toggle(id, modeling.current.blender)}>
                {modeling.catalog?.skills.find(item => item.id === id)?.name || modeling.siteSkills.find(item => item.id === id)?.title || id}<X size={12} /></Button>)}
            {modeling.current.blender && !modeling.catalog?.enabled && <Button type="button" size="sm" disabled={busy} onClick={() => void modeling.enable()}>启用 Blender</Button>}
            <IconButton type="button" size="sm" label="清除本轮选择" onClick={modeling.clear}><X size={14} /></IconButton>
        </div>}
        {modeling.error && <p className="form-error" role="alert">{modeling.error}</p>}
        {desktop && models.error && <small role="alert" className="form-error">{models.error}</small>}
        {(skillId || pluginId) && <div className="agent-skill-chips">
            {skillId && <Button type="button" size="sm" onClick={() => chooseSkill('')}>{models.data?.skills?.find(skill => skill.id === skillId)?.name || '当前技能'}<X size={14} /></Button>}
            {pluginId && <Button type="button" size="sm" onClick={() => choosePlugin('')}>{plugins.data?.find(item => item.id === pluginId)?.name || '当前插件'}<X size={14} /></Button>}
        </div>}
        <AgentComposerInput desktop={desktop} requestAssets={requestReferenceAssets} key={state.draftKey + ':' + currentHost.key} host={currentHost} inputRef={composerInput} label="向 AI 助手提问" choices={choices} menuTicket={menuTicket} commands={slash.commands}
            placeholder={desktop ? '描述你的目标，/ 打开命令，@ 引用资源，$ 选择技能' : '描述你的目标，/ 选择上下文或技能，@ 引用组件或资源'} value={input}
            enabled={state.visible && !historyOpen && !composerBlocked} disabled={composerBlocked && !canDraft} onInput={setInput} onSubmit={submit}
            onComponent={editorInstanceId ? (component, range) => {
                try { return client.referenceComponent({ id: component.id, name: component.name, hostKey: currentHost.key, editorInstanceId }, range); }
                catch (error) { client.reportError(error); }
            } : undefined} />
        <input ref={fileInput} aria-label="选择 Agent 附件" className="mogl-visually-hidden" type="file" multiple accept=".png,.jpg,.jpeg,.webp,.pdf,.docx,.txt,.md,.markdown,.yaml,.yml,.csv,.json,.xlsx" disabled={busy} onChange={event => { attachments.add([...event.target.files || []]); event.target.value = ''; }} />
        {desktop ? <ComposerBar mode={modeValue} selectMode={selectMode} picker={picker} menu={() => setMenuTicket(value => value + 1)}
            stop={showStop ? stop : undefined} stopping={state.stopping || sceneState.applying || Boolean(modelTask && modeling.busy)} canChoose={!composerBlocked && !chatBusy}
            sendLabel={imageOnly ? '生成草稿' : '发送'} disabled={composerBlocked || modelBlocked || referenceOutsideHost || (!input.trim() && !imageOnly) || attachments.items.some(item => item.phase !== 'ready')} />
        : <div className="react-agent-composer-actions">
            {currentHost.choosePageData && <IconButton type="button" label="选择数据源" disabled={busy || Boolean(activeRun) || blockedRequest} onClick={currentHost.choosePageData}><Database size={16} /></IconButton>}
            <IconButton label="添加附件" disabled={busy || Boolean(activeRun) || blockedRequest} onClick={() => fileInput.current?.click()}><Paperclip size={16} /></IconButton>
            {choices.length > 0 && <IconButton type="button" label="技能与插件" disabled={composerBlocked} onClick={() => setMenuTicket(value => value + 1)}><Blocks size={16} /></IconButton>}
            {picker}
            <Button type="submit" variant="primary" size="sm" disabled={composerBlocked || modelBlocked || referenceOutsideHost || (!input.trim() && !imageOnly) || attachments.items.some(item => item.phase !== 'ready')}><Send size={14} />{imageOnly ? '生成草稿' : '发送'}</Button>
        </div>}
    </fieldset></form>;
    const session = <div className={'agent-session-layout' + (!chatMode && sidebar ? ' with-sidebar' : '')}>
                {!chatMode && <div className="agent-session-sidebar" hidden={!sidebar}><ConversationList client={client} projectId={currentHost.projectId || currentHost.pageTarget?.projectId}
                    activeId={state.conversationId} drafts={state.localDrafts} visible={state.visible && sidebar} blocked={busy || Boolean(activeRun) || blockedRequest} newBlocked={newConversationBlocked} onBusy={setManaging} managing={managing}
                    revision={(state.run?.status || '') + ':' + listVersion + ':' + state.submitting} view={view} setView={setView}
                    onNew={newConversation} onDelete={id => attachments.clear(client.forgetDraft(id))}
                    onSelect={closeNarrowSidebar} onChanged={notifyChanged} /></div>}
                <section className="agent-session-main" hidden={historyOpen && !chatMode}>
                {!desktop && !chatMode && <div className="agent-session-heading">
                    <IconButton label={sidebar ? '收起会话列表' : '展开会话列表'} aria-expanded={sidebar} variant="ghost" onClick={() => setSidebar(!sidebar)}><PanelLeft size={16} /></IconButton>
                    <strong title={state.conversationTitle}>{state.conversationTitle}</strong>
                    {activeRun && <Button size="sm" variant="ghost" onClick={() => surface.current?.querySelector('.react-agent-plan')?.scrollIntoView({ block: 'nearest' })}>{state.run?.status === 'AWAITING_CONFIRMATION' ? '查看待确认任务' : '查看当前任务'}</Button>}
                    {!sidebar && <IconButton label="新建会话" variant="ghost" disabled={newConversationBlocked} onClick={newConversation}><Plus size={16} /></IconButton>}
                </div>}
            <div className="react-agent-body"><div className="agent-thread">{!desktop && currentHost.chatContext && <div className="react-agent-mode" aria-label="对话模式"><Button size="sm" aria-pressed={!chatMode} disabled={busy || chatBusy || Boolean(activeRun) || blockedRequest} onClick={() => setMode('agent')}>Agent 模式</Button><Button size="sm" aria-pressed={chatMode} disabled={busy || chatBusy || Boolean(activeRun) || blockedRequest} onClick={() => setMode('chat')}>{desktop ? '问答与插件' : '普通问答'}</Button></div>}
            {chatMode ? <ChatBody tools={tools} managing={managing} desktopHistory={desktop ? historyOpen : undefined}
                closeHistory={closeNarrowSidebar} host={currentHost} edit={edit} branchAt={desktop && window.parent.__GLRICH_CHAT_API__ === 1 && canChat ? slash.branchAt : undefined}
                report={client.reportError} modelId={chatModel} modelBlocked={modelBlocked} key={currentHost.key} client={chat.client} state={chat.state} projectId={currentHost.projectId || currentHost.pageTarget?.projectId} /> : <>{!desktop && <div className="react-agent-controls">{(working || activeRun || blockedRequest) && <Button size="sm" disabled={state.stopping || state.applyingArtifact || sceneState.applying} onClick={() => { if (sceneState.busy) currentHost.sceneDesign?.stop(); else void client.stop(); }}><Square size={12} />{state.stopping ? '停止中…' : '停止'}</Button>}</div>}
            {state.hasEarlier && <Button size="sm" disabled={busy || state.loadingHistory} onClick={() => { void client.history(true); }}>{state.loadingHistory ? '读取中…' : '加载更早消息'}</Button>}
            {desktop && !state.archivedAt && !state.messages.length && !modeling.tasks.length && !state.restoring && !state.submitting &&
                <Welcome host={currentHost} chat={false} fill={edit} blocked={!canManage} />}
            {!desktop && !state.archivedAt && !state.messages.length && !state.restoring && <div className="react-agent-welcome"><Sparkles size={23} /><h2>{currentHost.runtimeOnly ? '当前场景 · 运行与业务' : '从当前工作区开始'}</h2><p>{currentHost.runtimeOnly ? '可以查询真实对象、定位目标并使用当前场景提供的运行能力。正式业务操作需要确认。' : '描述要完成的事情。我会读取上下文，展示计划与需要确认的更改。'}</p></div>}
            {unavailable && <p className="react-agent-availability" role="status">{availability.message || '当前场景会话尚未就绪'}</p>}
            {!desktop && !state.archivedAt && Boolean(host().shortcuts?.length) && <section className="react-agent-shortcuts" aria-label="当前工作区快捷操作">{host().shortcuts!.slice(0, 5).map(item => <Button key={item.input} size="sm" disabled={busy || unavailable || Boolean(activeRun) || blockedRequest} onClick={() => { void send(item.input, false); }}>{item.label}</Button>)}</section>}
            <div role="log" aria-live="polite" aria-relevant="additions" className="react-agent-messages">{state.messages.map((message, index) => {
                if (!desktop) return <article key={message.id} className={'react-agent-message is-' + message.role + (message.failed ? ' is-error' : '')}>
                <small>{message.role === 'user' ? '你' : 'AI 助手'}</small>
                {question && message === latestMessage && message.runId ? <ClarificationForm question={question} disabled={composerBlocked || modelBlocked} onAnswer={answer => { void client.answerClarification({ ...answer, runId: message.runId! }, modelId || undefined); }} /> : message.content && <AgentMarkdown content={message.content} />}
                {message.parts?.filter(part => part.type === 'image').map((part, index) => part.type === 'image' && (part.dataUrl || part.url) ? <img key={index} src={part.dataUrl || part.url} alt={'附件图像 ' + (index + 1)} loading="lazy" /> : null)}
                {!state.archivedAt && message.runId && message.runId !== state.run?.id && <Button size="sm" variant="ghost" disabled={busy || Boolean(activeRun)} onClick={() => { void client.loadRun(message.runId!); }}>查看任务</Button>}
            </article>;
                const thisRun = !!message.runId && run?.id === message.runId;
                const duplicate = !state.archivedAt && message.role === 'assistant' && (thisRun || !message.runId && message.failed && message === latestMessage) && planShowsError(state, message.content);
                const previous = state.messages[index - 1];
                const regenerate = message === latestMessage && message.role === 'assistant' && previous?.role === 'user'
                    && !previous.attachmentIds?.length && !previous.parts?.some(item => item.type === 'image') && canManage && !modelBlocked && !currentHost.runtimeOnly
                    ? () => { void client.send(previous.content, modelId || undefined, [], false, undefined, { autoExecute: false }); } : undefined;
                return <Fragment key={message.id}>
                    {question && message === latestMessage && message.runId ? <ClarificationForm question={question} disabled={composerBlocked || modelBlocked}
                        onAnswer={answer => { void client.answerClarification({ ...answer, runId: message.runId! }, modelId || undefined); }} />
                    : !duplicate && <ThreadMessage message={message} edit={canManage ? edit : undefined}
                        branch={canManage && models.data?.messageBranch && message.saved ? slash.branchAt : undefined} report={client.reportError} regenerate={regenerate}
                        inspect={canManage && message.runId && !thisRun && message.role === 'assistant' ? () => { void client.loadRun(message.runId!); } : undefined} />}
                    {message === planMessage && plan}
                </Fragment>;
            })}</div>
            <ModelCards model={modeling} blocked={Boolean(state.archivedAt) || unavailable || Boolean(activeRun) || working} focus={() => composerInput.current?.focus()} />
            {working && (!desktop || !state.run || state.submitting || state.restoring || state.stopping || state.applyingArtifact) && <p className="react-agent-progress" role="status"><Spinner />{state.restoring ? '正在恢复会话…' : state.applyingArtifact ? '正在保存审核后的更改…' : state.submitting ? '正在读取上下文并规划…' : state.approving ? '正在确认计划…' : state.stopping ? '正在停止任务…' : '正在执行并核对结果…'}</p>}
            {!state.archivedAt && (state.submitting || state.continuing) && state.retryNotice && <p role="status">{state.retryNotice}</p>}
            {!planMessage && plan}
            {host().runtime && <RuntimeControls control={host().runtime!} />}
            {!state.archivedAt && currentHost.sceneDesign && <Suspense fallback={<Spinner label="读取场景审核" />}><SceneDesignReview key={currentHost.key} controller={currentHost.sceneDesign} /></Suspense>}
            {!state.archivedAt && state.artifact && <Suspense fallback={<Spinner label="读取草稿" />}>{state.artifact.kind === 'combination' ? <CombinationDraftReview key={state.artifact.key} artifact={state.artifact} client={client} target={currentHost.combinationTarget} disabled={unavailable} /> : state.artifact.kind === 'custom' ? <CustomDraftReview key={state.artifact.key} artifact={state.artifact} client={client} /> : state.artifact.kind === 'http' ? <HttpDraftReview key={state.artifact.key} artifact={state.artifact} client={client} /> : state.artifact.kind === 'binding' ? <BindingDraftReview key={state.artifact.key} artifact={state.artifact} client={client} /> : <DashboardReview key={state.artifact.key} artifact={state.artifact} client={client} modelId={modelId || undefined} pageTarget={currentHost.pageTarget} disabled={unavailable} />}</Suspense>}
            {!state.archivedAt && (state.execution?.continuation.prompt || state.retryPrompt) && <details><summary>修复记录与提示词</summary>
                <pre className="agent-repair-prompt">{state.execution?.continuation.prompt || state.retryPrompt}</pre>
                <Button size="sm" onClick={() => { void navigator.clipboard.writeText(state.execution?.continuation.prompt || state.retryPrompt || '').catch(client.reportError); }}>复制修复提示词</Button>
            </details>}
            {state.error && (!desktop || !planShowsError(state, state.error)) && <p className="form-error" role="alert">{state.error}</p>}{state.pending && !busy && <Button size="sm" onClick={() => { void client.retry(); }}>重试同一请求</Button>}
            </>}
            </div></div>
            <footer hidden={historyOpen} className="mogl-floating-panel-footer">{slash.feedback}
                {desktop && <ContextLine target={contextName} away={away} unread={unread} latest={latest} jump={jump}
                    pending={chatMode ? undefined : taskState || undefined}
                    messages={visibleMessages} tokens={visibleMessages.at(-1)?.promptTokens} windowTokens={currentModel?.contextTokens}
                    compact={(chatMode ? canChat : canManage) ? slash.compact : undefined} />}
                {chatMode ? <ChatComposer tools={tools} requestAssets={requestReferenceAssets} inputRef={composerInput} selectMode={selectMode} commands={slash.commands} picker={picker} modelId={chatModel} modelBlocked={modelBlocked || managing} skills={models.data?.skills} key={currentHost.key} client={chat.client} state={chat.state} host={currentHost} enabled={state.visible && !historyOpen} input={chatText} onInput={setChatText} /> : state.archivedAt ? <div className="agent-archive-note">已归档 · 只读<Button size="sm" disabled={busy} onClick={() => void restoreCurrent()}>恢复并继续</Button></div> : composer}</footer>
                </section>
            </div>;
    const content = <div className={'react-agent-surface' + (desktop ? ' desktop-agent' : '') + (dock.target ? ' is-docked' : '')} data-agent-shell ref={surface}>
        {slash.dialog}
        {!state.visible && !dock.available && currentHost.launcher !== 'host' &&
            <AgentLauncher ref={launcher} onOpen={() => client.open()} busy={busy || chatBusy || Boolean(activeRun)} />}
        {dock.target ? <section className="react-agent-panel" aria-label="AI 助手">
            <header className="agent-dock-tabs">
                <button type="button" className="agent-dock-tab" aria-pressed disabled><Sparkles size={16} />助手</button>
                <button type="button" className="agent-dock-tab" aria-pressed={false} onClick={client.minimize}><SlidersHorizontal size={16} />属性</button>
                {header}
            </header>
            {session}
        </section> : <div hidden={!state.visible}><FloatingPanel title={desktop ? '助手' : 'AI 助手'} headerActions={header}
            active={state.visible} positionBoundary={portal?.closest<HTMLElement>('[role="dialog"]')}
            position={position} size={wide && desktop ? { width: 680, height: position.size?.height ?? 660 } : position.size}
            onPositionChange={savePosition} onResize={(size, next) => { setWide(false); savePosition(next, size); }}
            onMinimize={client.minimize} className="react-agent-panel">{session}</FloatingPanel></div>}
    </div>;
    return target ? createPortal(content, target) : content;
}
