import { findComponentById, record, RevisionConflictError, type DataRecord, type ScreenComponent, type ScreenSession } from '@w3d/screen-core';
import { applyComponentDataTransform, collectTemplateBindingTargets, type DataTransformTemplateBindingConfig } from '@w3d/screen-core/data';
import { hashDataBindingConfig, normalizeAgentDataBindingDraftInput, type AgentDataBindingDraftEnvelope } from '@w3d/agent-react/artifacts/binding/schema';
import { loadBindingTemplate, resolveBindingTemplate, sameTemplateInput } from '../../../../editors/screen/data/template/defaults';
import { BindingCommitError } from '@w3d/agent-react/core/artifact-write';

export function componentBinding(component: ScreenComponent): DataTransformTemplateBindingConfig {
    return record(record(component.request).dataTransformConfig).templateBinding as DataTransformTemplateBindingConfig || {};
}

export function componentBindingTemplate(component: ScreenComponent) {
    return resolveBindingTemplate(componentBinding(component), component.option.dataset);
}

export async function applyBindingDraft(session: ScreenSession, input: AgentDataBindingDraftEnvelope, options: {
    runId: string; signal: AbortSignal; onCommit: () => void;
}): Promise<DataRecord> {
    options.signal.throwIfAborted();
    const envelope = normalizeAgentDataBindingDraftInput(input as unknown as DataRecord), target = envelope.target;
    const snapshot = session.getSnapshot(), canvas = snapshot.document.editCanvasConfig;
    if (canvas.projectId !== target.projectId || canvas.pageUid !== target.pageUid) throw new Error('当前项目页面已变化，请返回原页面或重新生成草稿');
    if (snapshot.agentExecuting || snapshot.committing || snapshot.saveState === 'saving') throw new Error('页面正在保存或执行任务，请稍后应用');
    const release = session.lockForAgent();
    try {
        const component = findComponentById(snapshot.document, target.componentId);
        if (!component) throw new Error('目标组件已不存在');
        if (String(component.key || component.chartConfig?.key) !== target.componentType) throw new Error('目标组件类型已改变，请重新生成草稿');
        const binding = componentBinding(component);
        if (await hashDataBindingConfig(binding) !== target.baseBindingHash) throw new Error('组件数据绑定已被修改，请重新生成草稿');
        options.signal.throwIfAborted();
        const template = await loadBindingTemplate(component);
        options.signal.throwIfAborted();
        const current = findComponentById(session.getSnapshot().document, component.id);
        if (!current || !sameTemplateInput(current, component)) throw new Error('组件数据或绑定配置已变化，请重新生成草稿');
        const targets = new Set(collectTemplateBindingTargets(template).map(item => item.target));
        const invalid = envelope.draft.bindings.find(item => !targets.has(item.target));
        if (invalid) throw new Error('草稿包含当前模板没有的槽位：' + invalid.target);
        const revision = session.getSnapshot().draftRevision;
        options.onCommit();
        try {
            const receipt = await session.commit({ label: '应用 Agent 数据绑定', origin: 'agent', turnId: options.runId }, revision, document => {
                const current = findComponentById(document, target.componentId)!;
                const request = record(current.request), config = record(request.dataTransformConfig);
                current.request = { ...request, dataTransformConfig: { ...config, templateBinding: {
                    ...binding, enabled: true, sourcePath: envelope.draft.sourcePath,
                    template: structuredClone(template), bindings: structuredClone(envelope.draft.bindings)
                } } };
            });
            return { committed: true, draftRevision: receipt.draftRevision, componentId: component.id };
        } catch (error) {
            const status = error && typeof error === 'object' && 'status' in error ? Number(error.status) : 0;
            const knownRejection = error instanceof RevisionConflictError || status >= 400 && status < 500 && status !== 408;
            throw new BindingCommitError(knownRejection ? error instanceof Error ? error.message : String(error) : '绑定保存回执尚未确认，请刷新页面核对结果；不会自动重复应用。', !knownRejection);
        }
    } finally { release(); }
}

export async function previewBindingDraft(session: ScreenSession, input: AgentDataBindingDraftEnvelope, source: (component: ScreenComponent) => { data: unknown; response: unknown; available: boolean }) {
    const target = input.target, snapshot = session.getSnapshot(), canvas = snapshot.document.editCanvasConfig;
    if (canvas.projectId !== target.projectId || canvas.pageUid !== target.pageUid) throw new Error('请返回草稿目标页面预览');
    const component = findComponentById(snapshot.document, target.componentId);
    if (!component) throw new Error('目标组件已不存在');
    const binding = componentBinding(component);
    if (await hashDataBindingConfig(binding) !== target.baseBindingHash) throw new Error('组件绑定已改变，请重新生成草稿');
    const template = await loadBindingTemplate(component);
    const current = findComponentById(session.getSnapshot().document, component.id);
    if (!current || !sameTemplateInput(current, component)) throw new Error('组件数据或绑定配置已变化，请重新生成草稿');
    const value = source(component);
    if (!value.available) throw new Error('当前来源尚未返回数据，请检查数据请求');
    const config = record(record(component.request).dataTransformConfig);
    return applyComponentDataTransform(structuredClone(value.data), structuredClone(value.response), { ...component, request: { ...record(component.request),
        dataTransformConfig: { ...config, templateBinding: { ...binding, enabled: true, template, sourcePath: input.draft.sourcePath, bindings: input.draft.bindings } } } });
}
