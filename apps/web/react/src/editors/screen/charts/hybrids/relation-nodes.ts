import { record, type DataRecord } from '@w3d/screen-core';

export type RelationNodes = 'nodes' | 'label';
interface Binding { originalIndex: number; graphIndex: number; id: string }
interface GraphIndex { nodes: Binding[]; byId: Map<string, Binding>; byOriginal: Map<number, Binding> }
const removed = Symbol('removed relation node');

function nodeId(node: unknown, index: number) {
    const value = record(node);
    return String(value.id ?? value.name ?? index);
}

function graphIndex(nodes: unknown[], originalIndex: (index: number) => number): GraphIndex {
    const active: Binding[] = [], byId = new Map<string, Binding>(), byOriginal = new Map<number, Binding>();
    nodes.forEach((node, index) => {
        const id = nodeId(node, index);
        if (byId.has(id)) return;
        const binding = { id, originalIndex: originalIndex(index), graphIndex: active.length };
        active.push(binding); byId.set(id, binding); byOriginal.set(binding.originalIndex, binding);
    });
    return { nodes: active, byId, byOriginal };
}

function rewriteLinks(dataset: DataRecord, before: GraphIndex, after: GraphIndex, removedIndex?: number): DataRecord {
    for (const node of before.nodes) if (node.originalIndex !== removedIndex && !after.byOriginal.has(node.originalIndex)) throw Error('节点标识冲突，操作会使其他节点不可见，请先调整重复标识。');
    if (!Array.isArray(dataset.links)) return dataset;
    const endpoint = (value: unknown) => {
        const prior = typeof value === 'number' ? before.nodes[value] : before.byId.get(String(value));
        if (!prior) return value;
        if (prior.originalIndex === removedIndex) return removed;
        const target = after.byOriginal.get(prior.originalIndex)!;
        return typeof value === 'number' ? target.graphIndex : target.id === prior.id ? value : target.id;
    };
    const links = dataset.links.flatMap(value => {
        const link = record(value), hasSource = Object.hasOwn(link, 'source'), hasTarget = Object.hasOwn(link, 'target');
        const source = hasSource ? endpoint(link.source) : link.source, target = hasTarget ? endpoint(link.target) : link.target;
        if (source === removed || target === removed) return [];
        if (Object.is(source, link.source) && Object.is(target, link.target)) return [value];
        return [{ ...link, ...(hasSource ? { source } : {}), ...(hasTarget ? { target } : {}) }];
    });
    return { ...dataset, links };
}

export function removeRelationNode(dataset: DataRecord, section: RelationNodes, index: number): DataRecord {
    const nodes = dataset[section] as unknown[], next = nodes.filter((_, position) => position !== index);
    return rewriteLinks({ ...dataset, [section]: next }, graphIndex(nodes, index => index), graphIndex(next, position => position < index ? position : position + 1), index);
}

export function updateRelationNode(dataset: DataRecord, section: RelationNodes, index: number, field: string, value: unknown): DataRecord {
    const nodes = dataset[section] as unknown[], next = [...nodes], oldId = nodeId(nodes[index], index);
    next[index] = { ...record(nodes[index]), [field]: value };
    const id = nodeId(next[index], index);
    if (id !== oldId && next.some((node, position) => position !== index && nodeId(node, position) === id)) throw Error('节点标识重复，请使用唯一标识。');
    return rewriteLinks({ ...dataset, [section]: next }, graphIndex(nodes, index => index), graphIndex(next, index => index));
}
