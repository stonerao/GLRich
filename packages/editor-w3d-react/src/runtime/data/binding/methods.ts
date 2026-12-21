import { createComponentMetadata } from '@w3d/components/catalog';
import { getEditorComponentMethods } from '@w3d/components/getEditorComponentMethods';
import { asRecord, type Config, type W3DComponent } from '../../../core/index.js';

export function sourceMethodBindings(source: Config): Config[] { return (Array.isArray(source.methodBindings) ? source.methodBindings : source.methodBinding ? [source.methodBinding] : []).map(asRecord); }
export function activeMethodBindings(source: Config) { return sourceMethodBindings(source).filter(binding => binding.enabled && String(binding.methodName || '').trim()); }
export function componentBindingMethods(component: W3DComponent, instance?: object) { return getEditorComponentMethods(instance?.constructor, createComponentMetadata(component.type) || {}).filter(method => !['requestdata', 'executedatabinding'].includes(method.name.toLowerCase())); }
export interface ComponentDataMethodHost {
    methods(component: W3DComponent): ReturnType<typeof componentBindingMethods>;
    invoke(componentId: string, bindings: Config[], value: unknown, current: () => boolean): Promise<void>;
}
export async function invokeBindingMethods(instance: object, bindings: Config[], value: unknown, current: () => boolean) {
    const errors: string[] = [];
    for (const binding of bindings) {
        if (!current()) throw new DOMException('组件实例或数据来源已变化', 'AbortError');
        const name = String(binding.methodName).trim(), method = (instance as Record<string, unknown>)[name];
        if (typeof method !== 'function') { errors.push('组件方法不可用：' + name); continue; }
        try { await method.call(instance, structuredClone(value)); }
        catch (reason) { errors.push('组件方法 ' + name + ' 执行失败：' + (reason instanceof Error ? reason.message : String(reason))); }
    }
    if (!current()) throw new DOMException('组件实例或数据来源已变化', 'AbortError');
    if (errors.length) throw new Error(errors.join('；'));
}
