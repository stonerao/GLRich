import type { DataBlueprint, DataBlueprintNode, DataBlueprintSource } from '@w3d/contracts/schemas';
import type { XYPosition } from '@xyflow/react';
import { pathLabel } from './branches';

export const nodeKinds = { collect: '汇总', constant: '常量', math: '运算', convert: '换算', list: '数组处理', condition: '条件' } as const;
export const formats = { object: '对象', array: '数组', records: '记录数组', value: '单值' } as const;
export const operators = { add: '加法', subtract: '减法', multiply: '乘法', divide: '除法' } as const;
export const listOperations = { map: '提取每项的字段', filter: '筛选', sort: '排序', sum: '求和', average: '平均', count: '计数' } as const;

export const optionsOf = (labels: Record<string, string>) => Object.entries(labels).map(([value, label]) => ({ value, label }));

export function newProgramNode(kind: DataBlueprintNode['kind'], position: XYPosition): DataBlueprintNode {
    const fields = { id: crypto.randomUUID(), name: nodeKinds[kind], position };
    switch (kind) {
        case 'collect': return { ...fields, kind, format: 'object', inputs: [] };
        case 'math': return { ...fields, kind, operator: 'add' };
        case 'convert': return { ...fields, kind, factor: 1, offset: 0 };
        case 'constant': return { ...fields, kind, value: 0 };
        case 'list': return { ...fields, kind, operation: 'map', path: [] };
        case 'condition': return { ...fields, kind, mode: 'when' };
    }
}

export function sourceName(source: DataBlueprintSource, program: DataBlueprint) {
    if (source.kind === 'field') return pathLabel(source.path);
    if (source.kind === 'node') return program.nodes.find(node => node.id === source.id)?.name ?? '节点';
    return JSON.stringify(source.value);
}

export function sourcePorts(node: DataBlueprintNode): { port: string; source: DataBlueprintSource }[] {
    switch (node.kind) {
        case 'collect': return node.inputs.map((item, i) => ({ port: String(i), source: item.source }));
        case 'math': return (['left', 'right'] as const).flatMap(port => {
            const source = node[port];
            return source ? [{ port, source }] : [];
        });
        case 'convert': return node.input ? [{ port: 'input', source: node.input }] : [];
        case 'list': return node.input ? [{ port: 'input', source: node.input }] : [];
        case 'condition': return (node.mode === 'when' ? ['input', 'yes', 'no'] as const : ['input', 'no'] as const).flatMap(port => {
            const source = node[port];
            return source ? [{ port, source }] : [];
        });
        case 'constant': return [];
    }
}

export function connectSource(program: DataBlueprint, target: DataBlueprintNode, port: string, source: DataBlueprintSource): DataBlueprintNode | undefined {
    const visited = new Set<string>();
    function reaches(id: string): boolean {
        if (id === target.id) return true;
        if (visited.has(id)) return false;
        visited.add(id);
        const node = program.nodes.find(item => item.id === id);
        return Boolean(node && sourcePorts(node).some(({ source }) => source.kind === 'node' && reaches(source.id)));
    }
    if (source.kind === 'node' && reaches(source.id)) return;
    if (target.kind === 'convert' || target.kind === 'list') return { ...target, input: source };
    if (target.kind === 'condition' && (port === 'input' || port === 'yes' || port === 'no')) return { ...target, [port]: source };
    if (target.kind === 'math' && (port === 'left' || port === 'right')) return { ...target, [port]: source };
    if (target.kind !== 'collect') return;
    if (port !== 'add') {
        return { ...target, inputs: target.inputs.map((input, i) => String(i) === port ? { ...input, source } : input) };
    }
    if (target.inputs.length >= 120 || (target.format === 'value' && target.inputs.length)) return;
    if (target.inputs.some(input => JSON.stringify(input.source) === JSON.stringify(source))) return;
    const base = (source.kind === 'field' ? String(source.path.at(-1) ?? '结果') : sourceName(source, program)).trim().slice(0, 150) || '字段';
    const aliases = new Set(target.inputs.map(input => input.alias));
    let alias = base, suffix = 2;
    while (aliases.has(alias)) alias = base + '_' + suffix++;
    return { ...target, inputs: [...target.inputs, { alias, source }] };
}

export function disconnectNode(node: DataBlueprintNode, removed: string): DataBlueprintNode {
    const keep = (source?: DataBlueprintSource) => source?.kind !== 'node' || source.id !== removed;
    switch (node.kind) {
        case 'collect': return { ...node, inputs: node.inputs.filter(item => keep(item.source)) };
        case 'math': return { ...node, left: keep(node.left) ? node.left : undefined, right: keep(node.right) ? node.right : undefined };
        case 'convert': return keep(node.input) ? node : { ...node, input: undefined };
        case 'list': return keep(node.input) ? node : { ...node, input: undefined };
        case 'condition': return { ...node, input: keep(node.input) ? node.input : undefined,
            yes: keep(node.yes) ? node.yes : undefined, no: keep(node.no) ? node.no : undefined };
        case 'constant': return node;
    }
}
