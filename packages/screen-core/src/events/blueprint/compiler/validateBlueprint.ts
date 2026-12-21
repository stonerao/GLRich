import { ACTION_OPTIONS, PAGE_LEVEL_TARGET, isRouteParameterName } from '../constants/index.js';
import type { BlueprintEdge, BlueprintNode, BlueprintValidationResult, ComponentEventBlueprint } from '../types.js';

function getControlEdges(edges: BlueprintEdge[]) {
    return edges.filter((edge) => (edge.kind || 'control') === 'control');
}

function buildNodeMap(nodes: BlueprintNode[]) {
    return new Map(nodes.map((node) => [node.id, node]));
}

function collectReachable(startId: string, edges: BlueprintEdge[]) {
    const reachable = new Set<string>();
    const stack = [startId];
    while (stack.length) {
        const current = stack.pop()!;
        edges
            .filter((edge) => edge.source === current)
            .forEach((edge) => {
                if (!reachable.has(edge.target)) {
                    reachable.add(edge.target);
                    stack.push(edge.target);
                }
            });
    }
    return reachable;
}

function hasCycleFrom(
    nodeId: string,
    edges: BlueprintEdge[],
    visiting = new Set<string>(),
    visited = new Set<string>()
) {
    if (visiting.has(nodeId)) return true;
    if (visited.has(nodeId)) return false;
    visiting.add(nodeId);
    const hasCycle = edges
        .filter((edge) => edge.source === nodeId)
        .some((edge) => hasCycleFrom(edge.target, edges, visiting, visited));
    visiting.delete(nodeId);
    visited.add(nodeId);
    return hasCycle;
}

function validateActionNode(node: BlueprintNode, errors: string[]) {
    const action = node.data.action;
    if (!action) {
        errors.push(`动作节点「${node.data.label || node.id}」未选择执行动作`);
        return;
    }

    const actionDef = ACTION_OPTIONS.find((item) => item.id === action.id);
    const targets = node.data.targetComponents || [];
    const realTargets = targets.filter((id) => id !== PAGE_LEVEL_TARGET);

    if (actionDef?.requiresComponents && realTargets.length === 0) {
        errors.push(`动作「${actionDef.name}」必须选择目标组件`);
    }

    if (action.id === 'requestData' && realTargets.length !== 1) {
        errors.push('刷新数据动作必须选择一个目标组件');
    }
    if (action.id === 'setSubroute' && (typeof node.data.actionConfig?.pageUid !== 'string' || !node.data.actionConfig.pageUid.trim())) {
        errors.push('设置子路由动作必须选择目标子页面');
    }

    if (action.id === 'setSubroute' || action.id === 'jumpToInternalPage') {
        const params = node.data.actionConfig?.params;
        if (Array.isArray(params)) for (const param of params) {
            const name = typeof param?.key === 'string' ? param.key.trim() : '';
            if (name && !isRouteParameterName(name)) errors.push(`「${name}」是系统路由参数，请更换参数名`);
        }
    }

    if (action.id === 'triggerComponentEvent') {
        if (!node.data.actionConfig?.sceneComponentId || !node.data.actionConfig?.method) {
            errors.push('触发组件事件动作必须配置三维组件和方法');
        }
    }

    if (action.id === 'delay' && Number(node.data.actionConfig?.duration ?? 0) < 0) {
        errors.push('延迟执行动作的延迟时间不能小于 0');
    }

    if (
        (action.id === 'setValue' || action.id === 'setVariable') &&
        (node.data.actionConfig?.targetType === 'w3dVariable' ||
            node.data.actionConfig?.targetType === 'sharedVariable')
    ) {
        if (!node.data.actionConfig?.targetVariableName) {
            errors.push('设置变量值时必须配置变量名');
        }
    }
}

type ValidateBlueprintOptions = {
    availableComponentIds?: Set<string>;
};

function validateTargetComponents(node: BlueprintNode, errors: string[], options?: ValidateBlueprintOptions) {
    if (!options?.availableComponentIds) return;
    const action = node.data.action;
    if (!action) return;
    const actionDef = ACTION_OPTIONS.find((item) => item.id === action.id);
    if (!actionDef?.requiresComponents) return;
    const targets = (node.data.targetComponents || []).filter((id) => id !== PAGE_LEVEL_TARGET);
    const missing = targets.filter((id) => !options.availableComponentIds!.has(id));
    if (missing.length) {
        errors.push(`动作“${actionDef.name}”的目标组件不存在，请重新选择：${missing.join(', ')}`);
    }
}

function isSwitchCaseHandle(node: BlueprintNode, handle: string) {
    return (node.data.switchCases || []).some((item) => `case_${item.id}` === handle);
}

