import { normalizeRuntimeStyle, resolveBimElementByMesh } from '@w3d/model';
import { asRecord, bimBindingForTarget, storedBimBinding, type BimBinding, type BimElement, type BimTarget, type Config, type W3DSession } from '../../../core/index.js';
import type { W3DRuntime } from '../../../runtime/scene.js';

export interface BimEditContext { target: BimTarget; binding: unknown; manifest: unknown; effective: Config }
export function bimValueLabel(value: unknown): string { if (value === undefined) return '暂无'; if (value === null) return 'null'; if (typeof value !== 'object') return String(value); try { return JSON.stringify(value); } catch { return String(value); } }
export function readBimEditContext(session: W3DSession, runtime: W3DRuntime | null, target: BimTarget): BimEditContext {
    const project = session.getSnapshot().document, manifest = asRecord(asRecord(project.ui).largeSceneGovernance).manifest, effective = asRecord(asRecord((runtime?.getManifestSource().project() || project).ui).largeSceneGovernance).manifest;
    return { target, manifest, effective: asRecord(effective), binding: bimBindingForTarget(project, target, effective) };
}
export function commitBimEdit(session: W3DSession, context: BimEditContext, binding: Config) {
    return session.execute({ type: 'update_bim_binding', target: context.target, binding, ...(context.target.source === 'component' ? { expectedBinding: context.binding } : { expectedManifest: context.manifest, sourceManifest: context.effective }) });
}
export function changeBimElement(binding: BimBinding, id: string, update: (element: BimElement) => BimElement): BimBinding {
    if (!binding.elements.some(element => element.elementId === id)) throw new Error('当前 BIM 构件已移除');
    return { ...binding, elements: binding.elements.map(element => element.elementId === id ? update(element) : element) };
}
export function bimMeshOptions(binding: BimBinding, names: string[], keyword: string) {
    const query = keyword.trim().toLowerCase();
    return names.map(name => ({ value: name, mapped: Boolean(resolveBimElementByMesh(binding, name)) })).filter(item => !query || item.value.toLowerCase().includes(query)).sort((a, b) => Number(b.mapped) - Number(a.mapped) || a.value.localeCompare(b.value, 'zh-CN'));
}
export function appendBimDrafts(value: unknown, names: string[]) {
    const binding = storedBimBinding(value), existingIds = new Set(binding.elements.map(element => element.elementId)), existingMeshes = new Set(binding.elements.flatMap(element => element.meshNames)), added: Config[] = [];
    for (const name of [...new Set(names.map(name => name.trim()).filter(Boolean))]) {
        if (existingMeshes.has(name)) continue;
        const base = name.replace(/[^a-zA-Z0-9_\-]+/g, '_').replace(/^_+|_+$/g, '') || 'mesh';
        let id = 'draft_' + base, suffix = 1; while (existingIds.has(id)) id = 'draft_' + base + '_' + ++suffix;
        existingIds.add(id); existingMeshes.add(name);
        added.push({ elementId: id, name, category: '临时映射', meshNames: [name], nodePath: name, properties: { draft: true, sourceMeshName: name, createdAt: Date.now() }, binding: { variableName: '', propertyKey: '', alarmRuleIds: [] }, runtimeStyle: {} });
    }
    return { binding: storedBimBinding({ ...binding, elements: [...binding.elements, ...added] }), added: added.length };
}
export interface BimRuntimePreset extends Config { key: string; label: string; style: Config }
export function readBimPresets(value: unknown): BimRuntimePreset[] {
    return (Array.isArray(value) ? value : []).map((value, index) => { const raw = asRecord(value); return { ...raw, key: String(raw.key || 'legacy-' + index), label: String(raw.label || raw.name || '').trim() || `自定义预设 ${index + 1}`, style: { ...asRecord(raw.style), ...normalizeRuntimeStyle(asRecord(raw.style || raw.runtimeStyleDefaults)) } }; });
}
export function importBimPresets(existing: BimRuntimePreset[], payload: unknown) {
    const raw = Array.isArray(payload) ? payload : Array.isArray(asRecord(payload).presets) ? asRecord(payload).presets as unknown[] : [payload];
    const incoming = raw.filter(Boolean).map((value, index) => { const preset = readBimPresets([value])[0], source = asRecord(value); return { ...preset, key: crypto.randomUUID(), label: String(source.label || source.name || '').trim() || `自定义预设 ${index + 1}` }; }), next = [...existing];
    for (const preset of incoming) { const index = next.findIndex(item => item.label === preset.label); if (index < 0) next.push(preset); else next[index] = { ...next[index], ...preset, key: next[index].key }; }
    return { presets: next, imported: incoming.length, selected: next.find(item => item.label === incoming.at(-1)?.label)?.key };
}
