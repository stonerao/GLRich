import { ACTION_OPTIONS, getDefaultActionConfig } from '../constants/index.js';
import { EventLife } from '../enums.js';
import { BLUEPRINT_CONFIG_PREFIX, deepClone, type ComponentEventBlueprint, type TriggerOption } from '../types.js';
import { createActionNode, createConditionNode, createDefaultBlueprint, createEventNode } from './factory.js';

function getTriggerLabel(trigger: string, triggerOptions: TriggerOption[]) {
    return triggerOptions.find((item) => item.value === trigger)?.label || trigger;
}

function normalizeActionConfig(config: any) {
    const actionId = config?.action?.id;
    const action = ACTION_OPTIONS.find((item) => item.id === actionId) || config?.action || null;
    return {
        ...config,
        action,
        actionConfig: config?.actionConfig || (action ? getDefaultActionConfig(action) : {}),
        targetComponents: config?.targetComponents || []
    };
}

function parseBlueprintFromBaseEvent(baseEvent: Record<string, any> | undefined): ComponentEventBlueprint | null {
    if (!baseEvent) return null;
    for (const code of Object.values(baseEvent)) {
        if (!code || typeof code !== 'string') continue;
        const configLine = code.split('\n').find((line) => line.startsWith(BLUEPRINT_CONFIG_PREFIX));
        if (!configLine) continue;
        try {
            const raw = configLine.slice(BLUEPRINT_CONFIG_PREFIX.length).trim();
            return JSON.parse(raw);
        } catch {
            // ignore
        }
    }
    return null;
}

function parseLegacyVisualConfigs(trigger: string, code: string) {
    const configs: any[] = [];
    const configLines = code.split('\n').filter((line) => line.includes('// CONFIG:'));
    configLines.forEach((line) => {
        const configMatch = line.match(/\/\/ CONFIG: (.+)/);
        if (!configMatch) return;
        try {
            const config = JSON.parse(configMatch[1]);
            configs.push({
                ...normalizeActionConfig(config),
                trigger: config.trigger || trigger
            });
        } catch {
            // ignore
        }
    });
    return configs;
}

function wrapLegacyCodeAsCustomAction(trigger: string, code: string) {
    const action = ACTION_OPTIONS.find((item) => item.id === 'customCode') || null;
    const advanced = (Object.values(EventLife) as string[]).includes(trigger);
    const body = code
        .split('\n')
        .map((line) => `      ${line}`)
        .join('\n');
    const execute = advanced
        ? `async function(e, components, node_modules) {\n    "use strict";\n    const { echarts } = node_modules\n${body}\n  }).call(componentsMap[sourceComponentId], mouseEvent, componentsMap || {}, node_modules)`
        : `async function(mouseEvent, components, chartEditStore, sourceComponentId) {\n    return (async () => {\n${body}\n    })()\n  }).call(componentsMap[sourceComponentId], mouseEvent, componentsMap || {}, chartEditStore, sourceComponentId)`;
    return normalizeActionConfig({
        id: `legacy-${trigger}`,
        trigger,
        conditionType: 'none',
        simpleConditions: [],
        action,
        actionConfig: {
            code: `async ({ mouseEvent, chartEditStore, componentsMap, sourceComponentId, node_modules }) => {\n  return (${execute}\n}`,
            async: true
        },
        targetComponents: []
    });
}

