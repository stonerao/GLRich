import { record } from './tree.js';
import type { DataRecord, ScreenComponent } from './types.js';

const templatePanelHosts = new Map<string, string>();
const templateScreens = new Set(templatePanelHosts.values());
const componentType = (component: ScreenComponent) => component.key || component.chartConfig?.key || '';

export function templateScreenType(component: ScreenComponent) {
    const type = componentType(component);
    return templateScreens.has(type) ? type : undefined;
}

export function templatePanelOwner(component: ScreenComponent) {
    const screenType = templatePanelHosts.get(componentType(component)), screenId = component.option.screenId;
    return screenType && typeof screenId === 'string' && screenId ? { screenId, screenType } : undefined;
}

function remapField(value: DataRecord, field: string, ids: ReadonlyMap<string, string>) {
    const current = value[field];
    if (typeof current === 'string' && ids.has(current)) value[field] = ids.get(current);
}

function remapComponentSource(binding: DataRecord, ids: ReadonlyMap<string, string>) {
    if (binding.type !== 'component') return;
    const field = binding.sourceValue == null ? 'value' : 'sourceValue', value = binding[field];
    if (typeof value !== 'string') return;
    // 与变量解析器保持一致：优先用冒号区分组件和属性，其次用点号。
    const colon = value.indexOf(':'), dot = value.indexOf('.'), boundary = colon >= 0 ? colon : dot;
    const id = boundary < 0 ? value : value.slice(0, boundary), next = ids.get(id);
    if (next) binding[field] = next + (boundary < 0 ? '' : value.slice(boundary));
}

export function remapClonedReferences(component: ScreenComponent, ids: ReadonlyMap<string, string>) {
    for (const field of ['sceneRef', 'filterQuerySourceId', 'nativeSceneTarget']) remapField(component.option, field, ids);
    if (templatePanelOwner(component)) remapField(component.option, 'screenId', ids);
    for (const binding of Array.isArray(component.option.dataBindings) ? component.option.dataBindings : []) remapField(record(binding), 'targetComponentId', ids);
    for (const binding of Array.isArray(component.option.workspaceBindings) ? component.option.workspaceBindings : []) {
        const item = record(binding);
        for (const field of ['componentId', 'overlayId', 'containerId']) remapField(item, field, ids);
    }
    remapRequestComponentReferences(record(component.request), ids);
    for (const bindings of [component.variableBindings, record(component.option.biQuery).parameterBindings]) {
        for (const binding of Object.values(record(bindings))) remapComponentSource(record(binding), ids);
    }
}

export function remapRequestComponentReferences(request: DataRecord, ids: ReadonlyMap<string, string>) {
    const access = record(request.dataAccessConfig);
    for (const parameter of Array.isArray(access.inputParams) ? access.inputParams : []) {
        const item = record(parameter);
        if (item.valueSource === 'component') {
            remapField(item, 'sourceComponentId', ids);
            remapField(item, 'sourceKey', ids);
        }
    }
    const model = record(request.dataModelConfig), bindings = record(model.parameterBindings);
    for (const dependency of Array.isArray(bindings.sharedDependencies) ? bindings.sharedDependencies : []) remapField(record(dependency), 'componentId', ids);
}
