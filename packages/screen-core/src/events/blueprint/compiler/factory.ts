import { BaseEvent } from '../enums.js';
import { ACTION_OPTIONS, getDefaultActionConfig } from '../constants/index.js';
import {
    BLUEPRINT_VERSION,
    createBlueprintId,
    type BlueprintEdge,
    type BlueprintFlow,
    type BlueprintNode,
    type ComponentEventBlueprint,
    type TriggerOption
} from '../types.js';

function getComponentTitle(component: any) {
    return (
        component?.chartConfig?.title || component?.title || component?.chartConfig?.chartKey || component?.id || '组件'
    );
}

export function createRootNode(component: any): BlueprintNode {
    return {
        id: 'root',
        type: 'componentRoot',
        position: { x: 60, y: 110 },
        data: {
            label: getComponentTitle(component),
            description: component?.id || ''
        }
    };
}

export function createDefaultBlueprint(component: any): ComponentEventBlueprint {
    const root = createRootNode(component);
    return {
        version: BLUEPRINT_VERSION,
        componentId: component?.id || '',
        componentKey: component?.chartConfig?.chartKey || '',
        componentTitle: getComponentTitle(component),
        rootNodeId: root.id,
        flows: [],
        nodes: [root],
        edges: [],
        updatedAt: Date.now()
    };
}

export function createEventNode(
    trigger: TriggerOption,
    index = 0
): { node: BlueprintNode; flow: BlueprintFlow; edge: BlueprintEdge } {
    const eventNodeId = createBlueprintId('event');
    const flowId = createBlueprintId('flow');
    const node: BlueprintNode = {
        id: eventNodeId,
        type: 'eventTrigger',
        position: { x: 300, y: 90 + index * 230 },
        data: {
            label: trigger.label,
            trigger: trigger.value,
            triggerLabel: trigger.label,
            triggerSource: trigger.source || 'global'
        }
    };
    const flow: BlueprintFlow = {
        id: flowId,
        eventNodeId,
        trigger: trigger.value,
        triggerLabel: trigger.label,
        triggerSource: trigger.source || 'global',
        enabled: true
    };
    const edge: BlueprintEdge = {
        id: createBlueprintId('edge'),
        source: 'root',
        target: eventNodeId,
        sourceHandle: 'out',
        targetHandle: 'in',
        kind: 'control',
        type: 'smoothstep'
    };
    return { node, flow, edge };
}

export function createConditionNode(position = { x: 580, y: 90 }): BlueprintNode {
    return {
        id: createBlueprintId('condition'),
        type: 'condition',
        position,
        data: {
            label: '判断条件',
            conditionType: 'simple',
            customCondition: 'mouseEvent?.value',
            simpleConditions: [
                {
                    leftType: 'event',
                    leftValue: 'value',
                    operator: '>',
                    rightType: 'static',
                    rightValue: '0'
                }
            ]
        }
    };
}

export function createSequenceNode(position = { x: 580, y: 90 }): BlueprintNode {
    return {
        id: createBlueprintId('sequence'),
        type: 'sequence',
        position,
        data: {
            label: '顺序执行',
            sequenceCount: 2
        }
    };
}

export function createSwitchNode(position = { x: 580, y: 90 }): BlueprintNode {
    return {
        id: createBlueprintId('switch'),
        type: 'switch',
        position,
        data: {
            label: '多路分流',
            switchExpression: 'mouseEvent?.value',
            switchCases: [
                { id: createBlueprintId('case'), label: '分支 1', value: '1' },
                { id: createBlueprintId('case'), label: '分支 2', value: '2' }
            ]
        }
    };
}

export function createRerouteNode(position = { x: 580, y: 90 }): BlueprintNode {
    return {
        id: createBlueprintId('reroute'),
        type: 'reroute',
        position,
        data: {
            label: '转接点'
        }
    };
}

export function createActionNode(
    actionId = ACTION_OPTIONS[0]?.id || 'show',
    position = { x: 860, y: 90 }
): BlueprintNode {
    const action = ACTION_OPTIONS.find((item) => item.id === actionId) || ACTION_OPTIONS[0];
    return {
        id: createBlueprintId('action'),
        type: 'action',
        position,
        data: {
            label: action?.name || '执行动作',
            action: action || null,
            actionConfig: action ? getDefaultActionConfig(action) : {},
            targetComponents: action?.requiresComponents ? [] : []
        }
    };
}

export function createMountedTriggerOption(): TriggerOption {
    return { label: '组件初始化', value: BaseEvent.ON_MOUNTED, source: 'global' };
}
