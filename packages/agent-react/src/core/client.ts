import type { AgentTransport } from '../api/transport';
import type { DataRecord } from '@w3d/screen-core';
import type { AgentClientToolCall, AgentMessageResponse, AgentRunResponse, CompleteAgentClientStepRequest, CreateAgentRunRequest, PendingAgentContinuation } from '../api/types';
import { isReviewTool, normalizeArtifact } from '../artifacts/registry';
import { normalizeAgentDataBindingDraftInput, type AgentDataBindingDraft, type AgentDataBindingPlanningContext } from '../artifacts/binding/schema';
import { ArtifactCommitError, BindingCommitError } from './artifact-write';
import type { DashboardSelection, PreparedDashboard } from '../artifacts/dashboard/types';
import type { AgentDashboardDraftEnvelope } from '../artifacts/dashboard/schema';
import type { AgentClarificationReply, AgentRunRequestContext } from '../api/types';
import { normalizeCombinationDraft, type CombinationDraft } from '../artifacts/combination/schema';
import type { AgentArtifact, ConversationDraft, AgentComposerComponent, AgentHost, AgentMessage, AgentSnapshot, AgentStorage, DashboardDesignArtifact } from './types';
import { replaceDraftComponent, restoreDraftComponent, trackDraftComponent } from '../composer/component-mention';
import type { ComposerRange } from '../composer/references';

type Receipt = Omit<CompleteAgentClientStepRequest, 'clientInstanceId'>;
interface SubmissionState {
    runId?: string;
    pending?: CreateAgentRunRequest;
    pendingAutoExecute?: boolean;
    continuation?: PendingAgentContinuation;
    continuingArtifact?: { requestId: string; key: string };
    transportRetry?: { id: string; attempt: number };
}
interface Stored extends SubmissionState { recoveryEnabled?: boolean; conversationId?: string; heldSubmissions?: Record<string, SubmissionState>; receipts?: Record<string, Receipt>; executing?: { callId: string; runId: string; risk: string }; blockedWrites?: Record<string, string>; targets?: Record<string, string>; consumed?: Record<string, string>; artifactWrites?: Record<string, boolean>; dashboardReviews?: Record<string, { selection: DashboardSelection; answers: Record<string, string> }> }
export interface DesktopAgent {
    handoff: (input: string, user: string, signal: AbortSignal, modelId?: string, skill?: string) => Promise<string | null>;
}
const pendingStatuses = new Set(['CREATED', 'PLANNING', 'READY', 'AWAITING_CONFIRMATION', 'EXECUTING', 'VERIFYING']);
const messageOf = (error: unknown) => error instanceof Error ? error.message : String(error);
const statusOf = (error: unknown) => error && typeof error === 'object' && 'status' in error ? error.status : undefined;
const display = (row: AgentMessageResponse): AgentMessage => ({ id: row.id, role: row.role === 'user' ? 'user' : 'assistant', content: row.content || '', parts: row.parts, runId: row.runId || undefined, saved: true, promptTokens: row.usage?.promptTokens, attachmentIds: row.attachmentIds });

