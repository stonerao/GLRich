import { mergeBimBindings, normalizeBimBinding, resolveBimElement, validateBimBinding } from '@w3d/model';
import { asRecord, mergeConfig } from './document.js';
import type { Config, W3DProject } from './types.js';

export interface BimElement extends Config { elementId: string; guid: string; name: string; category: string; family: string; level: string; system: string; meshNames: string[]; nodePath: string; properties: Config; relations: Config; binding: { variableName: string; propertyKey: string; alarmRuleIds: string[] }; runtimeStyle: Config }
export interface BimBinding extends Config { sourceName: string; sourceType: string; importedAt: number | null; runtimeStyleDefaults: Config; elements: BimElement[] }
export interface BimIdentity { meshName: string; nodePath: string; rawName?: string }
export type BimMergeMode = 'replace' | 'merge-element-id' | 'merge-locator';
export type BimTarget = { source: 'component'; id: string } | { source: 'manifest'; chunkKey: string; resourceId: string };
interface BimWrite { target: BimTarget; binding: Config; expectedBinding?: unknown; expectedManifest?: unknown; sourceManifest?: Config }
export interface BimImportCommand extends BimWrite { type: 'import_bim_binding'; mode: BimMergeMode }
export interface BimUpdateCommand extends BimWrite { type: 'update_bim_binding' }
export interface BimPresetsCommand { type: 'update_bim_presets'; presets: Config[]; expectedPresets?: unknown }
export interface BimMergeResult { binding: BimBinding; summary: { mode: string; beforeCount: number; afterCount: number; addedCount: number; updatedCount: number; keptCount: number; removedCount: number }; details: Array<{ action: string; elementId: string; name: string; targetElementId: string; changedFields: string[] }> }
export const readBimBinding = (value: unknown): BimBinding => normalizeBimBinding(asRecord(value));
export const resolveBimIdentity = (binding: BimBinding, identity: BimIdentity): BimElement | null => resolveBimElement(binding, identity);
export function previewBimMerge(base: unknown, value: unknown, mode: BimMergeMode): BimMergeResult {
    const result: BimMergeResult = mergeBimBindings(asRecord(base), asRecord(value), mode);
    if (mode !== 'replace') return result;
    return { ...result, summary: { ...result.summary, addedCount: result.details.filter(row => row.action === 'added').length, updatedCount: result.details.filter(row => row.action === 'updated').length, keptCount: result.details.filter(row => row.action === 'unchanged').length, removedCount: result.details.filter(row => row.action === 'removed').length } };
}

