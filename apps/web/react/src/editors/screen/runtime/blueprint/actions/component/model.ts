import { record, type DataRecord, type ScreenComponent } from '@w3d/screen-core';
import { createComponentMetadata } from '@w3d/components/catalog';
import { getEditorComponentMethods } from '@w3d/components/getEditorComponentMethods';
import { embeddedProjectData } from '../../../../w3d/source-model';

export interface SceneMethod extends DataRecord {
    name: string;
    title?: string;
    description?: string;
    params?: DataRecord[];
}

export interface SceneActionComponent extends DataRecord {
    value: string;
    label: string;
    type: string;
    methodDefinitions: SceneMethod[];
}

export function componentActions(items: unknown[]): SceneActionComponent[] {
    return items
        .map(record)
        .map((item) => {
            const config = record(item.config),
                type = String(item.type || config.type || '');
            const metadata = record(createComponentMetadata(type));
            const definitions = getEditorComponentMethods(undefined, {
                ...metadata,
                methods: [
                    ...(Array.isArray(item.methodDefinitions) ? item.methodDefinitions : []),
                    ...(Array.isArray(metadata.methods) ? metadata.methods : []),
                    ...(Array.isArray(item.methods) ? item.methods : [])
                ]
            });
            const methods = definitions
                .map(record)
                .filter((item) => item.name)
                .map((item) => ({ ...item, name: String(item.name) }));
            const value = String(item.configId || config.id || item.id || item.name || ''),
                name = String(item.configName || config.name || item.name || value);
            return {
                ...item,
                value,
                label: name + (type ? ' (' + type + ')' : ''),
                type,
                methodDefinitions: methods,
                dataSources: item.dataSources || record(item.dataBinding).sources || [],
                modelLoaderId:
                    item.modelLoaderId || config.modelLoaderId || config.selectedLoaderId || config.targetLoaderId
            };
        })
        .filter((item) => item.value);
}

export function authoredComponents(target?: ScreenComponent) {
    const project = record(embeddedProjectData(target));
    return componentActions(Array.isArray(project.components) ? project.components : []);
}

export function methodArguments(method?: SceneMethod) {
    return (method?.params || []).map((param) => {
        if (param.defaultValue !== undefined) return structuredClone(param.defaultValue);
        if ((method?.name === 'requestData' && param.name === 'sourceId') || param.uiType === 'mesh-multi-select' || (param.name === 'meshNames' && param.type === 'array')) return [];
        return null;
    });
}

export function meshArgumentNames(value: unknown): string[] {
    if (Array.isArray(value)) return value.map(String);
    if (typeof value !== 'string' || !value.trim()) return [];
    try {
        const parsed: unknown = JSON.parse(value);
        if (Array.isArray(parsed)) return parsed.map(String);
    } catch {
        // 旧文本参数同时支持 JSON 数组和逗号、换行分隔。
    }
    return value.split(/[,，\n]/).map((name) => name.trim()).filter(Boolean);
}

export function componentMeshes(component: SceneActionComponent | undefined, components: SceneActionComponent[]) {
    const loader = components.find((item) => [item.value, item.id, item.name].includes(component?.modelLoaderId));
    const target = loader || component,
        config = record(target?.config),
        names = new Set<string>();
    for (const list of [target?.meshNames, config.meshNames])
        if (Array.isArray(list)) list.forEach((name) => names.add(String(name)));
    const visit = (nodes: unknown[]) =>
        nodes.map(record).forEach((node) => {
            if (node.isMesh === true && node.name) names.add(String(node.name));
            if (Array.isArray(node.meshNames)) node.meshNames.forEach((name) => names.add(String(name)));
            if (Array.isArray(node.children)) visit(node.children);
        });
    const tree =
        target?.modelStructureTree ||
        target?.structureTree ||
        target?.meshTree ||
        config.modelStructureTree ||
        config.structureTree ||
        config.meshTree;
    if (Array.isArray(tree)) visit(tree);
    return [...names].filter(Boolean).map((name) => ({ value: name, label: name }));
}