export function createAgentClient(options: { userId: string; clientInstanceId: string; storage: AgentStorage; identity: () => string; host: () => AgentHost; api: AgentTransport; desktop?: DesktopAgent; conversationKey?: string }) {
    const api = options.api, key = 'mogl.react.agent.v1:' + options.userId + (options.conversationKey ? ':' + options.conversationKey : ''), owner = options.identity();
    const executionHosts = new Map<string, AgentHost>();
    const dashboardHistory = new Map<string, { ownerKey: string; artifact: DashboardDesignArtifact }>();
    const readOnlyDashboards = new WeakSet<PreparedDashboard>();
    let stored: Stored;
    try { stored = JSON.parse(options.storage.getItem(key) || '{}') as Stored; } catch { stored = {}; }
    const draftStorage = (id: string | null) => id ? 'mogl.react.agent.draft:' + options.userId + ':' + id : key + ':draft:new';
    const readDraft = (id: string | null): ConversationDraft => {
        try { return restoreDraftComponent(JSON.parse(options.storage.getItem(draftStorage(id)) || '{"text":""}')); }
        catch { return { text: '' }; }
    };
    const unsentKey = key + ':unsent';
    const readUnsent = (): Record<string, ConversationDraft> => {
        try {
            const drafts: Record<string, ConversationDraft> = JSON.parse(options.storage.getItem(unsentKey) || '{}');
            return Object.fromEntries(Object.entries(drafts).map(([key, draft]) => [key, restoreDraftComponent(draft)]));
        } catch { return {}; }
    };
    const hasDraftFiles = new Set<string>();
    const draftOwners = new Map<string, string>();
    const initialDraft = readDraft(stored.conversationId || null);
    let state: AgentSnapshot = { localDrafts: readUnsent(), draftKey: initialDraft.ownerKey || stored.conversationId || crypto.randomUUID(), draftText: initialDraft.text, componentReference: initialDraft.componentReference, selectedData: initialDraft.selectedData, conversationTitle: '新会话', visible: false, submitting: false, executing: false, stopping: false, approving: false, restoring: false, loadingHistory: false, hasEarlier: false,
        messages: [], run: null, conversationId: stored.conversationId || null, pending: stored.pending || null, error: '', uncertain: Boolean(stored.executing?.risk === 'WRITE'), artifact: null, applyingArtifact: false,
        execution: null, loadingExecution: false, executionError: '', continuing: false, continuationError: '', continuationStopped: null, pendingContinuation: stored.continuation || null };
    const listeners = new Set<() => void>(), lifetime = new AbortController();
    let planning: AbortController | null = null, execution: AbortController | null = null, resultRequest: AbortController | null = null, stopped = false, restoring: Promise<void> | null = null, conversationGeneration = 0, historyBefore: string | undefined;
    let bindingContext: AgentDataBindingPlanningContext | null = null;
    const check = (signal = lifetime.signal) => { signal.throwIfAborted(); lifetime.signal.throwIfAborted(); if (owner !== options.identity()) throw new Error('登录身份已变化，旧任务已停止'); };
    const active = () => !lifetime.signal.aborted && owner === options.identity();
    const publish = (patch: Partial<AgentSnapshot>) => { if (!active()) return; state = { ...state, ...patch }; listeners.forEach(listener => listener()); };
    const currentDraft = (): ConversationDraft => ({ ownerKey: state.draftKey, text: state.draftText, selectedData: state.selectedData, componentReference: state.componentReference });
    const saveDraft = () => options.storage.setItem(draftStorage(state.conversationId), JSON.stringify(currentDraft()));
    const persist = () => options.storage.setItem(key, JSON.stringify(stored));
    const add = (content: string, failed = false, role: AgentMessage['role'] = 'assistant') => publish({ messages: [...state.messages, { id: crypto.randomUUID(), role, content, failed }] });
    const matchesSubmission = (run: AgentRunResponse) => Boolean(run.conversationId && run.conversationId === state.conversationId && (
        stored.pending?.conversationId === run.conversationId && stored.pending.clientRequestId === run.clientRequestId ||
        stored.continuation?.clientRequestId === run.clientRequestId
    ));
    const setRun = (run: AgentRunResponse) => {
        check(); stored.runId = run.id;
        const host = executionHosts.get(run.id);
        if (['SUCCEEDED', 'FAILED', 'CANCELLED', 'PAUSED'].includes(run.status)) {
            if (matchesSubmission(run)) {
                if (stored.pending?.clientRequestId === run.clientRequestId) { delete stored.pending; delete stored.pendingAutoExecute; }
                if (stored.continuation?.clientRequestId === run.clientRequestId) delete stored.continuation;
                if (stored.transportRetry?.id === run.clientRequestId) delete stored.transportRetry;
                if (stored.continuingArtifact?.requestId === run.clientRequestId) {
                    if (run.status === 'SUCCEEDED') stored.consumed = { ...stored.consumed, [stored.continuingArtifact.key]: 'continued:' + run.id };
                    delete stored.continuingArtifact;
                }
                delete stored.recoveryEnabled;
            }
            if (run.status !== 'SUCCEEDED') host?.stopRun?.(run.id);
            host?.finishRun?.(run.id);
            if (!host?.runtime?.getSnapshot().ongoingRunIds.includes(run.id)) executionHosts.delete(run.id);
        }
        if (run.status === 'SUCCEEDED') { if (stored.blockedWrites) delete stored.blockedWrites[run.id]; if (stored.executing?.runId === run.id) delete stored.executing; }
        persist(); publish({ run, pending: stored.pending ?? null, pendingContinuation: stored.continuation ?? null,
            ...(state.run?.id !== run.id ? { execution: null, executionError: '', continuationError: '', continuationStopped: null } : {}), ...(run.status === 'SUCCEEDED' ? { uncertain: false, error: state.uncertain ? '' : state.error } : {}) });
    };
    async function history(earlier = false) {
        if (!state.conversationId || state.loadingHistory) return;
        const conversationId = state.conversationId, generation = conversationGeneration;
        publish({ loadingHistory: true });
        try {
            const rows = await api.fetchAgentMessages(conversationId, { before: earlier ? historyBefore : 'latest', limit: 30 }, lifetime.signal); check();
            if (generation !== conversationGeneration || conversationId !== state.conversationId) return;
            const visible = rows.filter(row => row.role === 'user' || row.role === 'assistant').map(display);
            // 最近一页向前滚动时，保留已经加载的较早消息和分页游标。
            if (!earlier && options.desktop && visible.length) {
                const overlap = state.messages.findIndex(item => item.id === visible[0].id);
                if (overlap > 0) {
                    const prefix = state.messages.slice(0, overlap).filter(item => item.saved);
                    publish({ messages: [...prefix, ...visible] });
                    return;
                }
            }
            historyBefore = rows[0]?.seq || historyBefore;
            const messages = earlier ? [...visible.filter(row => !state.messages.some(item => item.id === row.id)), ...state.messages] : visible;
            publish({ messages, hasEarlier: rows.length === 30 });
        } catch (error) { if (active() && generation === conversationGeneration) publish({ error: messageOf(error) }); }
        finally { if (generation === conversationGeneration) publish({ loadingHistory: false }); }
    }
    async function conversationRun(activeRunId?: string | null) {
        if (activeRunId) return api.fetchAgentRun(activeRunId, lifetime.signal);
        const latest = state.messages.at(-1);
        if (latest?.runId && (stored.pending || stored.continuation || !stored.runId && latest.role === 'assistant')) {
            const run = await api.fetchAgentRun(latest.runId, lifetime.signal); check();
            if (run.conversationId === state.conversationId && (matchesSubmission(run) || run.id === stored.runId || !stored.runId && run.plan?.clarification)) return run;
        }
        if (stored.runId) return api.fetchAgentRun(stored.runId, lifetime.signal);
    }
    function navigationBlocked(startingNew = false) {
        const canPark = startingNew && state.conversationId && !state.uncertain &&
            (!state.pending || state.pending.conversationId === state.conversationId);
        return state.submitting || state.executing || state.stopping || state.approving || state.restoring || state.applyingArtifact ||
            !canPark && (state.pending || state.pendingContinuation) || state.continuing || state.loadingExecution || state.run && pendingStatuses.has(state.run.status);
    }
    function selectConversation(row: Awaited<ReturnType<typeof api.fetchAgentConversation>> | null, localKey?: string) {
        if (!active()) return;
        const id = row?.id || null, localDrafts = readUnsent();
        if (!state.conversationId) {
            const draft = currentDraft();
            if (draft.text || draft.componentReference || draft.selectedData || hasDraftFiles.has(state.draftKey)) {
                localDrafts[state.draftKey] = draft;
            }
        }
        const draft = id ? readDraft(id) : localKey && localDrafts[localKey] || { text: '' };
        if (localKey) delete localDrafts[localKey];
        options.storage.setItem(unsentKey, JSON.stringify(localDrafts));
        if (localKey) options.storage.setItem(draftStorage(null), JSON.stringify(draft));
        else options.storage.removeItem(draftStorage(null));
        options.host().sceneDesign?.clear();
        conversationGeneration++; historyBefore = undefined; bindingContext = null;
        // 请求回执未知时，保留原会话的幂等键和重试上下文；切换本身不触发提交。
        const { runId, pending, pendingAutoExecute, continuation, continuingArtifact, transportRetry, ...shared } = stored;
        delete shared.recoveryEnabled;
        if (state.conversationId && (pending || continuation)) {
            shared.heldSubmissions = { ...shared.heldSubmissions, [state.conversationId]: {
                runId, pending, pendingAutoExecute, continuation, continuingArtifact, transportRetry,
            } };
        }
        const resume = id && !row?.archivedAt ? shared.heldSubmissions?.[id] : undefined;
        if (id) delete shared.heldSubmissions?.[id];
        stored = { ...shared, ...resume, conversationId: id ?? undefined }; persist();
        publish({ retryNotice: undefined, retryPrompt: undefined, localDrafts, conversationId: id, conversationTitle: row?.title || '新会话', archivedAt: row?.archivedAt,
            draftKey: draft.ownerKey || (id ? draftOwners.get(id) || id : crypto.randomUUID()), draftText: draft.text, componentReference: draft.componentReference,
            selectedData: draft.selectedData, composerDraft: undefined, run: null, messages: [], artifact: null, dashboardRefinement: undefined,
            pending: stored.pending ?? null, pendingContinuation: stored.continuation ?? null,
            loadingHistory: false, hasEarlier: false, error: '', uncertain: false, execution: null, executionError: '', continuationError: '', continuationStopped: null });
    }
    async function ensureConversation(projectId?: string) {
        if (state.conversationId) return state.conversationId;
        const conversation = await api.createAgentConversation(projectId, lifetime.signal); check();
        draftOwners.set(conversation.id, state.draftKey);
        stored.conversationId = conversation.id; persist(); publish({ conversationId: conversation.id, conversationTitle: conversation.title });
        saveDraft(); options.storage.removeItem(draftStorage(null)); return conversation.id;
    }
    async function openArtifact(run: AgentRunResponse, call: Pick<AgentClientToolCall, 'stepKey' | 'callId' | 'input' | 'toolName'>) {
        const artifact = await normalizeArtifact(run, call); check();
        if (stored.consumed?.[artifact.key]) return { accepted: true, consumed: true, draftHash: artifact.hash };
        if (state.artifact && state.artifact.key !== artifact.key && !state.artifact.dismissed && !state.artifact.savedId) throw new Error('请先保存或放弃当前待审核草稿');
        if (state.artifact?.key !== artifact.key) publish({ artifact: { ...artifact,
            ...(run.resolutionProfile ? { editorInstanceId: run.editorInstanceId || undefined, sourceFingerprint: stored.targets?.[run.id] || run.contentFingerprint } : {}),
            ...(artifact.kind !== 'http' ? { uncertainWrite: Boolean(stored.artifactWrites?.[artifact.key]) } : {}) } });
        return { accepted: true, draftHash: artifact.hash };
    }
    async function artifactIdentity(artifact: AgentArtifact) {
        const host = options.host(), identity = await host.request(''); check();
        if (options.host().key !== host.key || state.artifact?.key !== artifact.key) throw new Error('工作区或草稿已变化，请重新预览');
        if (artifact.editorInstanceId && artifact.editorInstanceId !== identity.context?.editorInstanceId) throw new Error('草稿所属档案实例已变化，请在当前档案重新生成');
        if (!artifact.savedId && artifact.sourceFingerprint && artifact.sourceFingerprint !== identity.context?.contentFingerprint) throw new Error('生成草稿后作者文档已变化，请重新生成');
        return { host, identity };
    }
    async function restoreArtifact(run: AgentRunResponse) {
        const draft = run.status === 'SUCCEEDED' && [...run.plan?.steps || []].reverse().find(step => isReviewTool(step.toolName));
        if (draft) await openArtifact(run, { stepKey: draft.key, callId: 'restored:' + run.id + ':' + draft.key, input: draft.input, toolName: draft.toolName });
    }
    async function refresh() {
        if (!state.run) return;
        const runId = state.run.id, generation = conversationGeneration;
        try { const run = await api.fetchAgentRun(runId, lifetime.signal); check(); if (state.run?.id !== runId || generation !== conversationGeneration) return;
            setRun(run); await loadExecution();
            if (stored.recoveryEnabled && !state.executing && state.execution?.continuation.repair && shouldFollow()) await continueAfterResults(true);
        }
        catch (error) { if (active() && generation === conversationGeneration && state.run?.id === runId) publish({ error: messageOf(error) }); }
    }
    async function adoptLegacyConversation() {
        if (!options.conversationKey?.startsWith('project:') || options.storage.getItem(key)) return;
        const legacyKey = 'mogl.react.agent.v1:' + options.userId, raw = options.storage.getItem(legacyKey);
        if (!raw) return;
        let legacy: Stored;
        try { legacy = JSON.parse(raw); } catch { return; }
        if (!legacy.conversationId) return;
        const row = await api.fetchAgentConversation(legacy.conversationId, lifetime.signal).catch(reason => {
            if (statusOf(reason) !== 404) throw reason;
            return null;
        });
        check();
        if (!row || 'project:' + row.projectId !== options.conversationKey || options.storage.getItem(legacyKey) !== raw) return;
        stored = legacy; persist(); options.storage.removeItem(legacyKey);
        const draft = readDraft(row.id);
        const selected = state.componentReference && replaceDraftComponent(draft.text, draft.componentReference, state.componentReference);
        publish({ conversationId: row.id, conversationTitle: row.title, draftKey: draft.ownerKey || row.id, draftText: selected?.value ?? draft.text,
            selectedData: draft.selectedData, componentReference: selected?.componentReference ?? draft.componentReference,
            pending: stored.pending || null, pendingContinuation: stored.continuation || null, uncertain: stored.executing?.risk === 'WRITE' });
    }
    function discardMissingConversation(id: string) {
        options.storage.removeItem(draftStorage(id));
        delete stored.pending; delete stored.pendingAutoExecute; delete stored.continuation;
        publish({ pending: null, pendingContinuation: null }); selectConversation(null);
    }
    async function restore() {
        if (restoring) return restoring;
        publish({ restoring: true });
        restoring = (async () => {
            try {
                await adoptLegacyConversation();
                let activeRunId: string | null | undefined;
                if (state.conversationId) {
                    const id = state.conversationId;
                    let row;
                    try { row = await api.fetchAgentConversation(id, lifetime.signal); }
                    catch (reason) {
                        if (statusOf(reason) !== 404) throw reason;
                        discardMissingConversation(id); return;
                    }
                    check();
                    if (!options.conversationKey && !options.host().pageTarget && !options.host().projectId && row.projectId) {
                        const scoped = key + ':project:' + row.projectId;
                        if (!options.storage.getItem(scoped)) options.storage.setItem(scoped, JSON.stringify(stored));
                        stored = {}; selectConversation(null); publish({ pending: null, pendingContinuation: null }); return;
                    }
                    publish({ conversationTitle: row.title, archivedAt: row.archivedAt }); await history();
                    if (row.archivedAt) {
                        delete stored.runId; persist(); publish({ run: null, artifact: null, execution: null }); return;
                    }
                    activeRunId = row.activeRunId;
                }
                const run = await conversationRun(activeRunId); check();
                if (run) {
                    setRun(run);
                    await restoreArtifact(run); await loadExecution();
                    if (stored.recoveryEnabled && !state.uncertain && (shouldFollow() || state.pendingContinuation)) await continueAfterResults(true);
                }
            } catch (error) { if (active()) publish({ error: messageOf(error) }); }
        })().finally(() => { restoring = null; publish({ restoring: false }); }); return restoring;
    }
    async function acknowledge(run: AgentRunResponse, receipt: Receipt) {
        check();
        stored.receipts = { ...stored.receipts, [receipt.clientCallId]: receipt };
        stored.receipts = Object.fromEntries(Object.entries(stored.receipts).slice(-100));
        delete stored.executing; persist();
        await api.completeAgentClientStep(run.id, { ...receipt, clientInstanceId: options.clientInstanceId }); check();
        if (stored.blockedWrites?.[run.id] === receipt.clientCallId) delete stored.blockedWrites[run.id]; persist(); publish({ uncertain: false });
    }
    async function execute(run = state.run) {
        if (!run || state.executing || state.submitting || state.stopping || state.applyingArtifact || stopped) return;
        const current = run, controller = new AbortController(); execution = controller;
        let release: (() => void) | undefined;
        const unknownCall = stored.blockedWrites?.[run.id] || (stored.executing?.risk === 'WRITE' && stored.executing.runId === run.id ? stored.executing.callId : undefined);
        const unknownWrite = unknownCall && !stored.receipts?.[unknownCall];
        if (unknownWrite) { publish({ uncertain: true, error: '上次写入结果尚未确认，请先核对页面并停止该任务；不会自动重放写入。' }); return; }
        publish({ executing: true, error: '' });
        try {
            for (let index = 0; index < 100; index++) {
                check(controller.signal); if (stopped) return;
                const dispatch = await api.claimAgentClientStep(current.id, { clientInstanceId: options.clientInstanceId }); check(controller.signal);
                if (dispatch.status === 'COMPLETED') { setRun(await api.fetchAgentRun(current.id, lifetime.signal)); await history(); return; }
                if (dispatch.status === 'BUSY') { publish({ error: '该任务正在其它窗口执行，可刷新任务状态。' }); await refresh(); return; }
                if (dispatch.status === 'BLOCKED' || !dispatch.step) { publish({ error: dispatch.blockedReason || '当前步骤尚不能执行，请查看计划。' }); await refresh(); return; }
                const call = dispatch.step;
                if (call.executionTarget !== 'client' || !['READ', 'DRAFT', 'WRITE'].includes(call.riskLevel)) throw new Error('客户端工具权限无效');
                const cached = stored.receipts?.[call.callId];
                if (cached) { await acknowledge(current, cached); continue; }
                const host = options.host(), identity = await host.request(current.input); check(controller.signal);
                if ((current.projectId || undefined) !== identity.projectId || (current.pageUid || undefined) !== identity.pageUid || current.scope !== identity.scope) throw new Error('任务目标与当前工作区不一致，请返回原页面后继续');
                if (current.resolutionProfile && current.editorInstanceId !== identity.context?.editorInstanceId) throw new Error('任务所属档案实例已变化，请重新生成计划');
                if (Boolean(current.runtimeOnly) !== Boolean(identity.context?.runtimeOnly) || current.runtimeOnly && current.runtimeContextKey !== identity.context?.editorInstanceId) throw new Error('运行场景来源或实例已变化，请停止旧任务后重新发送');
                if (host.runtimeOnly && !/^(chart|w3d)\.industrial_/.test(call.toolName)) throw new Error('运行预览只允许工业运行工具，不能修改页面工程');
                executionHosts.set(current.id, host);
                if (call.riskLevel === 'WRITE') release = host.lock?.();
                stored.executing = { callId: call.callId, runId: current.id, risk: call.riskLevel };
                if (call.riskLevel === 'WRITE') stored.blockedWrites = { ...stored.blockedWrites, [current.id]: call.callId };
                persist();
                let renewing = false;
                const lease = setInterval(() => {
                    if (renewing || controller.signal.aborted || !active()) return;
                    renewing = true;
                    void api.claimAgentClientStep(current.id, { clientInstanceId: options.clientInstanceId }).then(value => {
                        if (value.status !== 'DISPATCHED' || value.step?.callId !== call.callId) controller.abort(new Error('工具租约已停止或被其它窗口接管'));
                    }).catch(error => controller.abort(error)).finally(() => { renewing = false; });
                }, 10000);
                let receipt: Receipt;
                try {
                    const result: DataRecord = isReviewTool(call.toolName) ? await openArtifact(current, call) : await host.execute(call, current, controller.signal, stored.targets?.[current.id] || (current.resolutionProfile ? current.contentFingerprint : undefined));
                    if (call.riskLevel === 'WRITE' && typeof result.contentFingerprint === 'string') stored.targets = { ...stored.targets, [current.id]: result.contentFingerprint };
                    check(); receipt = { clientCallId: call.callId, success: true, result };
                } catch (error) {
                    check(); receipt = { clientCallId: call.callId, success: false, errorCode: [401,403].includes(Number(statusOf(error))) ? 'CLIENT_PERMISSION_REQUIRED' :
                        call.riskLevel !== 'WRITE' ? 'CLIENT_TOOL_FAILED' :
                        error instanceof Error && 'beforeCommit' in error && error.beforeCommit ? 'CLIENT_PRECOMMIT_FAILED' : 'CLIENT_WRITE_UNCONFIRMED', errorMessage: messageOf(error) };
                } finally { clearInterval(lease); }
                try { await acknowledge(current, receipt); }
                catch (error) {
                    if (active()) { publish({ uncertain: true, error: '执行回执尚未确认；可重试发送同一回执，不会重复执行工具。' }); await refresh(); }
                    return;
                }
                finally { release?.(); release = undefined; }
                const latest = await api.fetchAgentRun(current.id, lifetime.signal); check(); setRun(latest);
                if (!receipt.success || !pendingStatuses.has(latest.status)) { await history(); return; }
            }
            throw new Error('工具执行已达到单次上限，请刷新任务状态');
        } catch (error) {
            if (!active()) return;
            const stale = typeof error === 'object' && error !== null && 'code' in error && error.code === 'AGENT_TARGET_REVISION_CHANGED';
            if (stale && !stopped && state.run?.id === current.id) {
                try {
                    const ended = await api.stopAgentRun(current.id);
                    check();
                    if (state.run?.id === current.id) setRun(ended);
                } catch {
                    if (active()) await refresh();
                }
            }
            if (active()) publish({ error: messageOf(error) });
        }
        finally { release?.(); if (execution === controller) execution = null; publish({ executing: false }); }
    }
    async function loadExecution() {
        const runId = state.run?.id;
        if (!runId || !api.fetchAgentExecution) return;
        resultRequest?.abort(); const controller = new AbortController(), generation = conversationGeneration; resultRequest = controller;
        publish({ loadingExecution: true, executionError: '' });
        try {
            const detail = await api.fetchAgentExecution(runId, AbortSignal.any([lifetime.signal, controller.signal])); check(controller.signal);
            if (state.run?.id === runId && generation === conversationGeneration) publish({ execution: detail });
        } catch (error) { if (active() && !controller.signal.aborted && state.run?.id === runId) publish({ executionError: messageOf(error) }); }
        finally { if (resultRequest === controller) { resultRequest = null; publish({ loadingExecution: false }); } }
    }
    function waitForRetry(ms: number, signal: AbortSignal) {
        signal.throwIfAborted();
        return new Promise<void>((resolve, reject) => {
            const abort = () => { clearTimeout(timer); reject(signal.reason); };
            const timer = setTimeout(() => { signal.removeEventListener('abort', abort); resolve(); }, ms);
            signal.addEventListener('abort', abort, { once: true });
        });
    }
    async function submitWithRetry<T>(submit: () => Promise<T>, conversation: string | null | undefined, root: string, id: string, signal: AbortSignal): Promise<T> {
        for (;;) {
            check(signal);
            try { return await submit(); }
            catch (error) {
                const status = statusOf(error);
                if (!conversation || !api.reserveSubmissionRetry || typeof status !== 'number' || ![0,408,429,500,502,503,504].includes(status)) throw error;
                const attempt = stored.transportRetry?.id === id ? stored.transportRetry.attempt + 1 : 1;
                const reason = status ? 'HTTP ' + status : '未收到服务器响应';
                const exhausted = () => {
                    const summary = '已达到三次重试上限。最后一次提交：' + reason;
                    publish({ retryPrompt: (state.retryPrompt || '原始目标：' + (state.pending?.input || state.run?.input || '')) + '\n' + summary });
                    return new Error(summary);
                };
                if (attempt > 3) throw exhausted();
                const header = error instanceof Error && 'retryAfter' in error ? String(error.retryAfter || '') : '';
                const delay = header ? (/^\d+$/.test(header) ? Number(header) * 1000 : Date.parse(header) - Date.now()) : 0;
                if (delay > 60000) throw new Error('服务要求稍后重试，请等待 ' + Math.ceil(delay / 1000) + ' 秒');
                await waitForRetry(Math.max(500 * 2 ** (attempt - 1), delay || 0), signal);
                const receipt = await api.reserveSubmissionRetry(conversation, { rootRequestId: root, requestId: id, attempt, status }, signal);
                check(signal);
                const prompt = '原始目标：' + (state.pending?.input || state.run?.input || '') + '\n提交诊断：' + receipt.attempts.map((entry,i) => (i + 1) + '. ' + entry.reason).join('\n') + '\n请核对原请求状态，再处理未完成的步骤。';
                publish({ retryNotice: '提交重试 ' + receipt.attempts.length + '/3 · ' + reason, retryPrompt: prompt });
                if (!receipt.allowed) throw exhausted();
                stored.transportRetry = { id, attempt }; persist();
            }
        }
    }
    function shouldFollow() {
        return !stopped && !state.archivedAt && !state.uncertain && !state.pendingContinuation &&
            (state.execution?.continuation.kind === 'industrial-query' || Boolean(state.execution?.continuation.repair && state.execution.continuation.kind));
    }
    async function runAndFollow(run = state.run) {
        await execute(run); await loadExecution();
        if (shouldFollow()) await continueAfterResults(true);
    }
    async function continueAfterResults(automatic = false) {
        if (state.continuing || state.executing || state.submitting || state.stopping || state.applyingArtifact || state.approving || state.uncertain) return false;
        stopped = false; const controller = new AbortController(); planning = controller;
        publish({ continuing: true, continuationError: '', continuationStopped: null });
        try {
            for (let index = 0; index < 4; index++) {
                const parent = state.run, descriptor = state.execution?.continuation, host = options.host();
                if (!parent || !['SUCCEEDED', 'FAILED'].includes(parent.status)) throw new Error('请先完成当前批次并核对执行回执');
                const identity = await host.request(parent.input, parent.referencedComponentId); check(controller.signal);
                if (parent.resolutionProfile && parent.editorInstanceId !== identity.context?.editorInstanceId) throw new Error('原任务所属档案实例已变化，请重新发送');
                if (options.host().key !== host.key || identity.projectId !== (parent.projectId || undefined) || identity.pageUid !== (parent.pageUid || undefined) || identity.scope !== parent.scope || Boolean(identity.context?.runtimeOnly) !== Boolean(parent.runtimeOnly) || parent.runtimeOnly && identity.context?.editorInstanceId !== parent.runtimeContextKey || descriptor?.editorInstanceId && identity.context?.editorInstanceId !== descriptor.editorInstanceId) throw new Error('原任务场景已变化，请回到原场景继续');
                let pending = state.pendingContinuation;
                if (!pending) {
                    if (!descriptor?.kind || automatic && !descriptor.repair && descriptor.kind !== 'industrial-query') return false;
                    if (!identity.context) throw new Error('当前场景未提供续任务上下文');
                    pending = { parentRunId: parent.id, clientRequestId: descriptor.clientRequestId, kind: descriptor.kind, request: { context: identity.context, ...(identity.baseRevision ? { baseRevision: identity.baseRevision } : {}) } };
                    stored.continuation = pending; persist(); publish({ pendingContinuation: pending });
                }
                if (pending.parentRunId !== parent.id || pending.request.context.editorInstanceId !== identity.context?.editorInstanceId) throw new Error('上次续任务所属场景已变化，请先停止旧请求');
                if (descriptor?.repair) {
                    const round = descriptor.nextAttempt ?? (descriptor.attempts?.length || 0) + 1;
                    publish({ retryNotice: '正在修复 ' + round + '/3', retryPrompt: descriptor.prompt });
                    if (parent.error?.code === 'AI_PROVIDER_UNAVAILABLE') await waitForRetry(1000 * 2 ** (round - 1), controller.signal);
                }
                const submit = async () => pending.kind === 'industrial-query'
                    ? await (api.continueIndustrialAgentRun || (() => Promise.reject(new Error('当前传输不支持查询续任务'))))(pending.parentRunId, controller.signal)
                    : await (api.continueAgentTask || (() => Promise.reject(new Error('当前传输不支持执行回执续任务'))))(pending.parentRunId, pending.request, controller.signal);
                const response = await submitWithRetry(submit, parent.runtimeOnly ? null : parent.conversationId,
                    descriptor?.rootRequestId || parent.clientRequestId, pending.clientRequestId, controller.signal);
                check(controller.signal); if (options.host().key !== host.key) throw new Error('续任务规划期间场景已变化');
                delete stored.continuation; persist(); publish({ pendingContinuation: null });
                if (response.run) {
                    const fingerprint = pending.request.context.contentFingerprint;
                    if (fingerprint) stored.targets = { ...stored.targets, [response.run.id]: fingerprint };
                    setRun(response.run); await history();
                }
                if (response.stopped) { publish({ continuationStopped: response.stopped }); await loadExecution(); return true; }
                const next = response.run;
                if (next?.status === 'READY' && next.plan?.steps.every(step => step.executable && !step.requiresConfirmation)) await execute(next);
                await loadExecution();
                if (!shouldFollow()) return true;
                automatic = true;
            }
            publish({ continuationStopped: 'round_limit' }); return true;
        } catch (error) {
            if (active() && !stopped) {
                if ([400,401,403,404,409,422].includes(Number(statusOf(error)))) {
                    delete stored.continuation; persist(); publish({ pendingContinuation: null });
                }
                publish({ continuationError: messageOf(error) });
            }
            return false;
        }
        finally { if (planning === controller) planning = null; publish({ continuing: false }); }
    }
    async function send(input: string, modelId?: string, attachmentIds: string[] = [], retry = false, design?: { target: { projectId: string; pageUid: string }; context: NonNullable<AgentRunRequestContext['dashboardDesign']>; artifactKey: string }, execution?: { autoExecute?: boolean; componentReference?: AgentComposerComponent; clarification?: AgentClarificationReply; skillIds?: string[]; desktopSkillId?: string; requestId?: string }) {
        const autoExecute = execution?.autoExecute ?? (retry ? stored.pendingAutoExecute ?? true : true);
        const componentReference = execution?.componentReference;
        if (state.submitting || state.executing || state.stopping || state.approving || state.applyingArtifact || state.continuing || state.pendingContinuation || state.loadingExecution || !input.trim()) return false;
        if (restoring) await restoring;
        if (state.archivedAt) { publish({ error: '请先恢复已归档的会话' }); return false; }
        if (!retry && state.pending) { publish({ error: '上次请求结果未确认，请先重试或停止该请求' }); return false; }
        if (!retry && state.run && pendingStatuses.has(state.run.status)) { publish({ error: '请先完成或停止当前任务' }); return false; }
        stopped = false; const controller = new AbortController(); planning = controller;
        publish({ submitting: true, error: '', retryNotice: undefined, retryPrompt: undefined });
        let request: CreateAgentRunRequest | null = null;
        try {
            const host = options.host();
            const clarification = execution?.clarification;
            const parent = clarification && state.run?.id === clarification.runId ? state.run : undefined;
            if (clarification && (!parent?.plan?.clarification || parent.conversationId !== state.conversationId || state.messages.at(-1)?.runId !== parent.id)) throw new Error('该问题已结束，请重新发送需求');
            if (componentReference && (host.key !== componentReference.hostKey || host.pageTarget?.editorInstanceId !== componentReference.editorInstanceId)) throw new Error('请返回引用组件所在的页面和档案，或移除引用');
            const context = await host.request(parent ? parent.input + '\n' + input : input, componentReference?.id ?? parent?.referencedComponentId); check(controller.signal);
            if (options.host().key !== host.key) throw new Error('工作区已变化，请在当前页面重新发送');
            if (context.scope === 'W3D' && context.context && execution?.skillIds?.length) context.context.skillIds = execution.skillIds;
            if (clarification && parent) {
                if (context.scope !== parent.scope || (context.projectId ?? null) !== parent.projectId || (context.pageUid ?? null) !== parent.pageUid || context.context?.runtimeOnly || context.context?.resolutionProfile?.key !== parent.resolutionProfile?.key ||
                    parent.scope === 'W3D' && (context.context?.editorInstanceId ?? null) !== (parent.editorInstanceId ?? null)) throw new Error('请回到问题所属的工作区再回答');
                context.context = { source: 'GLOBAL_CHAT', ...context.context, clarification };
            }
            let dashboardDesign = design;
            if (!retry && !clarification && !componentReference && !dashboardDesign && state.dashboardRefinement && /^(?:保留\s*[ABC]\s*方案的布局[，,]\s*调整|(?:请|帮我)?(?:继续细化|调整(?:当前)?方案|修改(?:当前)?方案))/u.test(input.trim())) {
                const refinement = state.dashboardRefinement, artifact = state.artifact;
                if (artifact?.kind !== 'dashboard-design' || artifact.key !== refinement.artifactKey || artifact.savedId || artifact.dismissed || host.key !== refinement.hostKey) throw new Error('细化方案所属草稿或工作区已变化，请返回原页面或退出细化');
                await artifactIdentity(artifact); check(controller.signal);
                dashboardDesign = { target: artifact.design.target, artifactKey: artifact.key, context: { runId: artifact.runId, answers: {}, candidateKey: refinement.candidateKey, dataMode: refinement.dataMode, candidateCount: refinement.candidateCount } };
            }
            if (!retry && dashboardDesign) {
                if (context.projectId !== dashboardDesign.target.projectId || context.pageUid !== dashboardDesign.target.pageUid) throw new Error('请回到页面设计的目标页继续');
                context.context = { source: 'GLOBAL_CHAT', ...context.context, dashboardDesign: dashboardDesign.context };
            }
            if (!retry && !clarification && !componentReference && !dashboardDesign && bindingContext && Date.now() - bindingContext.createdAt < 10 * 60 * 1000 && context.projectId === bindingContext.projectId && context.pageUid === bindingContext.pageUid && context.context?.selectedComponentIds?.includes(bindingContext.componentId)) {
                const { componentId, componentName, componentType, baseBindingHash, sourcePath, sourceFields, templateTargets, currentBindings, userPrompt } = bindingContext;
                context.context = { ...context.context, dataBinding: { componentId, componentName, componentType, baseBindingHash, sourcePath, sourceFields, templateTargets, currentBindings, userPrompt } };
            }
            if (!retry && !clarification && !componentReference && !dashboardDesign && autoExecute && !attachmentIds.length) {
                const transferred = context.scope === 'PROJECT' && options.desktop
                    ? await options.desktop.handoff(input, options.userId, controller.signal, modelId, execution?.desktopSkillId) : null;
                const result = transferred || await host.local?.(input, controller.signal);
                check(controller.signal);
                if (result) { add(input, false, 'user'); add(result); return true; }
            }
            if (retry) {
                request = state.pending;
                if (!request || request.scope !== context.scope || request.projectId !== context.projectId || request.pageUid !== context.pageUid) throw new Error('请返回上次请求的工作区，再重试同一个请求');
                if (request.context?.resolutionProfile && request.context.editorInstanceId !== context.context?.editorInstanceId) throw new Error('上次请求所属档案实例已变化，请停止旧请求后重新发送');
                if (Boolean(request.context?.runtimeOnly) !== Boolean(context.context?.runtimeOnly) || request.context?.runtimeOnly && request.context.editorInstanceId !== context.context?.editorInstanceId) throw new Error('运行场景实例已变化，请停止旧请求后重新发送');
            } else request = { ...context, clientRequestId: execution?.requestId || crypto.randomUUID(), input: input.trim(), conversationId: await ensureConversation(context.projectId), ...(modelId ? { modelId } : {}), ...(attachmentIds.length ? { attachmentIds } : {}) };
            if (!retry && execution?.desktopSkillId) request.desktopSkillId = execution.desktopSkillId;
            check(controller.signal); stored.pending = request;
            stored.recoveryEnabled = autoExecute && !request.context?.runtimeOnly && ['CHART','W3D','PAGE'].includes(request.scope);
            if (autoExecute) delete stored.pendingAutoExecute; else stored.pendingAutoExecute = false;
            if (dashboardDesign) stored.continuingArtifact = { requestId: request.clientRequestId, key: dashboardDesign.artifactKey };
            persist(); publish({ pending: request });
            if (!request.context?.clarification) add(input, false, 'user');
            let run: AgentRunResponse;
            const submission = request;
            const submit = () => submitWithRetry(() => api.createAgentRun(submission, controller.signal),
                !submission.context?.runtimeOnly && ['CHART','W3D','PAGE'].includes(submission.scope) ? submission.conversationId : null,
                submission.clientRequestId, submission.clientRequestId, controller.signal);
            try { run = await submit(); }
            catch (error) {
                check(controller.signal);
                if (error && typeof error === 'object' && 'code' in error && error.code === 'PROJECT_REVISION_CONFLICT' && 'currentRevision' in error) {
                    const revision = Number(error.currentRevision);
                    if (host.syncRevision && Number.isInteger(revision) && await host.syncRevision(revision)) {
                        request.baseRevision = Math.max(revision, (await host.request(request.input, request.context?.referencedComponentId)).baseRevision || revision); stored.pending = request; persist(); run = await submit();
                    } else { delete stored.pending; persist(); publish({ pending: null }); throw new Error('工程版本已变化，请重新加载页面后再生成计划'); }
                } else if (error && typeof error === 'object' && 'code' in error && error.code === 'AGENT_CONVERSATION_GONE' && request.conversationId) {
                    discardMissingConversation(request.conversationId); throw error;
                } else if (error && typeof error === 'object' && 'code' in error && error.code === 'AGENT_CONVERSATION_ARCHIVED') {
                    delete stored.pending; delete stored.pendingAutoExecute; persist(); publish({ pending: null });
                    const row = await api.fetchAgentConversation(request.conversationId!, controller.signal);
                    publish({ archivedAt: row.archivedAt, conversationTitle: row.title }); await history(); throw error;
                } else {
                    if ([400,401,403,404,422].includes(Number(statusOf(error)))) {
                        delete stored.pending; delete stored.pendingAutoExecute; persist(); publish({ pending: null });
                    }
                    throw error;
                }
            }
            check(controller.signal);
            if (request.context?.contentFingerprint) stored.targets = { ...stored.targets, [run.id]: request.context.contentFingerprint };
            if (stored.continuingArtifact?.requestId === request.clientRequestId) { stored.consumed = { ...stored.consumed, [stored.continuingArtifact.key]: 'continued:' + run.id }; delete stored.continuingArtifact; publish({ artifact: null, dashboardRefinement: undefined }); }
            delete stored.pending; delete stored.pendingAutoExecute; persist(); publish({ pending: null }); setRun(run); await history();
            publish({ submitting: false });
            if (!stopped && autoExecute && run.status === 'READY' && run.plan?.steps.every(step => step.executable && !step.requiresConfirmation)) await runAndFollow(run);
            else {
                await loadExecution();
                if (autoExecute && state.execution?.continuation.repair && shouldFollow()) await continueAfterResults(true);
            }
            return true;
        } catch (error) {
            if (active() && !stopped) {
                if (execution?.clarification && request && !state.pending) await history();
                publish({ error: messageOf(error) });
            }
            return false;
        }
        finally { if (planning === controller) planning = null; publish({ submitting: false }); }
    }
    async function stop() {
        if (state.stopping) return;
        delete stored.recoveryEnabled; persist();
        for (const [runId, host] of executionHosts) { host.stopRun?.(runId); host.finishRun?.(runId); }
        stopped = true; planning?.abort(new Error('规划已停止')); execution?.abort(new Error('执行已停止')); publish({ stopping: true, error: '' });
        try {
            const root = state.pending?.clientRequestId || state.execution?.continuation.rootRequestId || state.run?.clientRequestId;
            if (state.conversationId && root && (state.pending || state.pendingContinuation || state.execution?.continuation.repair)) {
                await api.stopRecovery?.(state.conversationId, root);
            }
            let run: AgentRunResponse | null = null;
            const pendingId = state.pending?.clientRequestId || state.pendingContinuation?.clientRequestId;
            if (pendingId) {
                for (let index = 0; index < 20; index++) {
                    check();
                    try { run = await api.stopAgentPlanning(pendingId); break; }
                    catch (error) { if (statusOf(error) !== 404) throw error; if (index === 19) break; await new Promise(resolve => setTimeout(resolve, 100)); }
                }
            } else if (state.run) run = await api.stopAgentRun(state.run.id);
            check();
            if (run) setRun(run);
            delete stored.pending; delete stored.continuation; persist();
            publish({ pending: null, pendingContinuation: null, continuationError: '' });
            if (!options.desktop || run?.error?.code !== 'AGENT_USER_STOPPED') add('已停止后续操作，已完成的修改和消息保留。');
            await loadExecution();
        } catch (error) { if (active()) publish({ error: '本窗口已停止，服务端回执未确认：' + messageOf(error) }); }
        finally { publish({ stopping: false }); }
    }
    async function approval(decision: 'APPROVE' | 'REJECT') {
        const run = state.run;
        if (!run?.planHash || run.status !== 'AWAITING_CONFIRMATION' || state.executing || state.approving) return;
        stopped = decision === 'REJECT'; publish({ approving: true, error: '' });
        try { const next = await api.resolveAgentApproval(run.id, { planHash: run.planHash, decision }); check(); if (decision === 'APPROVE' && stopped) { await refresh(); return; } setRun(next); publish({ approving: false }); if (decision === 'APPROVE') await runAndFollow(next); else await loadExecution(); }
        catch (error) { if (active()) publish({ error: messageOf(error) }); }
        finally { publish({ approving: false }); }
    }
    async function applyBinding(draft: AgentDataBindingDraft, learn = false) {
        const artifact = state.artifact;
        if (!artifact || artifact.kind !== 'binding' || artifact.savedId || artifact.dismissed || state.applyingArtifact || state.executing || state.submitting || state.continuing || state.pendingContinuation) return;
        if (artifact.uncertainWrite || stored.artifactWrites?.[artifact.key]) throw new Error('上次绑定写入结果未确认，请刷新页面核对并重新生成；不会重复应用。');
        const envelope = normalizeAgentDataBindingDraftInput({ ...artifact.envelope, draft });
        const { host, identity } = await artifactIdentity(artifact);
        if (state.applyingArtifact || state.artifact?.key !== artifact.key) return;
        if (identity.projectId !== envelope.target.projectId || identity.pageUid !== envelope.target.pageUid || !['PAGE', 'CHART'].includes(identity.scope)) throw new Error('草稿目标与当前页面不一致');
        if (!host.applyBinding) throw new Error('当前工作区尚未接入数据绑定应用');
        publish({ applyingArtifact: true, error: '' });
        try {
            const result = await host.applyBinding(envelope, { runId: artifact.runId, signal: lifetime.signal, onCommit: () => {
                check(); stored.artifactWrites = { ...stored.artifactWrites, [artifact.key]: true }; persist();
            } }); check();
            stored.consumed = { ...stored.consumed, [artifact.key]: String(result.draftRevision) }; delete stored.artifactWrites?.[artifact.key]; persist(); bindingContext = null;
            publish({ artifact: { ...artifact, savedId: String(result.draftRevision), uncertainWrite: false } });
            if (learn) {
                try {
                    if (!api.learnDataBinding) throw new Error('学习接口不可用');
                    const response = await api.learnDataBinding({ rawResponse: {}, sourceData: {}, componentDefaultData: {},
                        component: { id: envelope.target.componentId, name: envelope.target.componentName, type: envelope.target.componentType }, sourceFields: envelope.draft.sourceFields,
                        templateTargets: envelope.draft.bindings.map(item => ({ target: item.target, label: item.label })), currentConfig: { templateBinding: { enabled: true, sourcePath: envelope.draft.sourcePath, template: {}, bindings: envelope.draft.bindings } },
                        userPrompt: '用户已在统一 Agent 审核卡片中确认该数据绑定。', accepted: true }, lifetime.signal); check();
                    publish({ artifact: { ...artifact, savedId: String(result.draftRevision), learned: response.learned } });
                } catch { if (active()) publish({ artifact: { ...artifact, savedId: String(result.draftRevision), learningFailed: true } }); }
            }
            return result;
        } catch (error) {
            if (active()) {
                if (error instanceof BindingCommitError && !error.uncertain) { delete stored.artifactWrites?.[artifact.key]; persist(); }
                publish({ artifact: { ...artifact, uncertainWrite: Boolean(stored.artifactWrites?.[artifact.key]) }, error: messageOf(error) });
            }
            throw error;
        } finally { publish({ applyingArtifact: false }); }
    }
    async function applyCombination(draft: CombinationDraft) {
        const artifact = state.artifact;
        if (!artifact || artifact.kind !== 'combination' || artifact.savedId || artifact.dismissed || state.applyingArtifact || state.executing || state.submitting || state.stopping || state.approving || state.restoring || state.loadingExecution || state.continuing || state.pending || state.pendingContinuation) return;
        if (artifact.uncertainWrite || stored.artifactWrites?.[artifact.key]) throw new Error('上次组合保存结果未确认，请重新读取组合核对后再生成');
        const envelope = normalizeCombinationDraft({ ...artifact.envelope, draft });
        const host = options.host(), identity = await host.request(''); check();
        if (options.host().key !== host.key || identity.scope !== 'COMPONENT' || identity.context?.componentCombination?.combinationId !== envelope.target.combinationId) throw new Error('请返回草稿对应的组件组合编辑器');
        if (state.applyingArtifact || state.artifact?.key !== artifact.key) return;
        if (!host.applyCombination) throw new Error('当前编辑器无法应用组件组合草稿');
        publish({ applyingArtifact: true, error: '' });
        try {
            const result = await host.applyCombination(envelope, { runId: artifact.runId, signal: lifetime.signal, onCommit: () => {
                check(); stored.artifactWrites = { ...stored.artifactWrites, [artifact.key]: true }; persist();
            } }); check();
            stored.consumed = { ...stored.consumed, [artifact.key]: String(result.definitionHash) }; delete stored.artifactWrites?.[artifact.key]; persist();
            publish({ artifact: { ...artifact, savedId: String(result.definitionHash), uncertainWrite: false } }); return result;
        } catch (error) {
            if (active()) {
                if (error instanceof ArtifactCommitError && !error.uncertain) { delete stored.artifactWrites?.[artifact.key]; persist(); }
                publish({ artifact: { ...artifact, uncertainWrite: Boolean(stored.artifactWrites?.[artifact.key]) }, error: messageOf(error) });
            }
            throw error;
        } finally { publish({ applyingArtifact: false }); }
    }
    async function applyCustom() {
        const artifact = state.artifact;
        if (!artifact || artifact.kind !== 'custom' || artifact.savedId || artifact.dismissed || state.applyingArtifact || state.executing || state.submitting || state.continuing || state.pendingContinuation) return;
        if (artifact.uncertainWrite || stored.artifactWrites?.[artifact.key]) throw new Error('上次组件保存结果未确认，请重新读取组件核对后再生成；不会重复应用。');
        const host = options.host(), identity = await host.request(''); check();
        if (options.host().key !== host.key || identity.scope !== 'COMPONENT' || identity.context?.customComponent?.componentId !== artifact.envelope.target.componentId) throw new Error('请返回草稿对应的组件编辑器');
        if (state.applyingArtifact || state.artifact?.key !== artifact.key) return;
        if (!host.applyCustom) throw new Error('当前编辑器无法应用自定义组件草稿');
        publish({ applyingArtifact: true, error: '' });
        try {
            const result = await host.applyCustom(artifact.envelope, { runId: artifact.runId, signal: lifetime.signal, onCommit: () => { check(); stored.artifactWrites = { ...stored.artifactWrites, [artifact.key]: true }; persist(); } }); check();
            stored.consumed = { ...stored.consumed, [artifact.key]: String(result.sourceHash) }; delete stored.artifactWrites?.[artifact.key]; persist();
            publish({ artifact: { ...artifact, savedId: String(result.sourceHash), uncertainWrite: false } }); return result;
        } catch (error) {
            if (active()) {
                if (error instanceof ArtifactCommitError && !error.uncertain) { delete stored.artifactWrites?.[artifact.key]; persist(); }
                publish({ artifact: { ...artifact, uncertainWrite: Boolean(stored.artifactWrites?.[artifact.key]) }, error: messageOf(error) });
            }
            throw error;
        } finally { publish({ applyingArtifact: false }); }
    }
    function dashboardEnvelope(selection: DashboardSelection): AgentDashboardDraftEnvelope {
        const artifact = state.artifact;
        if (artifact?.kind === 'dashboard') return artifact.envelope;
        if (artifact?.kind === 'dashboard-design') {
            const candidate = artifact.design.candidates.find(item => item.key === selection.candidateKey);
            if (candidate) return candidate.envelope;
        }
        throw new Error('请先选择有效的驾驶舱方案');
    }
    async function writeDashboard(prepared: PreparedDashboard, selection: DashboardSelection, replaceCurrent: boolean, undo = false) {
        if (readOnlyDashboards.has(prepared)) throw new Error('历史方案仅供比较，请返回当前轮次后应用');
        const artifact = state.artifact;
        if (!artifact || !['dashboard', 'dashboard-design'].includes(artifact.kind) || state.applyingArtifact || state.executing || state.submitting || state.continuing || state.pendingContinuation || artifact.dismissed) return;
        if (artifact.kind !== 'dashboard' && artifact.kind !== 'dashboard-design') return;
        if (prepared.dataMode !== selection.dataMode) throw new Error('数据模式已变化，请等待当前模式的真实预览完成');
        if (undo ? !artifact.savedId || artifact.undone : Boolean(artifact.savedId)) return;
        if (artifact.uncertainWrite || stored.artifactWrites?.[artifact.key]) throw new Error('上次页面保存回执未确认，请刷新核对结果；当前草稿不会重复写入。');
        const envelope = dashboardEnvelope(selection), { host, identity } = await artifactIdentity(artifact);
        if (state.applyingArtifact || state.artifact?.key !== artifact.key) return;
        if (identity.projectId !== envelope.target.projectId || identity.pageUid !== envelope.target.pageUid) throw new Error('请返回草稿的目标页面后应用');
        if (undo ? !host.undoDashboard : !host.applyDashboard) throw new Error('当前页面不支持驾驶舱应用');
        publish({ applyingArtifact: true, error: '' });
        const onCommit = () => { check(); stored.artifactWrites = { ...stored.artifactWrites, [artifact.key]: true }; persist(); };
        try {
            const result = undo ? await host.undoDashboard!(prepared, { runId: artifact.runId, signal: lifetime.signal, onCommit }) : await host.applyDashboard!(envelope, prepared, { runId: artifact.runId, replaceCurrent, signal: lifetime.signal, onCommit }); check();
            stored.consumed = { ...stored.consumed, [artifact.key]: String(result.draftRevision) }; delete stored.artifactWrites?.[artifact.key]; persist();
            publish({ artifact: { ...artifact, savedId: String(result.draftRevision), uncertainWrite: false, ...(undo ? { undone: true } : {}) }, dashboardRefinement: undefined }); return result;
        } catch (error) {
            if (active()) {
                if (error instanceof ArtifactCommitError && !error.uncertain) { delete stored.artifactWrites?.[artifact.key]; persist(); }
                publish({ artifact: { ...artifact, uncertainWrite: Boolean(stored.artifactWrites?.[artifact.key]) }, error: messageOf(error) });
            } throw error;
        } finally { publish({ applyingArtifact: false }); }
    }
    return {
        subscribe: (listener: () => void) => { listeners.add(listener); return () => listeners.delete(listener); }, getSnapshot: () => state, ensureConversation,
        open: () => { publish({ visible: true }); void restore(); }, minimize: () => publish({ visible: false }), restore, history, refresh, send, stop, approval,
        resume: () => { stopped = false; return state.pendingContinuation ? continueAfterResults() : runAndFollow(); }, retry: () => state.pendingContinuation ? continueAfterResults() : state.pending ? send(state.pending.input, state.pending.modelId, state.pending.attachmentIds, true) : runAndFollow(),
        loadExecution, continueAfterResults, localReceipt: (callId: string) => stored.receipts?.[callId],
        reportError: (error: unknown) => publish({ error: messageOf(error) }),
        setDraftText: (draftText: string) => {
            const componentReference = trackDraftComponent(state.draftText, draftText, state.componentReference);
            publish({ draftText, componentReference }); saveDraft();
        },
        selectData: (selectedData: ConversationDraft['selectedData']) => { publish({ selectedData }); saveDraft(); },
        recordDraftFiles: (ownerKey: string, hasFiles: boolean) => {
            if (hasFiles) hasDraftFiles.add(ownerKey); else hasDraftFiles.delete(ownerKey);
            if (ownerKey === state.draftKey) saveDraft();
        },
        resumeDraft: (localKey: string) => { if (!navigationBlocked()) selectConversation(null, localKey); },
        forgetDraft: (id: string) => {
            const ownerKey = readDraft(id).ownerKey || draftOwners.get(id) || id;
            if (stored.heldSubmissions?.[id]) { delete stored.heldSubmissions[id]; persist(); }
            options.storage.removeItem(draftStorage(id)); draftOwners.delete(id); return ownerKey;
        },
        conversationUpdated: (row: Awaited<ReturnType<typeof api.fetchAgentConversation>>) => {
            if (row.id === state.conversationId) publish({ conversationTitle: row.title, archivedAt: row.archivedAt });
        },
        referenceComponent: (component: AgentComposerComponent, range?: ComposerRange) => {
            if (state.archivedAt) throw new Error('请先恢复会话或新建会话，再添加组件引用');
            const inserted = replaceDraftComponent(state.draftText, state.componentReference, component, range);
            bindingContext = null;
            publish({ draftText: inserted.value, componentReference: inserted.componentReference, dashboardRefinement: undefined }); saveDraft();
            return inserted;
        },
        applyBinding,
        applyCustom,
        applyCombination,
        prepareCombination: async (input: string) => {
            await restore(); check();
            if (state.pending || state.pendingContinuation || state.continuing || state.applyingArtifact || state.submitting || state.executing || state.stopping || state.approving || state.restoring || state.loadingExecution || state.run && pendingStatuses.has(state.run.status)) throw new Error('请先完成或停止当前任务');
            if (state.artifact && !state.artifact.savedId && !state.artifact.dismissed) throw new Error('请先保存或关闭已有待审核草稿');
            const identity = await options.host().request(''); check();
            if (identity.scope !== 'COMPONENT' || !identity.context?.componentCombination) throw new Error('请先打开组件组合编辑器');
            publish({ visible: true, componentReference: undefined, composerDraft: { id: crypto.randomUUID(), text: input } });
        },
        prepareCustomComponent: async (input: string) => {
            await restore(); check();
            if (state.pending || state.pendingContinuation || state.continuing || state.applyingArtifact || state.submitting || state.executing || state.run && pendingStatuses.has(state.run.status)) throw new Error('请先完成或停止当前任务');
            if (state.artifact && !state.artifact.savedId && !state.artifact.dismissed) throw new Error('请先保存或关闭已有待审核草稿');
            const identity = await options.host().request(''); check();
            if (identity.scope !== 'COMPONENT' || !identity.context?.customComponent) throw new Error('请先打开自定义组件编辑器');
            publish({ visible: true, componentReference: undefined, composerDraft: { id: crypto.randomUUID(), text: input } });
        },
        loadDashboardHistory: async (signal?: AbortSignal) => {
            const artifact = state.artifact;
            if (artifact?.kind !== 'dashboard-design') return [];
            const generation = conversationGeneration, hostKey = options.host().key;
            const requestSignal = signal ? AbortSignal.any([signal, lifetime.signal]) : lifetime.signal;
            const rounds: DashboardDesignArtifact[] = [], seen = new Set([artifact.runId]);
            let parentRunId = artifact.design.parentRunId;
            check(requestSignal);
            while (parentRunId && rounds.length < 4 && !seen.has(parentRunId)) {
                seen.add(parentRunId);
                const run = await api.fetchAgentRun(parentRunId, requestSignal); check(requestSignal);
                if (state.artifact?.key !== artifact.key || generation !== conversationGeneration || options.host().key !== hostKey) throw new Error('页面设计草稿已变化，请重新加载历史轮次');
                const step = run.plan?.steps.find(item => item.toolName === 'chart.design_dashboard');
                if (run.status !== 'SUCCEEDED' || !step || run.projectId !== artifact.design.target.projectId || run.pageUid !== artifact.design.target.pageUid) break;
                const round = await normalizeArtifact(run, { stepKey: step.key, callId: 'history:' + run.id, input: step.input, toolName: step.toolName }); check(requestSignal);
                if (round.kind !== 'dashboard-design' || round.design.target.projectId !== artifact.design.target.projectId || round.design.target.pageUid !== artifact.design.target.pageUid) break;
                if (round.design.phase === 'proposals') rounds.unshift(round);
                parentRunId = round.design.parentRunId;
            }
            check(requestSignal);
            if (state.artifact?.key !== artifact.key || generation !== conversationGeneration || options.host().key !== hostKey) throw new Error('页面设计草稿已变化，请重新加载历史轮次');
            dashboardHistory.clear();
            for (const round of rounds) dashboardHistory.set(round.key, { ownerKey: artifact.key, artifact: round });
            return rounds;
        },
        prepareDashboard: async (selection: DashboardSelection, signal?: AbortSignal, historyKey?: string) => {
            const artifact = state.artifact!;
            const historical = historyKey ? dashboardHistory.get(historyKey) : undefined;
            if (historyKey && historical?.ownerKey !== artifact?.key) throw new Error('历史轮次已变化，请重新加载后比较');
            const envelope = historical ? historical.artifact.design.candidates.find(candidate => candidate.key === selection.candidateKey)?.envelope : dashboardEnvelope(selection);
            if (!envelope) throw new Error('请先选择有效的驾驶舱方案');
            const { host } = await artifactIdentity(artifact);
            if (!host.prepareDashboard) throw new Error('当前工作区不支持驾驶舱预览');
            const prepared = await host.prepareDashboard(envelope, selection, signal ? AbortSignal.any([signal, lifetime.signal]) : lifetime.signal); check();
            signal?.throwIfAborted();
            if (options.host().key !== host.key || state.artifact?.key !== artifact.key) throw new Error('工作区或草稿已变化，请在原页面重新预览');
            if (historyKey) readOnlyDashboards.add(prepared);
            return prepared;
        },
        dashboardReview: (key: string) => stored.dashboardReviews?.[key],
        saveDashboardReview: (key: string, selection: DashboardSelection, answers: Record<string, string>) => { stored.dashboardReviews = { ...stored.dashboardReviews, [key]: { selection, answers } }; persist(); },
        applyDashboard: (prepared: PreparedDashboard, selection: DashboardSelection, replaceCurrent: boolean) => writeDashboard(prepared, selection, replaceCurrent),
        undoDashboard: (prepared: PreparedDashboard, selection: DashboardSelection) => writeDashboard(prepared, selection, false, true),
        approveDashboard: async (prepared: PreparedDashboard) => {
            if (readOnlyDashboards.has(prepared)) throw new Error('历史方案仅供比较，请返回当前轮次后确认效果');
            const artifact = state.artifact;
            if (!artifact || artifact.kind !== 'dashboard' && artifact.kind !== 'dashboard-design' || !artifact.savedId || artifact.undone || artifact.approved || artifact.uncertainWrite || state.applyingArtifact || state.continuing || state.pendingContinuation) return;
            const { host } = await artifactIdentity(artifact);
            if (!host.approveDashboard) throw new Error('当前工作区不支持布局确认');
            publish({ applyingArtifact: true });
            try { await host.approveDashboard(prepared, lifetime.signal); check(); if (state.artifact?.key === artifact.key) publish({ artifact: { ...artifact, approved: true } }); }
            finally { publish({ applyingArtifact: false }); }
        },
        continueDashboardDesign: async (answers: Record<string, string>, selection: DashboardSelection, candidateCount: 2 | 3, modelId?: string) => {
            const artifact = state.artifact;
            if (artifact?.kind !== 'dashboard-design' || artifact.savedId || artifact.dismissed || answers.variation === 'locked' || artifact.design.questions.some(question => question.required && !answers[question.key]?.trim())) return false;
            await artifactIdentity(artifact);
            return send('根据以上回答继续生成页面设计方案', modelId, [], false, { target: artifact.design.target, artifactKey: artifact.key, context: { runId: artifact.runId, answers, dataMode: selection.dataMode, candidateCount, ...(selection.candidateKey ? { candidateKey: selection.candidateKey } : {}) } });
        },
        prepareDashboardRefinement: async (selection: DashboardSelection, candidateCount: 2 | 3) => {
            if (state.pending || state.pendingContinuation || state.continuing || state.applyingArtifact || state.submitting || state.executing || state.stopping || state.approving || state.restoring || state.loadingExecution || state.run && pendingStatuses.has(state.run.status)) throw new Error('请先完成或停止当前任务');
            const artifact = state.artifact, candidateKey = selection.candidateKey;
            if (artifact?.kind !== 'dashboard-design' || artifact.savedId || artifact.dismissed || !candidateKey || !artifact.design.candidates.some(candidate => candidate.key === candidateKey)) throw new Error('请先选择当前轮次的有效方案');
            const { host, identity } = await artifactIdentity(artifact);
            if (identity.projectId !== artifact.design.target.projectId || identity.pageUid !== artifact.design.target.pageUid) throw new Error('请返回页面设计的目标页继续调整');
            publish({ visible: true, componentReference: undefined, dashboardRefinement: { artifactKey: artifact.key, candidateKey, dataMode: selection.dataMode, candidateCount, hostKey: host.key }, composerDraft: { id: crypto.randomUUID(), text: '保留 ' + candidateKey + ' 方案的布局，调整' } });
        },
        cancelDashboardRefinement: () => {
            if (state.pending || state.pendingContinuation || state.submitting || state.executing || state.stopping || state.approving || state.continuing) return;
            publish({ dashboardRefinement: undefined });
        },
        previewBinding: async (draft: AgentDataBindingDraft) => {
            const artifact = state.artifact;
            if (!artifact || artifact.kind !== 'binding') throw new Error('当前没有数据绑定草稿');
            const { host } = await artifactIdentity(artifact);
            if (!host.previewBinding) throw new Error('当前页面不支持绑定预览');
            const result = await host.previewBinding(normalizeAgentDataBindingDraftInput({ ...artifact.envelope, draft })); check(); return result;
        },
        prepareBinding: async (context: AgentDataBindingPlanningContext) => {
            await restore(); check();
            if (state.pending || state.pendingContinuation || state.continuing || state.applyingArtifact || state.submitting || state.executing || state.run && pendingStatuses.has(state.run.status)) throw new Error('请先完成或停止当前任务');
            const current = await options.host().request(''); check();
            if (current.projectId !== context.projectId || current.pageUid !== context.pageUid) throw new Error('当前页面已变化，请重新选择组件');
            bindingContext = context; publish({ visible: true, componentReference: undefined, dashboardRefinement: undefined, composerDraft: { id: crypto.randomUUID(), text: '请为当前组件生成数据字段绑定草稿，只匹配能够明确对应的字段。' } });
        },
        canStartConversation: () => !navigationBlocked(true),
        newConversation: () => {
            if (navigationBlocked(true)) return;
            selectConversation(null);
        },
        switchConversation: async (conversationId: string) => {
            if (navigationBlocked()) return false;
            publish({ restoring: true });
            try {
                const row = await api.fetchAgentConversation(conversationId, lifetime.signal); check();
                selectConversation(row);
                await history();
                const run = !row.archivedAt && await conversationRun(row.activeRunId); check();
                if (run) { setRun(run); await loadExecution(); }
                return true;
            } catch (error) { if (active()) publish({ error: messageOf(error) }); return false; }
            finally { publish({ restoring: false }); }
        },
        consumeArtifact: (savedId: string) => {
            if (!state.artifact) return; stored.consumed = { ...stored.consumed, [state.artifact.key]: savedId }; persist(); publish({ artifact: { ...state.artifact, savedId }, dashboardRefinement: undefined });
        },
        dismissArtifact: () => { if (state.artifact && !state.applyingArtifact) { stored.consumed = { ...stored.consumed, [state.artifact.key]: 'dismissed' }; persist(); publish({ artifact: { ...state.artifact, dismissed: true }, dashboardRefinement: undefined }); } },
        answerClarification: (clarification: AgentClarificationReply, modelId?: string) => send(
            [clarification.option, clarification.detail].filter(Boolean).join('\n'), modelId, [], false, undefined, { clarification }
        ),
        loadRun: async (runId: string) => {
            if (state.applyingArtifact || state.submitting || state.executing || state.continuing || state.pendingContinuation || state.restoring) return;
            publish({ restoring: true });
            try { const run = await api.fetchAgentRun(runId, lifetime.signal); check(); setRun(run); await restoreArtifact(run); await loadExecution(); }
            catch (error) { if (active()) publish({ error: messageOf(error) }); }
            finally { publish({ restoring: false }); }
        },
        dispose: () => { lifetime.abort(); planning?.abort(); execution?.abort(); resultRequest?.abort(); for (const [runId, host] of executionHosts) { host.stopRun?.(runId); host.finishRun?.(runId); } executionHosts.clear(); listeners.clear(); }
    };
}
export type AgentClient = ReturnType<typeof createAgentClient>;
