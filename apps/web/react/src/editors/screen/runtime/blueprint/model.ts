import {
    createActionNode,
    createBlueprintId,
    createConditionNode,
    createEventNode,
    createRerouteNode,
    createSequenceNode,
    createSwitchNode,
    PAGE_LEVEL_TARGET,
    type BlueprintEdge,
    type BlueprintNode,
    type BlueprintNodeType,
    type ComponentEventBlueprint,
    type TriggerOption
} from '@w3d/screen-core/blueprint';
import type { CardNode, FlowMenuTarget } from '../../../../shared/flow/Surface';
import { blueprintFlowLabels } from './labels';

export const nodeLabels: Record<BlueprintNodeType, string> = {
    componentRoot: '组件',
    eventTrigger: '事件',
    condition: '判断条件',
    sequence: '顺序执行',
    switch: '多路分流',
    reroute: '转接点',
    action: '执行动作'
};
export const blueprintMime = 'application/glrich-blueprint-node';
export interface PaletteItem {
    type: Exclude<BlueprintNodeType, 'componentRoot'>;
    payload?: TriggerOption | { actionId: string };
}

export const flowNodeFactories = {
    condition: createConditionNode,
    sequence: createSequenceNode,
    switch: createSwitchNode,
    reroute: createRerouteNode
};

export { blueprintTriggers, removeBlueprintElements as removeElements } from '@w3d/screen-core/blueprint';

export function ports(node: BlueprintNode) {
    switch (node.type) {
        case 'condition':
            return [
                { id: 'true', label: 'true' },
                { id: 'false', label: 'false' }
            ];
        case 'sequence':
            return Array.from({ length: Math.max(1, Number(node.data.sequenceCount || 2)) }, (_, index) => ({
                id: 'then_' + index,
                label: 'Then ' + (index + 1)
            }));
        case 'switch':
            return [
                ...(node.data.switchCases || []).map((item) => ({
                    id: 'case_' + item.id,
                    label: item.label || String(item.value)
                })),
                { id: 'default', label: 'default' }
            ];
        default:
            return [{ id: 'out', label: '输出' }];
    }
}

export function flowNodes(graph: ComponentEventBlueprint): CardNode[] {
    const labels = blueprintFlowLabels(graph.flows);
    return graph.nodes.map((node) => ({
        id: node.id,
        type: 'mogl',
        position: node.position,
        deletable: node.type !== 'componentRoot',
        data: {
            label: node.type === 'eventTrigger' && node.data.label === labels.get(node.id)?.base ? labels.get(node.id)!.label : node.data.label,
            badge: nodeLabels[node.type],
            detail:
                node.type === 'action'
                    ? !node.data.action
                        ? '选择动作'
                        : node.data.action.requiresComponents
                          ? (node.data.targetComponents || []).filter((id) => id !== PAGE_LEVEL_TARGET).length + ' 个目标'
                          : '使用事件数据'
                    : node.data.trigger || node.data.description || '',
            inputs: node.type === 'componentRoot' ? [] : [{ id: 'in', label: '输入' }],
            outputs: ports(node)
        }
    }));
}

export function connectionProblem(
    graph: ComponentEventBlueprint,
    connection: Pick<BlueprintEdge, 'source' | 'target' | 'sourceHandle' | 'targetHandle'>,
    replacing?: string
) {
    const source = graph.nodes.find((node) => node.id === connection.source),
        target = graph.nodes.find((node) => node.id === connection.target);
    if (!source || !target) return '连线节点无效';
    if (target.type === 'componentRoot') return '不能连接回组件根节点';
    if (source.type === 'componentRoot' && target.type !== 'eventTrigger') return '组件根节点只能连接事件节点';
    if (source.type !== 'componentRoot' && target.type === 'eventTrigger') return '事件节点只能由组件根节点连接';
    const handle = connection.sourceHandle || 'out';
    if (!ports(source).some((port) => port.id === handle)) return '请选择有效的节点出口';
    const edges = graph.edges.filter((edge) => edge.id !== replacing);
    const pending = [target.id],
        visited = new Set<string>();
    while (pending.length) {
        const id = pending.pop()!;
        if (id === source.id) return '不能创建回连线';
        if (visited.has(id)) continue;
        visited.add(id);
        edges.filter((edge) => edge.source === id).forEach((edge) => pending.push(edge.target));
    }
    if (
        edges.some(
            (edge) => edge.source === source.id && edge.target === target.id && (edge.sourceHandle || 'out') === handle
        )
    )
        return '这条连线已经存在';
    return '';
}

