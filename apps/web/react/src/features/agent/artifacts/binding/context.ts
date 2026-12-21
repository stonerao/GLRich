import { findComponentById, record, type ScreenSession } from '@w3d/screen-core';
import { collectSourceFieldOptions, collectTemplateBindingTargets } from '@w3d/screen-core/data';
import { bindingSourceRoot } from '../../../../editors/screen/data/template/source';
import { componentBinding } from './apply';
import { loadBindingTemplate, sameTemplateInput } from '../../../../editors/screen/data/template/defaults';
import { hashDataBindingConfig, type AgentDataBindingPlanningContext } from '@w3d/agent-react/artifacts/binding/schema';

export async function prepareBindingContext(session: ScreenSession, componentId: string, source: { data: unknown; response: unknown; available: boolean }): Promise<AgentDataBindingPlanningContext> {
    if (!source.available) throw new Error('当前来源尚未返回可匹配的数据，请检查数据请求');
    const snapshot = session.getSnapshot(), component = findComponentById(snapshot.document, componentId);
    if (!component) throw new Error('目标组件已不存在');
    if (Number(record(component.request).requestDataType || 0) === 0) throw new Error('请先选择请求数据来源，再生成字段绑定草稿');
    const binding = componentBinding(component), canvas = snapshot.document.editCanvasConfig;
    const sourceFields = collectSourceFieldOptions(bindingSourceRoot(component, source, record(record(component.request).dataTransformConfig))).slice(0, 100).map(item => ({ path: item.path, label: item.path }));
    const templateTargets = collectTemplateBindingTargets(await loadBindingTemplate(component)).slice(0, 100).map(item => ({ target: item.target, label: item.label }));
    if (!sourceFields.length) throw new Error('当前接口没有可匹配字段');
    if (!templateTargets.length) throw new Error('当前组件没有可绑定的数据槽位');
    const baseBindingHash = await hashDataBindingConfig(binding), current = findComponentById(session.getSnapshot().document, componentId);
    if (!current || !sameTemplateInput(current, component) || JSON.stringify(componentBinding(current)) !== JSON.stringify(binding)) throw new Error('组件数据或绑定配置已变化，请重新生成上下文');
    const sourceSet = new Set(sourceFields.map(item => item.path)), targets = new Set(templateTargets.map(item => item.target));
    return { projectId: String(canvas.projectId), pageUid: String(canvas.pageUid), componentId, componentName: String(component.chartConfig?.title || component.key), componentType: String(component.key || component.chartConfig?.key),
        baseRevision: snapshot.draftRevision, baseBindingHash, sourcePath: binding.sourcePath || '', sourceFields, templateTargets,
        currentBindings: (binding.bindings || []).filter(item => targets.has(item.target) && (!item.source || sourceSet.has(item.source))).slice(0, 100),
        userPrompt: String(record(binding).aiPrompt || '根据接口字段和组件槽位生成模板绑定关系，只绑定能够明确对应的字段。'), createdAt: Date.now() };
}