function appendLegacyCodeToBlueprint(
    blueprint: ComponentEventBlueprint,
    trigger: string,
    code: any,
    triggerOptions: TriggerOption[]
) {
    if (!code || typeof code !== 'string') return false;
    if (code.includes(BLUEPRINT_CONFIG_PREFIX)) return false;

    const legacyConfigs = code.includes('// CONFIG:')
        ? parseLegacyVisualConfigs(trigger, code)
        : [wrapLegacyCodeAsCustomAction(trigger, code)];

    if (legacyConfigs.length === 0) return false;

    const triggerOption = {
        label: getTriggerLabel(trigger, triggerOptions),
        value: trigger,
        source: triggerOptions.find((item) => item.value === trigger)?.source || 'legacy'
    } as TriggerOption;

    legacyConfigs.forEach((config) => {
        const { node: eventNode, flow, edge } = createEventNode(triggerOption, blueprint.flows.length);
        blueprint.nodes.push(eventNode);
        blueprint.flows.push(flow);
        blueprint.edges.push({ ...edge, source: blueprint.rootNodeId });
        const baseX = eventNode.position.x + 280;
        const baseY = eventNode.position.y;
        const normalizedConfig = normalizeActionConfig(config);
        const hasCondition = normalizedConfig.conditionType && normalizedConfig.conditionType !== 'none';

        let previousNodeId = eventNode.id;
        if (hasCondition) {
            const conditionNode = createConditionNode({ x: baseX, y: baseY });
            conditionNode.data.conditionType = normalizedConfig.conditionType;
            conditionNode.data.customCondition = normalizedConfig.customCondition || '';
            conditionNode.data.simpleConditions = normalizedConfig.simpleConditions || [];
            blueprint.nodes.push(conditionNode);
            blueprint.edges.push({
                id: `edge_${eventNode.id}_${conditionNode.id}`,
                source: previousNodeId,
                target: conditionNode.id,
                sourceHandle: 'out',
                targetHandle: 'in',
                kind: 'control',
                type: 'smoothstep'
            });
            previousNodeId = conditionNode.id;
        }

        const actionNode = createActionNode(normalizedConfig.action?.id, {
            x: hasCondition ? baseX + 280 : baseX,
            y: baseY
        });
        actionNode.data.action = normalizedConfig.action;
        actionNode.data.label = normalizedConfig.action?.name || '执行动作';
        actionNode.data.actionConfig = normalizedConfig.actionConfig || {};
        actionNode.data.targetComponents = normalizedConfig.targetComponents || [];
        blueprint.nodes.push(actionNode);
        blueprint.edges.push({
            id: `edge_${previousNodeId}_${actionNode.id}`,
            source: previousNodeId,
            target: actionNode.id,
            sourceHandle: hasCondition ? 'true' : 'out',
            targetHandle: 'in',
            kind: 'control',
            type: 'smoothstep'
        });
    });

    return true;
}

function mergeLegacyEventsIntoBlueprint(
    blueprint: ComponentEventBlueprint,
    component: any,
    triggerOptions: TriggerOption[]
) {
    const entries = [
        ...Object.entries(component?.events?.baseEvent || {}),
        ...Object.entries(component?.events?.advancedEvents || {}).filter(([trigger]) =>
            (Object.values(EventLife) as string[]).includes(trigger)
        )
    ];
    entries.forEach(([trigger, code]) => {
        if (blueprint.flows.some((flow) => flow.trigger === trigger)) return;
        appendLegacyCodeToBlueprint(blueprint, trigger, code, triggerOptions);
    });
    return blueprint;
}

export function normalizeBlueprintForComponent(
    source: ComponentEventBlueprint,
    component: any
): ComponentEventBlueprint {
    const blueprint = deepClone(source);
    blueprint.version = 1;
    blueprint.componentId = component?.id || blueprint.componentId || '';
    blueprint.componentKey = component?.chartConfig?.chartKey || blueprint.componentKey || '';
    blueprint.componentTitle =
        component?.chartConfig?.title || blueprint.componentTitle || blueprint.componentKey || '组件';
    blueprint.rootNodeId = blueprint.rootNodeId || 'root';
    blueprint.nodes = Array.isArray(blueprint.nodes) ? blueprint.nodes : [];
    blueprint.edges = Array.isArray(blueprint.edges) ? blueprint.edges : [];
    blueprint.flows = Array.isArray(blueprint.flows) ? blueprint.flows : [];

    const root = blueprint.nodes.find((node) => node.id === blueprint.rootNodeId);
    if (root) {
        root.type = 'componentRoot';
        root.data = {
            ...root.data,
            label: blueprint.componentTitle,
            description: blueprint.componentId
        };
    } else {
        const defaultBlueprint = createDefaultBlueprint(component);
        blueprint.rootNodeId = defaultBlueprint.rootNodeId;
        blueprint.nodes.unshift(defaultBlueprint.nodes[0]);
    }
    return blueprint;
}

export function readComponentBlueprint(component: any): ComponentEventBlueprint | null {
    return component?.events?.blueprint ||
        parseBlueprintFromBaseEvent(component?.events?.baseEvent) ||
        parseBlueprintFromBaseEvent(component?.events?.advancedEvents) || null;
}