export function connect(
    graph: ComponentEventBlueprint,
    connection: Pick<BlueprintEdge, 'source' | 'target' | 'sourceHandle' | 'targetHandle'>,
    replacing?: string
) {
    const problem = connectionProblem(graph, connection, replacing);
    if (problem) throw Error(problem);
    const previous = graph.edges.find((edge) => edge.id === replacing);
    const next: BlueprintEdge = {
        ...previous,
        ...connection,
        id: replacing || createBlueprintId('edge'),
        sourceHandle: connection.sourceHandle || 'out',
        targetHandle: connection.targetHandle || 'in',
        kind: previous?.kind || 'control',
        type: previous?.type || 'smoothstep'
    };
    graph.edges = [...graph.edges.filter((edge) => edge.id !== replacing), next];
}

export function addNode(
    graph: ComponentEventBlueprint,
    item: PaletteItem,
    position: { x: number; y: number },
    selected?: string,
    sourceHandle?: string | null,
    input?: FlowMenuTarget['input'],
    outputIndex = 0
) {
    let node: BlueprintNode;
    if (item.type === 'eventTrigger') {
        const created = createEventNode(item.payload as TriggerOption, graph.flows.length);
        node = created.node;
        graph.flows.push(created.flow);
        graph.edges.push({ ...created.edge, source: graph.rootNodeId });
    } else {
        node =
            item.type === 'action'
                ? createActionNode((item.payload as { actionId: string } | undefined)?.actionId)
                : flowNodeFactories[item.type](position);
    }
    node.position = position;
    graph.nodes.push(node);
    const source = graph.nodes.find((node) => node.id === selected);
    if (input) {
        connect(graph, { ...input, source: node.id, sourceHandle: ports(node)[outputIndex]?.id || 'out' });
    } else if (source && item.type !== 'eventTrigger' && source.type !== 'componentRoot') {
        const output = sourceHandle ? { id: sourceHandle } :
            ports(source).find(
                (port) => !graph.edges.some((edge) => edge.source === source.id && edge.sourceHandle === port.id)
            ) || ports(source)[0];
        connect(graph, { source: source.id, sourceHandle: output.id, target: node.id, targetHandle: 'in' });
    }
    return node.id;
}

export function duplicateNode(graph: ComponentEventBlueprint, id: string) {
    const source = graph.nodes.find((node) => node.id === id);
    if (!source || source.type === 'componentRoot') throw Error('请选择可复制的节点');
    const node = structuredClone(source);
    node.id = createBlueprintId(source.type);
    node.position = { x: source.position.x + 40, y: source.position.y + 40 };
    graph.nodes.push(node);
    if (source.type === 'eventTrigger') {
        const flow = graph.flows.find((flow) => flow.eventNodeId === source.id);
        if (flow) graph.flows.push({ ...structuredClone(flow), id: createBlueprintId('flow'), eventNodeId: node.id });
        graph.edges.push({
            id: createBlueprintId('edge'),
            source: graph.rootNodeId,
            target: node.id,
            sourceHandle: 'out',
            targetHandle: 'in',
            kind: 'control',
            type: 'smoothstep'
        });
    }
    return node.id;
}

export function arrange(graph: ComponentEventBlueprint) {
    const depths = new Map([[graph.rootNodeId, 0]]),
        pending = [graph.rootNodeId];
    while (pending.length) {
        const id = pending.shift()!;
        for (const edge of graph.edges.filter((edge) => edge.source === id))
            if (!depths.has(edge.target)) {
                depths.set(edge.target, depths.get(id)! + 1);
                pending.push(edge.target);
            }
    }
    const rows = new Map<number, number>();
    for (const node of graph.nodes) {
        const depth = depths.get(node.id) ?? 1,
            row = rows.get(depth) || 0;
        node.position = { x: 60 + depth * 320, y: 70 + row * 220 };
        rows.set(depth, row + 1);
    }
}
