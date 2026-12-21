import type { ComponentEventBlueprint } from './types.js';

export function blueprintBranchNodeIds(graph: ComponentEventBlueprint, seeds: string[], dataDependencies = false) {
    const found = new Set<string>(), pending = [...seeds];
    const flowEntries = new Set(graph.flows.map(flow => flow.eventNodeId));
    while (pending.length) {
        const id = pending.pop()!;
        if (found.has(id)) continue;
        found.add(id);
        for (const edge of graph.edges) {
            if ((edge.kind !== 'data' || dataDependencies) && edge.source === id && edge.target !== graph.rootNodeId &&
                !flowEntries.has(edge.target)) pending.push(edge.target);
            if (dataDependencies && edge.kind === 'data' && edge.target === id) pending.push(edge.source);
        }
    }
    return found;
}

export function removeBlueprintElements(graph: ComponentEventBlueprint, nodes: string[], edges: string[] = []) {
    const deleted = new Set(nodes.filter(id => id !== graph.rootNodeId));
    graph.nodes = graph.nodes.filter(node => !deleted.has(node.id));
    graph.edges = graph.edges.filter(edge => !deleted.has(edge.source) && !deleted.has(edge.target) && !edges.includes(edge.id));
    graph.flows = graph.flows.filter(flow => !deleted.has(flow.eventNodeId));
}

export function removeBlueprintBranch(graph: ComponentEventBlueprint, flowId: string) {
    const flow = graph.flows.find(item => item.id === flowId);
    if (!flow) throw Error('事件入口已不存在，请重新打开');
    const branch = blueprintBranchNodeIds(graph, [flow.eventNodeId]);
    // 其它入口和独立节点仍在使用的动作、条件与数据依赖需保留。
    const retained = blueprintBranchNodeIds(graph, graph.nodes.filter(node => !branch.has(node.id)).map(node => node.id), true);
    removeBlueprintElements(graph, [...branch].filter(id => id === flow.eventNodeId || !retained.has(id)));
}
