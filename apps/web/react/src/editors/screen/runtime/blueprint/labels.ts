import type { BlueprintFlow } from '@w3d/screen-core/blueprint';

export function blueprintFlowLabels(flows: BlueprintFlow[]) {
    const counts = new Map<string, number>(), positions = new Map<string, number>();
    for (const flow of flows) counts.set(flow.trigger, (counts.get(flow.trigger) || 0) + 1);
    return new Map(flows.map((flow) => {
        const position = (positions.get(flow.trigger) || 0) + 1;
        positions.set(flow.trigger, position);
        const base = flow.triggerLabel || flow.trigger;
        return [flow.eventNodeId, { base, label: base + (counts.get(flow.trigger)! > 1 ? '（' + position + '）' : '') }];
    }));
}