export function migrateLegacyEventsToBlueprint(
    component: any,
    triggerOptions: TriggerOption[]
): ComponentEventBlueprint {
    const stored = readComponentBlueprint(component);
    if (stored) {
        return mergeLegacyEventsIntoBlueprint(
            normalizeBlueprintForComponent(stored, component),
            component,
            triggerOptions
        );
    }

    const blueprint = createDefaultBlueprint(component);
    const baseEvent = component?.events?.baseEvent || {};

    Object.entries(baseEvent).forEach(([trigger, code]) => {
        appendLegacyCodeToBlueprint(blueprint, trigger, code, triggerOptions);
    });

    return mergeLegacyEventsIntoBlueprint(blueprint, component, triggerOptions);
}

function reachableNodes(blueprint: ComponentEventBlueprint, roots: string[]) {
    const found = new Set<string>(),
        pending = [...roots];
    while (pending.length) {
        const id = pending.pop()!;
        if (found.has(id)) continue;
        found.add(id);
        blueprint.edges.filter((edge) => edge.source === id).forEach((edge) => pending.push(edge.target));
    }
    return found;
}

export function synchronizeRawEvents(
    component: any,
    group: 'baseEvent' | 'advancedEvents',
    draft: Record<string, any>
): Record<string, any> {
    const previous = component.events || {};
    const changed = Object.keys(draft).filter(
        (trigger) => typeof draft[trigger] === 'string' && draft[trigger] !== previous[group]?.[trigger]
    );
    const values = { ...draft };
    changed.forEach((trigger) => {
        values[trigger] = values[trigger]
            .split('\n')
            .filter((line: string) => !line.startsWith(BLUEPRINT_CONFIG_PREFIX))
            .join('\n');
    });
    const events = { ...previous, [group]: values };
    const stored = readComponentBlueprint(component);
    if (!stored || !changed.length) return events;

    const blueprint = normalizeBlueprintForComponent(stored, component);
    for (const trigger of changed) {
        if (group === 'advancedEvents' && !(Object.values(EventLife) as string[]).includes(trigger)) continue;
        const flows = blueprint.flows.filter((flow) => flow.trigger === trigger);
        const roots = new Set(flows.map((flow) => flow.eventNodeId));
        const touched = reachableNodes(blueprint, [...roots]);
        const firstFlow = flows[0],
            firstNode = blueprint.nodes.find((node) => node.id === firstFlow?.eventNodeId);
        const rootEdge = blueprint.edges.find((edge) => edge.source === blueprint.rootNodeId && roots.has(edge.target));
        blueprint.flows = blueprint.flows.filter((flow) => flow.trigger !== trigger);
        blueprint.edges = blueprint.edges.filter((edge) => !roots.has(edge.source) && !roots.has(edge.target));
        blueprint.nodes = blueprint.nodes.filter((node) => !roots.has(node.id));

        const code = values[trigger];
        if (code.trim()) {
            const created = createEventNode(
                {
                    value: trigger,
                    label: firstFlow?.triggerLabel || trigger,
                    source: firstFlow?.triggerSource || 'legacy'
                },
                blueprint.flows.length
            );
            const event = firstNode || created.node;
            const flow = firstFlow || created.flow;
            const action = createActionNode('customCode', { x: event.position.x + 320, y: event.position.y });
            action.data.actionConfig = wrapLegacyCodeAsCustomAction(trigger, code).actionConfig;
            blueprint.nodes.push(event, action);
            blueprint.flows.push({ ...flow, enabled: true });
            blueprint.edges.push({ ...(rootEdge || created.edge), source: blueprint.rootNodeId, target: event.id });
            blueprint.edges.push({
                id: `edge_${event.id}_${action.id}`,
                source: event.id,
                target: action.id,
                sourceHandle: 'out',
                targetHandle: 'in',
                kind: 'control',
                type: 'smoothstep'
            });
        }
        const retained = reachableNodes(
            blueprint,
            blueprint.flows.map((flow) => flow.eventNodeId)
        );
        const removed = new Set([...touched].filter((id) => !retained.has(id)));
        blueprint.nodes = blueprint.nodes.filter((node) => !removed.has(node.id));
        blueprint.edges = blueprint.edges.filter((edge) => !removed.has(edge.source) && !removed.has(edge.target));
    }
    blueprint.updatedAt = Date.now();
    return { ...events, blueprint };
}
