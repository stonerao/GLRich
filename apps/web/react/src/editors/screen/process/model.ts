import type { AnalysisRow } from '@w3d/screen-core';
import { entityKey } from '../monitor/data';
import type { MonitorOption } from '../monitor/types';
import { resolveStatus, type StatusRule } from '../monitor/status';
import { buildProcessDiagramSample } from '@w3d/contracts/schemas';
export type ProcessRef = string | number;
export type ProcessSymbol = 'unit' | 'pump' | 'valve' | 'tank' | 'filter' | 'exchanger';
export interface ProcessPort {
    id: ProcessRef;
    name: string;
    direction: 'in' | 'out';
    medium: string;
    maxConnections: number | null;
    required: boolean;
}
export interface ProcessNode {
    id: ProcessRef;
    name: string;
    symbol: ProcessSymbol;
    entity: ProcessRef | null;
    sceneEntity: string;
    sceneFeature: string;
    position: {
        x: number;
        y: number;
    };
    ports: ProcessPort[];
}
export interface ProcessEdge {
    id: ProcessRef;
    name: string;
    source: ProcessRef;
    sourcePort: ProcessRef;
    target: ProcessRef;
    targetPort: ProcessRef;
    transmits: boolean;
}
export interface ProcessGraph {
    nodes: ProcessNode[];
    edges: ProcessEdge[];
    rules: {
        allowCycles: boolean;
        allowSelfConnections: boolean;
        propagation: {
            enabled: boolean;
            sourceValues: string[];
            stopValues: string[];
        };
    };
}
export interface ProcessOption extends MonitorOption {
    graph: ProcessGraph;
    sceneRef: string;
    currentNode: unknown;
    currentEdge: unknown;
    showPortLabels: boolean;
}
export const processSymbols: Array<{
    value: ProcessSymbol;
    label: string;
}> = [{ value: 'unit', label: '工艺单元' }, { value: 'pump', label: '泵' }, { value: 'valve', label: '阀门' }, { value: 'tank', label: '储罐' }, { value: 'filter', label: '过滤器' }, { value: 'exchanger', label: '换热器' }];
export const processKey = (value: ProcessRef) => entityKey(value)!;
export const flowKey = (value: ProcessRef) => encodeURIComponent(processKey(value));
const reference = (value: unknown, label: string): ProcessRef => {
    if (entityKey(value) === null)
        throw new Error(`${label}需要非空字符串或有限数字`);
    return value as ProcessRef;
};
function string(value: unknown, label: string) { if (typeof value !== 'string' || !value.trim())
    throw new Error(`${label}不能为空`); return value.trim(); }
function boolean(value: unknown, label: string) { if (typeof value !== 'boolean')
    throw new Error(`${label}必须为布尔值`); return value; }