export function validateBlueprint(
    blueprint: ComponentEventBlueprint,
    options?: ValidateBlueprintOptions
): BlueprintValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];
    const nodeMap = buildNodeMap(blueprint.nodes);
    const controlEdges = getControlEdges(blueprint.edges);

    const root = nodeMap.get(blueprint.rootNodeId);
    if (!root) errors.push('蓝图缺少组件根节点');

    if (!blueprint.flows.length) {
        warnings.push('当前组件还没有配置事件分支');
    }

    blueprint.flows.forEach((flow) => {
        if (!flow.trigger) {
            errors.push(`事件分支「${flow.id}」缺少触发事件`);
        }

        const eventNode = nodeMap.get(flow.eventNodeId);
        if (!eventNode) {
            errors.push(`事件分支「${flow.triggerLabel || flow.trigger}」缺少事件节点`);
            return;
        }
        if (eventNode.type !== 'eventTrigger') {
            errors.push(`事件分支「${flow.triggerLabel || flow.trigger}」入口节点类型错误`);
        }

        const connectedFromRoot = controlEdges.some(
            (edge) => edge.source === blueprint.rootNodeId && edge.target === flow.eventNodeId
        );
        if (!connectedFromRoot) {
            warnings.push(`事件「${flow.triggerLabel || flow.trigger}」未连接组件根节点`);
        }

        const reachable = collectReachable(flow.eventNodeId, controlEdges);
        const reachableActions = Array.from(reachable)
            .map((id) => nodeMap.get(id))
            .filter((node) => node?.type === 'action');
        if (flow.enabled !== false && reachableActions.length === 0) {
            warnings.push(`事件「${flow.triggerLabel || flow.trigger}」没有可执行动作`);
        }
    });

    blueprint.edges.forEach((edge) => {
        const source = nodeMap.get(edge.source);
        const target = nodeMap.get(edge.target);
        if (!source || !target) {
            errors.push(`连线「${edge.id}」存在无效节点`);
            return;
        }
        if (source.type === 'componentRoot' && target.type !== 'eventTrigger') {
            errors.push('组件根节点只能连接事件节点');
        }
        if (target.type === 'eventTrigger' && source.type !== 'componentRoot') {
            errors.push('事件节点只能由组件根节点连接');
        }
        if (target.type === 'componentRoot') {
            errors.push('不允许连线指向组件根节点');
        }
        if (source.type === 'eventTrigger' && target.type === 'eventTrigger') {
            errors.push('事件节点不能连接事件节点');
        }
        if (source.type === 'condition' && !['true', 'false'].includes(String(edge.sourceHandle || ''))) {
            errors.push('条件节点的控制流必须从 true 或 false 出口连出');
        }
        if (source.type === 'sequence' && !String(edge.sourceHandle || '').startsWith('then_')) {
            errors.push('顺序节点的控制流必须从 Then 出口连出');
        }
        if (source.type === 'switch') {
            const handle = String(edge.sourceHandle || '');
            if (handle !== 'default' && !isSwitchCaseHandle(source, handle)) {
                errors.push('多路分流节点的控制流必须从分支或默认出口连出');
            }
        }
    });

    blueprint.nodes.forEach((node) => {
        if (node.type === 'condition') {
            const trueCount = controlEdges.filter(
                (edge) => edge.source === node.id && edge.sourceHandle === 'true'
            ).length;
            const falseCount = controlEdges.filter(
                (edge) => edge.source === node.id && edge.sourceHandle === 'false'
            ).length;
            if (trueCount === 0 && falseCount === 0) {
                warnings.push(`条件节点「${node.data.label || node.id}」没有连接任何分支`);
            }
        }
        if (node.type === 'sequence') {
            const count = Math.max(1, Number(node.data.sequenceCount || 2));
            const connectedCount = Array.from({ length: count }).filter((_, index) =>
                controlEdges.some((edge) => edge.source === node.id && edge.sourceHandle === `then_${index}`)
            ).length;
            if (connectedCount === 0) {
                warnings.push(`顺序节点「${node.data.label || node.id}」没有连接任何出口`);
            }
        }
        if (node.type === 'switch') {
            if (!(node.data.switchVariable ?? node.data.switchExpression ?? '').trim()) {
                errors.push(`多路分流节点「${node.data.label || node.id}」必须配置分流来源`);
            }
            if (!(node.data.switchCases || []).length) {
                warnings.push(`多路分流节点「${node.data.label || node.id}」没有配置分支`);
            }
        }
        if (node.type === 'action') {
            validateActionNode(node, errors);
            validateTargetComponents(node, errors, options);
        }
    });

    if (root && hasCycleFrom(root.id, controlEdges)) {
        errors.push('蓝图控制流存在环路，请删除回连线');
    }

    return {
        valid: errors.length === 0,
        errors,
        warnings
    };
}
