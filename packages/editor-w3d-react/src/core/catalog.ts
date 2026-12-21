import { createComponentMetadata, type ComponentMetadata } from '@w3d/components/catalog';
import { evaluateComponentAddition } from '@w3d/contracts';
import policy from './library-policy.json' with { type: 'json' };
import categories from './library-categories.json' with { type: 'json' };
import { componentLoaders } from '../runtime/loaders.js';
import type { W3DComponent } from './types.js';

export interface ComponentCapability {
    type: string;
    displayName: string; description: string; category: string;
    metadata: ComponentMetadata | null;
    registered: boolean; exposedInLibrary: boolean; enabled: boolean; hidden: boolean; disabled: boolean; unique: boolean;
    canAdd: boolean;
    reason: ReturnType<typeof evaluateComponentAddition>['reason'];
}
export function getComponentCapability(type: string, components: W3DComponent[] = []): ComponentCapability {
    const definition = policy.components.find(item => item.type === type);
    const state = {
        registered: Object.hasOwn(componentLoaders, type),
        exposedInLibrary: Boolean(definition) && definition?.exposedInLibrary !== false,
        enabled: definition?.enabled === true,
        hidden: definition?.hidden === true,
        disabled: Boolean(definition) && (definition?.disabled === true || definition?.enabled !== true),
        unique: policy.unique.includes(type)
    };
    return { type, displayName: definition?.displayName || type, description: definition?.description || '', category: definition?.category || '', metadata: createComponentMetadata(type), ...state,
        ...evaluateComponentAddition(state, components.some(item => item.type === type)) };
}
export const libraryCategories = categories;
export function listLibraryComponents(components: W3DComponent[] = []): ComponentCapability[] {
    return policy.components.map(item => getComponentCapability(item.type, components));
}
export function createDocumentComponent(type: string, components: W3DComponent[]): W3DComponent {
    const capability = getComponentCapability(type, components);
    if (!capability.canAdd || !capability.metadata) throw new Error('当前组件不可添加：' + (capability.reason || type));
    const prefix = capability.metadata.displayName;
    let index = 1;
    while (components.some(item => item.name === prefix + index)) index++;
    return { id: crypto.randomUUID(), type, name: prefix + index,
        config: structuredClone(capability.metadata.defaultConfig), visible: true, previewVisible: true,
        locked: false, events: [], variableBindings: {}, dataBinding: null, createdAt: Date.now() };
}
