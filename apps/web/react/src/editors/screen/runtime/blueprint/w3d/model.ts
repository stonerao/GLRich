import { findComponentById, record, type ScreenDocument } from '@w3d/screen-core';
import { createW3DFieldOptions, type BlueprintNodeData, type W3DTargetFilterConfig } from '@w3d/screen-core/blueprint';
import { getW3DEventContractDefinitions } from '@w3d/contracts';

const fields = createW3DFieldOptions(getW3DEventContractDefinitions);
export const targetTriggers = ['w3dClick', 'w3dDblClick', 'w3dHover', 'w3dHoverOut', 'w3dSelect', 'w3dSelectionChange'];

export function filterSourceScope(filter?: W3DTargetFilterConfig) {
    return {
        componentIds: filter?.enabled && filter.mode === 'component' ? filter.componentIds : [],
        componentTypes: filter?.enabled && filter.mode === 'componentType' ? filter.componentTypes : []
    };
}

export function sceneComponentOptions(document: ScreenDocument, componentId: string) {
    const component = findComponentById(document, componentId);
    const project = record(component?.option.projectData || record(component?.chartConfig?.option).projectData);
    return (Array.isArray(project.components) ? project.components : [])
        .map(record)
        .map((item) => {
            const config = record(item.config),
                id = String(item.id || item.componentId || item.name || '').trim();
            const name = String(item.name || config.name || id),
                type = String(item.type || config.type || '').trim();
            return { value: id, label: (name || id) + (type ? ' (' + type + ')' : ''), type };
        })
        .filter((item) => item.value);
}

export function eventFieldOptions(
    document: ScreenDocument,
    componentId: string,
    data: BlueprintNodeData,
    sourceId = ''
) {
    const scope = sourceId ? { componentIds: [sourceId], componentTypes: [] } : filterSourceScope(data.w3dTargetFilter);
    return fields.getW3DEventTreeOptions(findComponentById(document, componentId), data.trigger || '', {
        ...scope,
        eventSample: data.w3dEventSample,
        customFieldMappings: []
    });
}
