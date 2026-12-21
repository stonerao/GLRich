import type { AccessField } from '../../../../api/data-access';
import { inputPorts } from '../pipeline/document';
import type { PipelineDocument, PipelineNode } from '../pipeline/types';

type FieldOrigins = Map<string, string[]>;

function sourceLabel(node: PipelineNode, index: number) {
    if (node.label) return node.label;
    const type = node.sourceType;
    return (type === 'webhook' ? 'Webhook' : type === 'http' ? 'HTTP 来源' : node.tableName || '数据来源') + ' ' + (index + 1);
}

export function datasetOrigins(pipeline: PipelineDocument | undefined, output: PipelineNode | undefined, fields: AccessField[]) {
    if (!pipeline?.nodes || !output) return new Map<string, string[]>();
    const sources = pipeline.nodes.filter(node => node.type === 'source');
    const originOf = (field: string) => {
        const index = sources.findIndex(node => field.startsWith(node.id + '.'));
        return index < 0 ? [] : [sourceLabel(sources[index], index) + ' · ' + field.slice(sources[index].id.length + 1)];
    };
    const cache = new Map<string, FieldOrigins>();
    const trace = (node: PipelineNode): FieldOrigins => {
        const previous = cache.get(node.id);
        if (previous) return previous;
        const result: FieldOrigins = new Map();
        cache.set(node.id, result);
        if (node.type === 'source') {
            for (const field of node.outputFields || []) {
                const name = node.id + '.' + (field.alias || field.name);
                result.set(name, [sourceLabel(node, sources.indexOf(node)) + ' · ' + field.name]);
            }
            return result;
        }
        const upstream: FieldOrigins = new Map();
        for (const port of inputPorts(node)) {
            const input = pipeline.nodes.find(item => item.id === port.source);
            if (!input) continue;
            for (const [name, origins] of trace(input)) {
                const source = node.type === 'union' && node.alignFields
                    ? sources.find(item => name.startsWith(item.id + '.')) : undefined;
                const key = source ? name.slice(source.id.length + 1) : name;
                upstream.set(key, [...new Set([...(upstream.get(key) || []), ...origins])]);
            }
        }
        if (node.type === 'map' && node.fields?.length) {
            for (const field of node.fields) {
                if (field.source) result.set(field.target || field.source, upstream.get(field.source) ?? originOf(field.source));
            }
            return result;
        }
        for (const [name, origins] of upstream) result.set(name, origins);
        return result;
    };
    const traced = trace(output);
    const projected = new Map([...traced]);
    for (const field of fields) projected.set(field.alias || field.name, traced.get(field.name) ?? originOf(field.name));
    for (const node of sources) {
        if (!node.outputFields?.length) projected.set(node.id + '.', [sourceLabel(node, sources.indexOf(node))]);
    }
    return projected;
}