const sceneRef = (value: unknown) => value === undefined || value === null || value === '' ? '' : String(reference(value, '场景引用'));
export function emptyProcessGraph(): ProcessGraph { return { nodes: [], edges: [], rules: { allowCycles: false, allowSelfConnections: false, propagation: { enabled: false, sourceValues: ['alarm'], stopValues: ['offline', 'maintenance'] } } }; }
export function connectionIssue(graph: ProcessGraph, edge: ProcessEdge, ignoreId?: ProcessRef): string {
    const source = graph.nodes.find(node => processKey(node.id) === processKey(edge.source)), target = graph.nodes.find(node => processKey(node.id) === processKey(edge.target));
    if (!source || !target)
        return '连接引用了不存在的节点';
    const out = source.ports.find(port => processKey(port.id) === processKey(edge.sourcePort)), into = target.ports.find(port => processKey(port.id) === processKey(edge.targetPort));
    if (!out || !into)
        return '连接引用了不存在的端口';
    if (out.direction !== 'out' || into.direction !== 'in')
        return '连接只能从输出端口进入输入端口';
    if (!out.medium.trim() || out.medium.trim() !== into.medium.trim())
        return '两端口介质不匹配';
    if (!graph.rules.allowSelfConnections && processKey(source.id) === processKey(target.id))
        return '工程规则禁止节点连接自身';
    const edges = ignoreId === undefined ? graph.edges : graph.edges.filter(item => processKey(item.id) !== processKey(ignoreId));
    if (edges.some(item => processKey(item.source) === processKey(edge.source) && processKey(item.sourcePort) === processKey(edge.sourcePort) && processKey(item.target) === processKey(edge.target) && processKey(item.targetPort) === processKey(edge.targetPort)))
        return '这两个端口之间已存在连接';
    const count = (node: ProcessRef, port: ProcessRef) => edges.filter(item => processKey(item.source) === processKey(node) && processKey(item.sourcePort) === processKey(port) || processKey(item.target) === processKey(node) && processKey(item.targetPort) === processKey(port)).length;
    if (out.maxConnections !== null && count(source.id, out.id) >= out.maxConnections || into.maxConnections !== null && count(target.id, into.id) >= into.maxConnections)
        return '端口连接数量已达到工程规则上限';
    if (!graph.rules.allowCycles) {
        const visited = new Set<string>(), queue = [processKey(target.id)], goal = processKey(source.id), next = new Map<string, string[]>();
        for (const item of edges) {
            const key = processKey(item.source);
            if (!next.has(key))
                next.set(key, []);
            next.get(key)!.push(processKey(item.target));
        }
        for (let i = 0; i < queue.length; i++) {
            const key = queue[i];
            if (key === goal)
                return '工程规则禁止形成回路';
            if (visited.has(key))
                continue;
            visited.add(key);
            queue.push(...(next.get(key) || []));
        }
    }
    return '';
}
export function parseProcessGraph(value: unknown): ProcessGraph {
    const raw = value as Partial<ProcessGraph> | null;
    if (!raw || !Array.isArray(raw.nodes) || !Array.isArray(raw.edges) || !raw.rules?.propagation)
        throw new Error('工艺结构需要 nodes、edges 和 rules');
    const propagation = raw.rules.propagation;
    for (const list of [propagation.sourceValues, propagation.stopValues])
        if (!Array.isArray(list) || list.some(item => typeof item !== 'string' || !item.trim()))
            throw new Error('传播规则需要非空状态值数组，允许空数组表示未指定状态');
    const graph: ProcessGraph = { ...raw, nodes: [], edges: [], rules: { ...raw.rules, allowCycles: boolean(raw.rules.allowCycles, '允许回路'), allowSelfConnections: boolean(raw.rules.allowSelfConnections, '允许自连接'), propagation: { ...propagation, enabled: boolean(propagation.enabled, '传播开关'), sourceValues: [...propagation.sourceValues], stopValues: [...propagation.stopValues] } } };
    const nodeIds = new Set<string>(), edgeIds = new Set<string>();
    for (const node of raw.nodes) {
        if (!node || typeof node !== 'object')
            throw new Error('节点必须是对象');
        const id = reference(node.id, '节点引用'), key = processKey(id);
        if (nodeIds.has(key))
            throw new Error('节点引用重复');
        nodeIds.add(key);
        if (!processSymbols.some(item => item.value === node.symbol))
            throw new Error('未知工程符号');
        if (!node.position || ![node.position.x, node.position.y].every(Number.isFinite))
            throw new Error('节点需要有效画布位置，缺失坐标不能当作 0');
        if (!Array.isArray(node.ports))
            throw new Error('节点需要 ports 数组');
        const ports = new Set<string>();
        graph.nodes.push({ ...node, id, name: string(node.name, '节点名称'), symbol: node.symbol, entity: node.entity === null || node.entity === undefined || node.entity === '' ? null : reference(node.entity, '业务实体'), sceneEntity: sceneRef(node.sceneEntity), sceneFeature: sceneRef(node.sceneFeature), position: { ...node.position, x: node.position.x, y: node.position.y }, ports: node.ports.map(port => {
                if (!port || typeof port !== 'object')
                    throw new Error('端口必须是对象');
                const id = reference(port.id, '端口引用'), key = processKey(id);
                if (ports.has(key))
                    throw new Error('同一节点端口引用重复');
                ports.add(key);
                if (!['in', 'out'].includes(port.direction))
                    throw new Error('端口方向必须为 in／out');
                if (!(port.maxConnections === null || Number.isInteger(port.maxConnections) && port.maxConnections >= 1))
                    throw new Error('端口容量必须为正整数，null 表示不限');
                return { ...port, id, name: string(port.name, '端口名称'), direction: port.direction, medium: string(port.medium, '端口介质'), maxConnections: port.maxConnections, required: boolean(port.required, '必接端口') };
            }) });
    }
    for (const edge of raw.edges) {
        if (!edge || typeof edge !== 'object')
            throw new Error('连接必须是对象');
        const id = reference(edge.id, '连接引用'), key = processKey(id);
        if (edgeIds.has(key))
            throw new Error('连接引用重复');
        edgeIds.add(key);
        const normalized: ProcessEdge = { ...edge, id, name: string(edge.name, '连接名称'), source: reference(edge.source, '来源节点'), sourcePort: reference(edge.sourcePort, '来源端口'), target: reference(edge.target, '目标节点'), targetPort: reference(edge.targetPort, '目标端口'), transmits: boolean(edge.transmits, '允许状态传播') };
        const issue = connectionIssue(graph, normalized);
        if (issue)
            throw new Error(`${normalized.name}：${issue}`);
        graph.edges.push(normalized);
    }
    return graph;
}
export function processIssues(graph: ProcessGraph): string[] {
    return graph.nodes.flatMap(node => node.ports.filter(port => port.required && !graph.edges.some(edge => processKey(edge.source) === processKey(node.id) && processKey(edge.sourcePort) === processKey(port.id) || processKey(edge.target) === processKey(node.id) && processKey(edge.targetPort) === processKey(port.id))).map(port => `${node.name}／${port.name} 尚未连接`));
}
export function processStates(graph: ProcessGraph, rows: AnalysisRow[], fields: MonitorOption['fields'], rules: StatusRule[]) {
    const entities = new Map<string, AnalysisRow>();
    for (const row of rows) {
        const key = entityKey(row[fields.entity]);
        if (key === null || entities.has(key))
            throw new Error('状态数据需要唯一且有效的实体引用');
        entities.set(key, row);
    }
    const states = new Map(graph.nodes.map(node => { const row = node.entity === null ? undefined : entities.get(processKey(node.entity)), value = row?.[fields.status]; return [processKey(node.id), { status: resolveStatus(value, rules), rawValue: value === null || value === undefined || value === '' ? null : String(value), affectedBy: [] as ProcessRef[] }]; }));
    const config = graph.rules.propagation;
    if (!config.enabled)
        return states;
    const outgoing = new Map<string, ProcessEdge[]>();
    for (const edge of graph.edges)
        if (edge.transmits) {
            const key = processKey(edge.source);
            if (!outgoing.has(key))
                outgoing.set(key, []);
            outgoing.get(key)!.push(edge);
        }
    for (const source of graph.nodes) {
        const key = processKey(source.id), state = states.get(key)!;
        if (!config.sourceValues.includes(state.rawValue ?? '') || config.stopValues.includes(state.rawValue ?? ''))
            continue;
        const visited = new Set([key]), queue = [key];
        for (let i = 0; i < queue.length; i++)
            for (const edge of outgoing.get(queue[i]) || []) {
                const target = processKey(edge.target);
                if (visited.has(target))
                    continue;
                visited.add(target);
                const next = states.get(target);
                if (!next)
                    continue;
                next.affectedBy.push(source.id);
                if (!config.stopValues.includes(next.rawValue ?? ''))
                    queue.push(target);
            }
    }
    return states;
}
export function layoutProcess(graph: ProcessGraph): ProcessGraph {
    const degree = new Map(graph.nodes.map(node => [processKey(node.id), 0])), levels = new Map<string, number>(), outgoing = new Map<string, string[]>();
    for (const edge of graph.edges) {
        const from = processKey(edge.source), to = processKey(edge.target);
        degree.set(to, (degree.get(to) || 0) + 1);
        if (!outgoing.has(from))
            outgoing.set(from, []);
        outgoing.get(from)!.push(to);
    }
    const queue = graph.nodes.filter(node => degree.get(processKey(node.id)) === 0).map(node => processKey(node.id));
    for (const key of queue)
        levels.set(key, 0);
    for (let i = 0; i < queue.length; i++)
        for (const next of outgoing.get(queue[i]) || []) {
            levels.set(next, Math.max(levels.get(next) || 0, (levels.get(queue[i]) || 0) + 1));
            degree.set(next, degree.get(next)! - 1);
            if (!degree.get(next))
                queue.push(next);
        }
    const placed = new Map<number, number>(), remaining = graph.nodes.filter(node => !queue.includes(processKey(node.id))), cycleColumn = levels.size ? Math.max(...levels.values()) + 1 : 0;
    return { ...graph, nodes: graph.nodes.map(node => { const key = processKey(node.id), cycleIndex = remaining.indexOf(node), column = cycleIndex >= 0 ? cycleColumn + cycleIndex % 3 : levels.get(key) || 0, row = placed.get(column) || 0; placed.set(column, row + 1); return { ...node, position: { ...node.position, x: column * 280, y: row * 190 } }; }) };
}
export function processSample(): {
    graph: ProcessGraph;
    dataset: {
        source: AnalysisRow[];
    };
} { return buildProcessDiagramSample(); }
