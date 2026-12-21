import { findComponentById, freezeDocument, PageLockConflictError, readDocument, record, RevisionConflictError, walkComponents, type DataRecord, type ScreenComponent, type ScreenDocument, type ScreenSession } from '@w3d/screen-core';
import { compileSceneRecipe, mergeSceneRecipe } from '@w3d/contracts';
import { ArtifactCommitError } from '@w3d/agent-react/core/artifact-write';
import { fingerprintPageContent, hashAgentDashboardDraft, normalizeAgentDashboardDraftInput, type AgentDashboardDataMode, type AgentDashboardDraftComponent, type AgentDashboardDraftEnvelope, type AgentLayoutReference } from '@w3d/agent-react/artifacts/dashboard/schema';
import { resolveSectionCardPreset } from './presets';
import { dashboardSourceComponents, inheritDashboardData, resolveDashboardScene } from './data';
import { inheritDashboardSceneResource, rebindDashboardResourceScenes } from './resources';
import type { DashboardComponent } from './source-adapters';

import type { DashboardSelection, PreparedDashboard } from '@w3d/agent-react/artifacts/dashboard/types';
export type { DashboardSelection, PreparedDashboard };
export interface DashboardServices {
    supports: (type: string) => boolean;
    create: (type: string, id: string) => ScreenComponent;
    template: (reference: AgentLayoutReference, mode: AgentDashboardDataMode, signal: AbortSignal) => Promise<ScreenDocument>;
    validateReference: (reference: AgentLayoutReference, signal: AbortSignal) => Promise<void>;
    blueprint: (reference: { blueprintRef: string; sourceHash: string }, signal: AbortSignal) => Promise<DataRecord>;
}
interface Preparation { session: ScreenSession; authorSession: ScreenSession; assertCurrent?: () => void; hash: string; sourceHash: string; pageSettings: string; envelope: AgentDashboardDraftEnvelope; previous: ScreenDocument; applied?: ScreenDocument; appliedAuthor?: ScreenDocument; undone?: boolean; renderReady?: boolean }
const preparations = new WeakMap<PreparedDashboard, Preparation>();
export function setDashboardRenderStatus(prepared: PreparedDashboard, status: { errors: string[]; pending: number }) {
    const proof = preparations.get(prepared); if (proof) proof.renderReady = !status.errors.length && status.pending === 0;
}