const without = (value: Config, keys: string[]) => Object.fromEntries(Object.entries(value).filter(([key]) => !keys.includes(key)));
const identityKey = (value: string) => value.trim().toLowerCase();
export function storedBimBinding(value: unknown): BimBinding {
    const raw = asRecord(value), normalized = readBimBinding(value), elements = Array.isArray(raw.elements) ? raw.elements : [];
    return { ...without(raw, ['fileName', 'name']), ...normalized, runtimeStyleDefaults: { ...asRecord(raw.runtimeStyleDefaults), ...normalized.runtimeStyleDefaults }, elements: normalized.elements.map((element, index) => {
        const source = asRecord(elements[index]);
        return { ...without(source, ['id', 'label', 'type', 'floor', 'discipline', 'meshes', 'path']), ...element, binding: { ...asRecord(source.binding), ...element.binding }, runtimeStyle: { ...asRecord(source.runtimeStyle), ...element.runtimeStyle } };
    }) };
}
export function prepareBimImport(base: unknown, value: unknown, mode: BimMergeMode) {
    if (!['replace', 'merge-element-id', 'merge-locator'].includes(mode)) throw new Error('不支持的 BIM 导入策略');
    const incoming = storedBimBinding(value), existing = storedBimBinding(base), report = validateBimBinding(incoming);
    if (report.hasErrors) throw new Error('BIM 构件 ID 重复：' + report.duplicateElementIds.join('、'));
    const result = previewBimMerge(existing, incoming, mode), extensions = new Map(existing.elements.map(element => [identityKey(element.elementId), element]));
    // 按原合并明细追踪改名和连续定位合并，保留没有被编辑的扩展字段。
    result.details.slice(0, incoming.elements.length).forEach((detail, index) => {
        const element = incoming.elements[index], prior = detail.targetElementId ? extensions.get(identityKey(detail.targetElementId)) : undefined;
        extensions.set(identityKey(element.elementId), mergeConfig(prior || {}, element) as BimElement);
    });
    const source = mergeConfig(existing, incoming);
    const binding = storedBimBinding({ ...source, ...result.binding, runtimeStyleDefaults: { ...asRecord(source.runtimeStyleDefaults), ...result.binding.runtimeStyleDefaults }, elements: result.binding.elements.map(element => {
        const extension = extensions.get(identityKey(element.elementId));
        return { ...extension, ...element, binding: { ...asRecord(extension?.binding), ...element.binding }, runtimeStyle: { ...asRecord(extension?.runtimeStyle), ...element.runtimeStyle } };
    }) });
    return { ...result, binding };
}
const targetText = (value: unknown, fallback: string) => String(value ?? '').trim() || fallback;
function manifestTarget(value: unknown, target: Extract<BimTarget, { source: 'manifest' }>) {
    const manifest = asRecord(value), chunks = Array.isArray(manifest.chunks) ? manifest.chunks : [];
    const chunkIndex = chunks.findIndex((value, index) => { const chunk = asRecord(value); return targetText(chunk.key || chunk.chunkKey, `chunk-${index + 1}`) === target.chunkKey; });
    const chunk = asRecord(chunks[chunkIndex]), resources = Array.isArray(chunk.resources) ? chunk.resources : [], resourceIndex = resources.findIndex((value, index) => targetText(asRecord(value).id, `${target.chunkKey}-resource-${index + 1}`) === target.resourceId);
    if (chunkIndex < 0 || resourceIndex < 0) throw new Error('目标清单分片已移除');
    return { manifest, chunks, chunk, chunkIndex, resources, resource: asRecord(resources[resourceIndex]), resourceIndex };
}
export function bimBindingForTarget(project: W3DProject, target: BimTarget, manifest?: unknown): unknown {
    if (target.source === 'manifest') return manifestTarget(manifest ?? asRecord(asRecord(project.ui).largeSceneGovernance).manifest, target).resource.bimBinding;
    const component = project.components.find(item => item.id === target.id);
    if (!component || component.type !== 'ModelLoader') throw new Error('请选择模型加载器');
    return component.config.bimBinding;
}
function writeBimBinding(project: W3DProject, command: BimWrite, nextBinding: (base: unknown) => BimBinding): W3DProject {
    const state = asRecord(asRecord(project.ui).largeSceneGovernance);
    if (command.target.source === 'component') {
        const id = command.target.id, component = project.components.find(item => item.id === id);
        if (!component || component.type !== 'ModelLoader') throw new Error('请选择模型加载器');
        if (component.locked) throw new Error('请先解锁组件');
        if ('expectedBinding' in command && command.expectedBinding !== component.config.bimBinding) throw new Error('BIM 映射已被其他操作修改，请重新载入当前映射');
        const binding = nextBinding(component.config.bimBinding);
        return { ...project, components: project.components.map(item => item.id === id ? { ...item, config: { ...item.config, bimBinding: binding } } : item) };
    }
    if ('expectedManifest' in command && command.expectedManifest !== state.manifest) throw new Error('资源清单已被其他操作修改，请重新载入当前映射');
    const target = manifestTarget(command.sourceManifest || state.manifest, command.target), binding = nextBinding(target.resource.bimBinding);
    const resources = target.resources.map((resource, index) => index === target.resourceIndex ? { ...asRecord(resource), bimBinding: binding } : resource), chunks = target.chunks.map((chunk, index) => index === target.chunkIndex ? { ...asRecord(chunk), resources } : chunk);
    const manifest = { ...asRecord(state.manifest), ...target.manifest, chunks };
    return { ...project, ui: { ...asRecord(project.ui), largeSceneGovernance: { ...state, manifest } } };
}
export function importBimBinding(project: W3DProject, command: BimImportCommand): W3DProject {
    return writeBimBinding(project, command, base => prepareBimImport(base, { ...command.binding, importedAt: Date.now() }, command.mode).binding);
}
export function updateBimBinding(project: W3DProject, command: BimUpdateCommand): W3DProject {
    return writeBimBinding(project, command, () => {
        const binding = storedBimBinding(command.binding), report = validateBimBinding(binding);
        if (report.hasErrors) throw new Error('BIM 构件 ID 重复：' + report.duplicateElementIds.join('、'));
        return binding;
    });
}
export function updateBimPresets(project: W3DProject, command: BimPresetsCommand): W3DProject {
    const ui = asRecord(project.ui);
    if ('expectedPresets' in command && command.expectedPresets !== ui.bimRuntimePresets) throw new Error('项目 BIM 预设已被其他操作修改，请重新导入');
    return { ...project, ui: { ...ui, bimRuntimePresets: structuredClone(command.presets) } };
}
