import { collectTemplateBindingTargets, type DataTransformTemplateBindingItem } from '@w3d/screen-core/data';

export function templateBindingRows(template: unknown, bindings: DataTransformTemplateBindingItem[]) {
    const existing = new Map(bindings.map(item => [item.target, item]));
    return collectTemplateBindingTargets(template).slice(0, 100).map(item => existing.get(item.target) || { target: item.target, label: item.label, source: '', prefix: '', suffix: '', fallback: '' });
}