export function mergeDashboardOption(target: DataRecord, patch: DataRecord): DataRecord {
    for (const [key, value] of Object.entries(patch)) {
        if (['__proto__', 'constructor', 'prototype'].includes(key)) throw new Error('草稿包含不安全的配置字段');
        target[key] = value && typeof value === 'object' && !Array.isArray(value) ? mergeDashboardOption({ ...record(target[key]) }, record(value)) : structuredClone(value);
    }
    return target;
}
const settings = (document: ScreenDocument) => JSON.stringify([document.editCanvasConfig, document.requestGlobalConfig]);
async function assertTarget(session: ScreenSession, envelope: AgentDashboardDraftEnvelope) {
    const snapshot = session.getSnapshot(), target = envelope.target, canvas = snapshot.document.editCanvasConfig;
    if (canvas.projectId !== target.projectId || canvas.pageUid !== target.pageUid) throw new Error('当前页面与草稿目标不一致，请返回原页面或重新生成');
    if (target.baseCanvas && (canvas.width !== target.baseCanvas.width || canvas.height !== target.baseCanvas.height)) throw new Error('画布尺寸已变化，请重新生成草稿');
    const fingerprint = await fingerprintPageContent(snapshot.document.componentList);
    if (target.pageEmpty ? snapshot.document.componentList.length > 0 : !target.baseContentHash || fingerprint !== target.baseContentHash) throw new Error('页面内容已变化，请重新生成草稿');
    return fingerprint;
}
function assertSupported(components: AgentDashboardDraftComponent[], services: DashboardServices) {
    for (const component of components) {
        if (!services.supports(component.componentType)) throw new Error('组件尚未迁入 React：' + component.componentType);
        if (component.children) assertSupported(component.children, services);
    }
}
function construct(components: AgentDashboardDraftComponent[], mode: AgentDashboardDataMode, sources: DashboardComponent[], services: DashboardServices): ScreenComponent[] {
    return components.map(component => {
        const instance = services.create(component.componentType, crypto.randomUUID()) as DashboardComponent;
        instance.attr = { ...instance.attr, ...component.attr };
        instance.chartConfig = { ...instance.chartConfig, title: component.name };
        if (component.containerSlot) instance.containerSlot = component.containerSlot;
        const patch = mode === 'sample' && component.sampleOption ? component.sampleOption : component.option;
        if (component.componentType === 'ScreenSectionCard') resolveSectionCardPreset(instance.option, patch);
        instance.option = mergeDashboardOption(instance.option, patch);
        if (component.componentType === 'ScreenSectionCard') instance.containerConfig = { ...record(instance.containerConfig), contentOffsetTop: Number(instance.option.headerHeight) + Number(instance.option.headerGap) };
        inheritDashboardData(instance, component, sources, mode);
        instance.agentSemanticRef = component.key;
        if (component.children?.length) {
            instance.isContainer = true; instance.childrenList = construct(component.children, mode, sources, services);
            instance.containerConfig = { ...record(instance.containerConfig), ...(instance.key === 'Container' ? { padding: 0 } : {}), overflow: 'visible', layout: 'free', background: 'transparent', border: { width: 0, color: 'transparent', style: 'solid', radius: 0 } };
            instance.childrenList.forEach(child => { child.parentId = instance.id; });
        }
        return instance;
    });
}
function applyDashboardContent(document: ScreenDocument, content: ScreenDocument) {
    document.componentList = structuredClone(content.componentList);
    document.editCanvasConfig = { ...document.editCanvasConfig, ...structuredClone(content.editCanvasConfig) };
    document.requestGlobalConfig = structuredClone(content.requestGlobalConfig);
}
export async function prepareDashboard(session: ScreenSession, input: AgentDashboardDraftEnvelope, mode: AgentDashboardDataMode, services: DashboardServices, signal: AbortSignal, authorSession = session, assertCurrent?: () => void): Promise<PreparedDashboard> {
    signal.throwIfAborted();
    assertCurrent?.();
    const previous = authorSession.getSnapshot().document;
    const envelope = normalizeAgentDashboardDraftInput(input as unknown as DataRecord), draft = envelope.draft;
    const before = session.getSnapshot().document, sourceHash = await assertTarget(session, envelope), pageSettings = settings(before);
    const sources = dashboardSourceComponents(before.componentList as DashboardComponent[]);
    const sceneOnly = Boolean(!draft.templateReference && draft.scene.recipe && draft.scene.operation);
    let content: ScreenDocument, detachedSceneSource = false;
    if (draft.templateReference) content = readDocument(await services.template(draft.templateReference, mode, signal));
    else {
        assertSupported(draft.components, services);
        content = { editCanvasConfig: structuredClone(before.editCanvasConfig), requestGlobalConfig: structuredClone(before.requestGlobalConfig), componentList: construct(draft.components, mode, sources, services) };
        const targets = dashboardSourceComponents(content.componentList as DashboardComponent[]), source = draft.layout === 'digital-twin' && draft.scene.source === 'reuse' ? resolveDashboardScene(before.componentList as DashboardComponent[], draft.scene.targetComponentId) : undefined;
        const stage = targets.find(component => component.key === 'W3DEditor');
        if (source && stage) inheritDashboardSceneResource(stage, source);
        if (draft.scene.recipe) {
            if (!stage) throw new Error('场景草稿缺少 W3DEditor 载体');
            const current = draft.scene.targetComponentId ? findComponentById(before, draft.scene.targetComponentId) : undefined;
            if (draft.scene.operation === 'update' && (!current || (current.key || current.chartConfig?.key) !== 'W3DEditor')) throw new Error('目标三维场景已不存在，请重新生成草稿');
            const blueprint = await services.blueprint(draft.scene.recipe, signal); signal.throwIfAborted();
            const generated = compileSceneRecipe(blueprint, { ...draft.scene.recipe, dataMode: mode });
            const projectData = mergeSceneRecipe(current?.option.projectData, generated, { mode: draft.scene.mergeMode });
            detachedSceneSource = Boolean(current?.option.projectSource);
            if (sceneOnly) {
                content = structuredClone(before);
                if (draft.scene.operation === 'update') {
                    const target = findComponentById(content, current!.id)!;
                    target.option.projectData = projectData; target.option.projectSource = null;
                } else { stage.option.projectData = projectData; stage.option.projectSource = null; content.componentList.unshift(stage); }
            } else { stage.option.projectData = projectData; stage.option.projectSource = null; }
        }
        rebindDashboardResourceScenes(targets, sources, source && stage ? { source, target: stage } : undefined);
        if (targets.some(component => Object.hasOwn(component, 'agentDataSource'))) targets.filter(component => component.key === 'ScreenTopInfoBar').forEach(component => { Object.assign(component.option, { rightValue: '保留已有数据', rightSubValue: '未匹配项待接入' }); });
        if (draft.layoutReference) await services.validateReference(draft.layoutReference, signal);
    }
    for (const component of walkComponents(content.componentList)) if (!services.supports(String(component.key || component.chartConfig?.key))) throw new Error('模板包含尚未迁入 React 的组件：' + (component.key || component.chartConfig?.key));
    if (!content.componentList.length) throw new Error('草稿没有可应用的组件');
    if (!sceneOnly) content.editCanvasConfig = { ...content.editCanvasConfig, width: draft.canvas.width, height: draft.canvas.height,
        projectId: envelope.target.projectId, pageUid: envelope.target.pageUid, ...(draft.background ? { background: draft.background } : {}),
        layoutLearning: { reference: draft.layoutReference, generationMode: draft.generationMode || 'compose', modules: draft.modules, draftHash: await hashAgentDashboardDraft(envelope) } };
    signal.throwIfAborted();
    if (sourceHash !== await assertTarget(session, envelope) || settings(session.getSnapshot().document) !== pageSettings || authorSession.getSnapshot().document !== previous) throw new Error('准备预览期间页面已变化，请重新生成草稿');
    assertCurrent?.();
    const preview = session.previewChange({ label: '预览 Agent 驾驶舱', origin: 'agent' }, document => applyDashboardContent(document, content));
    const prepared: PreparedDashboard = Object.freeze({ document: freezeDocument(preview), dataMode: mode, inheritedData: [...walkComponents(preview.componentList)].some(component => Object.hasOwn(component, 'agentDataSource')), componentCount: [...walkComponents(preview.componentList)].length, replaceCurrentRequired: !sceneOnly && !envelope.target.pageEmpty, detachedSceneSource });
    preparations.set(prepared, { session, authorSession, assertCurrent, hash: await hashAgentDashboardDraft(envelope), sourceHash, pageSettings, envelope, previous });
    return prepared;
}
async function persist(session: ScreenSession, label: string, runId: string, onCommit: () => void, update: (document: ScreenDocument) => void) {
    const revision = session.getSnapshot().draftRevision;
    onCommit();
    try { return await session.commit({ label, origin: 'agent', turnId: runId }, revision, update); }
    catch (error) {
        const status = error && typeof error === 'object' && 'status' in error ? Number(error.status) : 0;
        const rejected = error instanceof RevisionConflictError || error instanceof PageLockConflictError || status >= 400 && status < 500 && status !== 408;
        throw new ArtifactCommitError(rejected ? error instanceof Error ? error.message : String(error) : '页面保存回执尚未确认，请刷新核对结果；不会自动重复应用。', !rejected);
    }
}
export async function applyDashboard(session: ScreenSession, input: AgentDashboardDraftEnvelope, prepared: PreparedDashboard, options: { runId: string; replaceCurrent: boolean; signal: AbortSignal; onCommit: () => void }) {
    const proof = preparations.get(prepared); options.signal.throwIfAborted();
    if (!proof || proof.session !== session || proof.applied || proof.hash !== await hashAgentDashboardDraft(input)) throw new Error('请先预览当前草稿后再应用');
    if (!proof.renderReady) throw new Error('真实预览尚未完成或存在渲染错误，请先检查预览');
    const snapshot = session.getSnapshot();
    if (snapshot.agentExecuting || snapshot.committing || snapshot.saveState === 'saving') throw new Error('页面正在执行或保存，请稍后应用');
    const release = session.lockForAgent();
    try {
        if (proof.sourceHash !== await assertTarget(session, proof.envelope) || settings(session.getSnapshot().document) !== proof.pageSettings) throw new Error('预览后页面已变化，请重新生成草稿');
        if (proof.authorSession.getSnapshot().document !== proof.previous) throw new Error('预览后作者文档已变化，请重新生成草稿');
        proof.assertCurrent?.();
        if (prepared.replaceCurrentRequired && !options.replaceCurrent) throw new Error('请先确认替换当前页面全部内容');
        options.signal.throwIfAborted();
        const result = await persist(session, '应用 Agent 驾驶舱', options.runId, options.onCommit, document => applyDashboardContent(document, prepared.document));
        proof.applied = session.getSnapshot().document;
        proof.appliedAuthor = proof.authorSession.getSnapshot().document;
        return { committed: true, draftRevision: result.draftRevision, appliedCount: prepared.componentCount };
    } finally { release(); }
}
export async function undoDashboard(session: ScreenSession, prepared: PreparedDashboard, options: { runId: string; signal: AbortSignal; onCommit: () => void }) {
    const proof = preparations.get(prepared); options.signal.throwIfAborted();
    if (!proof || proof.session !== session || !proof.applied || proof.undone) throw new Error('本次生成已撤销或不在当前工作区');
    const snapshot = session.getSnapshot(); if (snapshot.agentExecuting || snapshot.committing || snapshot.saveState === 'saving') throw new Error('页面正在执行或保存');
    const release = session.lockForAgent();
    try {
        const document = session.getSnapshot().document;
        if (settings(document) !== settings(proof.applied) || await fingerprintPageContent(document.componentList) !== await fingerprintPageContent(proof.applied.componentList)) throw new Error('页面已有后续更改，请先撤销后续更改再撤销本次生成');
        if (JSON.stringify(proof.authorSession.getSnapshot().document) !== JSON.stringify(proof.appliedAuthor)) throw new Error('作者文档已有后续更改，请先撤销后续更改再撤销本次生成');
        proof.assertCurrent?.();
        options.signal.throwIfAborted();
        const result = await persist(proof.authorSession, '撤销 Agent 驾驶舱并保存', options.runId, options.onCommit, document => {
            document.componentList = structuredClone(proof.previous.componentList); document.editCanvasConfig = structuredClone(proof.previous.editCanvasConfig); document.requestGlobalConfig = structuredClone(proof.previous.requestGlobalConfig);
        }); proof.undone = true; return { committed: true, draftRevision: result.draftRevision, undone: true };
    } finally { release(); }
}
export async function dashboardFeedback(session: ScreenSession, prepared: PreparedDashboard) {
    const proof = preparations.get(prepared), snapshot = session.getSnapshot();
    if (!proof || proof.session !== session || !proof.applied || proof.undone || !proof.envelope.draft.layoutReference) throw new Error('当前生成结果没有可确认的布局参考');
    if (snapshot.dirty || settings(snapshot.document) !== settings(proof.applied) || await fingerprintPageContent(snapshot.document.componentList) !== await fingerprintPageContent(proof.applied.componentList)) throw new Error('页面已变化，请先检查本次生成效果');
    if (JSON.stringify(proof.authorSession.getSnapshot().document) !== JSON.stringify(proof.appliedAuthor)) throw new Error('作者文档已变化，请先检查本次生成效果');
    proof.assertCurrent?.();
    const { target, draft } = proof.envelope;
    return { projectId: target.projectId, pageUid: target.pageUid, revision: snapshot.draftRevision, reference: draft.layoutReference, generationMode: draft.generationMode || 'compose', summary: draft.summary, modules: draft.modules.map(module => ({ kind: module.kind, title: module.title })), canvas: draft.canvas, dataMode: prepared.dataMode, verdict: 'approved' };
}
