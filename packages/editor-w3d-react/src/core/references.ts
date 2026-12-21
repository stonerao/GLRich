import { asRecord, fieldPatch, mergeConfig, readPath } from './document.js';
import { w3dComponentIdFields as componentReferenceFields, w3dComponentNameFields as nameReferenceFields, w3dComponentConfigReferences } from '@w3d/contracts';
import type { W3DComponent } from './types.js';

export { componentReferenceFields };
function candidates(components: W3DComponent[], reference: unknown, type: string): W3DComponent[] {
    const value = String(reference ?? '').trim(); if (!value) return [];
    const exact = components.filter(item => item.type === type && item.id === value); if (exact.length) return exact;
    return components.filter(item => item.type === type && [item.config.id, item.name, item.config.name].some(alias => String(alias ?? '').trim() === value));
}
export function bindingComponent(components: W3DComponent[], reference: unknown, type: string): W3DComponent | null {
    const matches = candidates(components, reference, type); return matches.length === 1 ? matches[0] : null;
}
export function referencedModelIds(components: W3DComponent[]): Set<string> {
    const ids = new Set<string>();
    const add = (value: unknown) => { const component = bindingComponent(components, value, 'ModelLoader'); if (component) ids.add(component.id); };
    for (const component of components) {
        for (const { reference, type } of w3dComponentConfigReferences(component.type, component.config)) {
            if (type === 'ModelLoader') add(reference);
        }
    }
    return ids;
}
/** 仅在运行时投影引用；水面 SDK 使用名称，其余已声明字段使用 ID，不改作者配置。 */
export function projectComponentReferences(component: W3DComponent, components: W3DComponent[]): W3DComponent {
    let config = component.config;
    const fields = { ...componentReferenceFields[component.type], ...nameReferenceFields[component.type] };
    for (const [path, type] of Object.entries(fields)) {
        const reference = readPath(config, path), matches = candidates(components, reference, type);
        if (matches.length > 1) throw new Error('组件引用不唯一，请重新选择：' + String(reference));
        const value = nameReferenceFields[component.type]?.[path] ? matches[0]?.name : matches[0]?.id;
        if (matches.length === 1 && reference !== value) config = mergeConfig(config, fieldPatch(path, value));
    }
    if (component.type === 'ExplodedView') {
        const floorMap = asRecord(config.floorMap);
        for (const [key, value] of Object.entries(floorMap)) {
            const floor = asRecord(value);
            if (!Object.hasOwn(floor, 'loaderId')) continue;
            const matches = candidates(components, floor.loaderId, 'ModelLoader');
            if (matches.length > 1) throw new Error('组件引用不唯一，请重新选择：' + String(floor.loaderId));
            if (matches.length === 1 && floor.loaderId !== matches[0].id) config = { ...config, floorMap: { ...asRecord(config.floorMap), [key]: { ...floor, loaderId: matches[0].id } } };
        }
    }
    return config === component.config ? component : { ...component, config };
}
