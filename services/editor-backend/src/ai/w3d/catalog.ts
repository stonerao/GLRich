import { BadRequestException, NotFoundException } from '@nestjs/common';
import { evaluateComponentAddition, filterAgentComponentCapability } from '@w3d/contracts';
import generated from '../generated/w3d-catalog.json';

type ComponentDescription = {
    type: string;
    displayName: string;
    description: string;
    category: string;
    methods?: Array<{ name: string }>;
    [key: string]: unknown;
};
const catalog = generated as {
    schemaVersion: number;
    sdkVersion: string;
    catalogVersion: string;
    components: ComponentDescription[];
    editorLibrary: (Parameters<typeof evaluateComponentAddition>[0] & { type: string })[];
};

export function w3dComponentDefaults(type: string): unknown {
    return catalog.components.find((component) => component.type === type)?.defaultConfig;
}

export function w3dComponentCopyPolicy(type: string) {
    const state = catalog.editorLibrary.find(item => item.type === type);
    return state ? evaluateComponentAddition(state, true) : { canAdd: false, reason: 'unregistered' };
}

export function hasW3DCatalogMethod(type: unknown, methodName: unknown) {
    return catalog.components.find((component) => component.type === type)?.methods
        ?.some((method) => method.name === methodName) === true;
}

/** 静态 SDK 说明不包含当前编辑器权限；执行仍须查询实际宿主。 */
export function queryW3DCatalog({ type, q = '', category, limit = '10', agent = false }: {
    type?: string; q?: string; category?: string; limit?: string; agent?: boolean;
}) {
    if (typeof q !== 'string' || typeof limit !== 'string'
        || (type !== undefined && typeof type !== 'string')
        || (category !== undefined && typeof category !== 'string')) {
        throw new BadRequestException('目录查询参数必须为字符串');
    }
    const envelope = {
        schemaVersion: catalog.schemaVersion,
        sdkVersion: catalog.sdkVersion,
        catalogVersion: catalog.catalogVersion,
        runtimePolicyRequired: true
    };
    const components = agent ? filterAgentComponentCapability(catalog.components) : catalog.components;
    if (type) {
        const component = components.find((item) => item.type === type);
        if (!component) throw new NotFoundException(`SDK 组件不存在: ${type}`);
        return { ...envelope, component };
    }
    const count = Number(limit);
    if (!Number.isInteger(count) || count < 0 || count > 50) throw new BadRequestException('limit 必须为 0—50 的整数');
    const normalized = q.trim().toLowerCase();
    const words = normalized.split(/\s+/).filter(Boolean);
    const matches = components.filter((item) => {
        if (category && item.category !== category) return false;
        const text = [item.type, item.displayName, item.description, ...(item.methods ?? []).map((method) => method.name)].join(' ').toLowerCase();
        return words.every((word) => text.includes(word));
    });
    matches.sort((a, b) => Number(b.type.toLowerCase() === normalized) - Number(a.type.toLowerCase() === normalized)
        || (a.type < b.type ? -1 : a.type > b.type ? 1 : 0));
    return {
        ...envelope,
        total: matches.length,
        items: matches.slice(0, count).map(({ type: componentType, displayName, description, category: componentCategory, methods }) => ({
            type: componentType, displayName, description, category: componentCategory,
            methods: (methods ?? []).map((method) => method.name)
        }))
    };
}
