import { blueprintBranchNodeIds, type ComponentEventBlueprint } from '@w3d/screen-core/blueprint';
import { blueprintFlowLabels } from './labels';

export { removeBlueprintBranch } from '@w3d/screen-core/blueprint';

export function blueprintBranches(graph: ComponentEventBlueprint) {
    const labels = blueprintFlowLabels(graph.flows);
    return graph.flows.map((flow) => {
        const label = labels.get(flow.eventNodeId)!.label;
        const ids = blueprintBranchNodeIds(graph, [flow.eventNodeId]);
        const nodes = graph.nodes.filter((node) => ids.has(node.id));
        const actions = nodes.filter((node) => node.type === 'action');
        return {
            ...flow,
            label,
            actionCount: actions.length,
            actionNames: [...new Set(actions.map((node) => node.data.action?.name || node.data.label))],
            conditionCount: nodes.filter((node) => node.type === 'condition').length,
            targetCount: new Set(actions.flatMap((node) => node.data.targetComponents || [])).size
        };
    });
}

