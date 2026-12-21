import type { Scene } from '@w3d/engine';
import type { W3DActionResult } from '@w3d/agent';
import { evaluateComponentAddition } from '@w3d/contracts';
import { componentMetadataTypes, createComponentMetadata } from '@w3d/components/catalog';
import type { RuntimeActionOptions } from './runtime-actions.js';

export function getRuntimeAdditionState(scene: Scene, options: RuntimeActionOptions, type: string) {
    const implementation = scene.componentManager.registry.get(type);
    const state = {
        exposedInLibrary: false, enabled: false, hidden: false, disabled: true, unique: false,
        ...options.getAdditionState?.(type),
        registered: Boolean(implementation)
    };
    const hasExistingInstance = Boolean(implementation) && [
        ...scene.componentManager.getAll(), ...scene.componentManager.pendingComponents.values()
    ].some((component) => component.constructor === implementation);
    return { ...state, ...evaluateComponentAddition(state, hasExistingInstance) };
}

export function queryRuntimeCapabilities(scene: Scene, options: RuntimeActionOptions, params: Record<string, unknown>): W3DActionResult {
    const metadataFor = options.getMetadata ?? createComponentMetadata;
    const { type, query = '', category, limit = 20 } = params;
    if (type !== undefined) {
        if (typeof type !== 'string' || !type) return { success: false, message: '组件 type 必须为非空字符串' };
        const metadata = metadataFor(type);
        if (!metadata) return { success: false, message: `组件 ${type} 没有能力描述` };
        return { success: true, data: { ...metadata, type, ...getRuntimeAdditionState(scene, options, type) } };
    }
    if (typeof query !== 'string' || (category !== undefined && typeof category !== 'string')
        || typeof limit !== 'number' || !Number.isInteger(limit) || limit < 0) {
        return { success: false, message: 'query/category 必须为字符串，limit 必须为非负整数' };
    }
    const normalized = query.trim().toLowerCase();
    const words = normalized.split(/\s+/).filter(Boolean);
    const types = new Set([...componentMetadataTypes, ...scene.componentManager.registry.keys()]);
    const matches = [...types].flatMap((componentType) => {
        const metadata = metadataFor(componentType);
        if (!metadata || (category !== undefined && metadata.category !== category)) return [];
        const methods = (metadata.methods ?? []).map((method) => method.name);
        const { displayName, description } = metadata;
        const text = [componentType, displayName, description, ...methods].join(' ').toLowerCase();
        if (!words.every((word) => text.includes(word))) return [];
        return [{ type: componentType, displayName, description, category: metadata.category, methods }];
    });
    matches.sort((a, b) => Number(b.type.toLowerCase() === normalized) - Number(a.type.toLowerCase() === normalized)
        || (a.type < b.type ? -1 : a.type > b.type ? 1 : 0));
    return {
        success: true,
        data: { total: matches.length, items: matches.slice(0, limit).map((item) => ({
            ...item, ...getRuntimeAdditionState(scene, options, item.type)
        })) }
    };
}
