import type { AccessDefinition } from '../../../../api/data-access';
import { createNode, removeNodes, switchAccessMode, updateNodes } from './document';
import type { PipelineDocument, PipelineNode } from './types';

export function quickOperation(document: PipelineDocument) {
    const sources = document.nodes.filter(node => node.type === 'source');
    const steps = document.nodes.filter(node => node.type !== 'source');
    if (!steps.length && sources.length <= 1) return undefined;
    if (steps.length !== 1 || (document.outputNode && document.outputNode !== steps[0].id)) return null;
    const node = steps[0];
    const ids = sources.map(source => source.id);
    if (node.type === 'union' && ids.length >= 2 && node.inputs?.length === ids.length &&
        new Set(node.inputs).size === ids.length && node.inputs.every(id => ids.includes(id))) return node;
    if (node.type === 'join' && ids.length === 2 && node.left !== node.right &&
        ids.includes(node.left || '') && ids.includes(node.right || '') &&
        (node.joinType || 'inner') === 'left' && (node.conditions?.length ?? 0) <= 1 &&
        (!node.conditions?.[0]?.operator || node.conditions[0].operator === '=')) return node;
    return null;
}

export function quickMerge(document: PipelineDocument, type: 'union' | 'join', model: AccessDefinition) {
    const previous = quickOperation(document);
    const sources = document.nodes.filter(node => node.type === 'source');
    if (previous === null || sources.length < 2 || type === 'join' && sources.length !== 2) return document;
    if (previous?.type === type) return document;
    const node = createNode(type, model);
    if (type === 'union') node.inputs = sources.map(source => source.id);
    else Object.assign(node, { left: sources[0].id, right: sources[1].id });
    const replaced = previous ? removeNodes(document, [previous.id]) : document;
    return { ...updateNodes(replaced, [...sources, node]), outputNode: node.id };
}

export function addWorkspaceSource(model: AccessDefinition, document: PipelineDocument | null) {
    const node = createNode('source', model);
    if (node.sourceType === 'http') node.httpConfig = { method: 'GET', url: '', bodyType: 'none' };
    else Object.assign(node, { tableName: '', physicalTableName: '' });
    if (!document) {
        const original = createNode('source', model);
        const addition = createNode('union', model);
        addition.inputs = [original.id, node.id];
        const mode = switchAccessMode(model, 'pipeline');
        return {
            selected: node.id,
            patch: {
                ...mode, blueprintData: { ...mode.blueprintData, pipeline: {
                    version: 1, rowLimit: 5000, nodes: [original, node, addition], outputNode: addition.id,
                } },
            },
        };
    }
    const operation = quickOperation(document);
    const changed = updateNodes(document, [...document.nodes.map(item => item === operation && item.type === 'union'
        ? { ...item, inputs: [...item.inputs || [], node.id] } : item), node]);
    const sources = changed.nodes.filter(item => item.type === 'source');
    let pipeline = changed;
    if (!operation && operation !== null && sources.length === 2) {
        const union: PipelineNode = { ...createNode('union', model), inputs: sources.map(item => item.id) };
        pipeline = { ...updateNodes(changed, [...changed.nodes, union]), outputNode: union.id };
    } else if (sources.length === 1 && changed.nodes.length === 1) {
        pipeline = { ...changed, outputNode: node.id };
    } else if (!pipeline.outputNode && document.nodes.length) {
        pipeline = { ...changed, outputNode: document.nodes.at(-1)!.id };
    }
    return { selected: node.id, patch: { blueprintData: { ...model.blueprintData, pipeline } } };
}
