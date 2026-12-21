import { findComponentById, record, walkComponents, type ScreenDocument } from '@w3d/screen-core';
import {
    createParameterOptionBuilder,
    createW3DFieldOptions,
    extractTriggersFromComponent,
    type ComponentEventBlueprint,
    type TreeOption
} from '@w3d/screen-core/blueprint';
import { getW3DEventContractDefinitions } from '@w3d/contracts';
import { filterSourceScope } from '../w3d/model';
import { baseEventDefinitions } from '../../scripts/base';

const fields = createW3DFieldOptions(getW3DEventContractDefinitions);

export function mergeOptions(target: TreeOption[], incoming: TreeOption[]) {
    for (const option of incoming) {
        const existing = target.find((item) => item.value === option.value);
        if (!existing) target.push(structuredClone(option));
        else if (option.children) mergeOptions((existing.children ||= []), option.children);
    }
    return target;
}

export function upstreamEventNodes(graph: ComponentEventBlueprint, nodeId?: string) {
    const upstream = new Set<string>(),
        pending = nodeId ? [nodeId] : graph.flows.map((flow) => flow.eventNodeId);
    while (pending.length) {
        const id = pending.pop()!;
        if (upstream.has(id)) continue;
        upstream.add(id);
        graph.edges.filter((edge) => edge.target === id).forEach((edge) => pending.push(edge.source));
    }
    return graph.nodes.filter((node) => node.type === 'eventTrigger' && upstream.has(node.id));
}

export function blueprintParameterOptions(document: ScreenDocument, graph: ComponentEventBlueprint, nodeId?: string) {
    const component = findComponentById(document, graph.componentId);
    const definitions = component ? baseEventDefinitions(component) : [];
    const builder = createParameterOptionBuilder({
        ...fields,
        extractTriggersFromComponent,
        getTrigger: (trigger) => definitions.find((item) => item.key === trigger)
    });
    const entries = upstreamEventNodes(graph, nodeId);
    const contexts = entries.length ? entries.map((node) => node.data) : [undefined];
    const options: TreeOption[] = [];
    for (const context of contexts) {
        const canvas = document.editCanvasConfig;
        const variables = (Array.isArray(canvas.variables) ? canvas.variables : []).map(record).map((variable) => ({
            ...variable,
            ref: { ...record(variable.ref), name: String(record(variable.ref).name || variable.name || '') },
            type: String(variable.type || 'any')
        }));
        mergeOptions(
            options,
            builder.generateComponentPropertyOptions({
                currentComponent: component,
                currentComponentId: graph.componentId,
                currentChartKey: String(component?.chartConfig?.chartKey || component?.key || ''),
                currentTrigger: context?.trigger,
                componentList: [...walkComponents(document.componentList)],
                pageParams: (Array.isArray(canvas.pageParams) ? canvas.pageParams : [])
                    .map(record)
                    .map((item) => ({ key: String(item.key || ''), label: String(item.label || '') })),
                variables,
                eventParamMode: context?.trigger?.startsWith('w3d') ? 'w3d' : 'default',
                w3dComponentIds: filterSourceScope(context?.w3dTargetFilter).componentIds,
                w3dComponentTypes: filterSourceScope(context?.w3dTargetFilter).componentTypes,
                w3dEventSample: context?.w3dEventSample,
                w3dEventOutputMappings: context?.w3dEventOutputMappings
            })
        );
    }
    return options;
}

export function filterOptions(options: TreeOption[], query: string): TreeOption[] {
    const keyword = query.trim().toLocaleLowerCase();
    if (!keyword) return options;
    return options.flatMap((option) => {
        const children = option.children ? filterOptions(option.children, keyword) : undefined;
        const match = [option.label, option.value, option.description || '', ...(option.keywords || [])]
            .join(' ')
            .toLocaleLowerCase()
            .includes(keyword);
        return match || children?.length ? [{ ...option, children: match ? option.children : children }] : [];
    });
}

export function optionLeaves(options: TreeOption[]): TreeOption[] {
    return options.flatMap((option) => [...(!option.disabled ? [option] : []), ...optionLeaves(option.children || [])]);
}

export function selectedOptionPaths(
    options: TreeOption[],
    selected: string[],
    parents: string[] = []
): Map<string, string> {
    const found = new Map<string, string>();
    for (const option of options) {
        const path = [...parents, option.label];
        if (selected.includes(option.value)) found.set(option.value, path.join(' / '));
        for (const [value, label] of selectedOptionPaths(option.children || [], selected, path))
            if (!found.has(value)) found.set(value, label);
    }
    return found;
}
