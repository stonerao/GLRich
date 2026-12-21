import { record, type DataRecord } from '@w3d/screen-core';
import type { AccessDefinition } from '../../../../api/data-access';
import type { InputPort, PipelineDocument, PipelineEdge, PipelineKind, PipelineNode, SemanticEdge } from './types';

export function effectiveAccessMode(model: AccessDefinition) { return model.mode === 'pipeline' || Boolean(model.blueprintData?.pipeline) || record(model.blueprintData?.pipelineDesigner).enabled === true ? 'pipeline' : model.mode; }
export function switchAccessMode(model: AccessDefinition, mode: AccessDefinition['mode']): Partial<AccessDefinition> {
    const blueprintData = { ...model.blueprintData };
    if (mode === 'pipeline') {
        if (!blueprintData.pipeline && blueprintData.pipelineDormant) { blueprintData.pipeline = blueprintData.pipelineDormant; delete blueprintData.pipelineDormant; }
    } else {
        if (Object.hasOwn(blueprintData, 'pipeline')) { blueprintData.pipelineDormant = blueprintData.pipeline; delete blueprintData.pipeline; }
        if (record(blueprintData.pipelineDesigner).enabled === true) blueprintData.pipelineDesigner = { ...record(blueprintData.pipelineDesigner), enabled: false };
    }
    return { mode, blueprintData };
}
export function readPipeline(value: unknown): PipelineDocument {
    const document = record(value);
    if (document.nodes !== undefined && !Array.isArray(document.nodes)) throw Error('管道 nodes 应为数组，请先修复高级配置');
    const nodes = (document.nodes || []) as PipelineNode[], ids = new Set<string>();
    for (const node of nodes) { if (!node || typeof node.id !== 'string' || !node.id.trim()) throw Error('存在缺少 ID 的管道节点，请先修复高级配置'); if (ids.has(node.id)) throw Error('管道节点 ID 重复：' + node.id); ids.add(node.id); }
    return { ...document, nodes };
}
export function inputPorts(node: PipelineNode): InputPort[] {
    if (node.type === 'source') return [];
    if (node.type === 'join') return [{ id: 'left', label: '左输入', source: node.left || '' }, { id: 'right', label: '右输入', source: node.right || '' }];
    if (node.type === 'union') return (node.inputs || []).map((source, index) => ({ id: 'input-' + index, label: '输入 ' + (index + 1), source }));
    return [{ id: 'input', label: '输入', source: node.input || '' }];
}
export function semanticEdges(nodes: PipelineNode[]): SemanticEdge[] { return nodes.flatMap(node => inputPorts(node).filter(port => port.source).map(port => ({ source: port.source, target: node.id, port: port.id }))); }
export function orderedNodes(nodes: PipelineNode[]) {
    const remaining = [...nodes], ordered: PipelineNode[] = [], known = new Set(nodes.map(node => node.id));
    while (remaining.length) {
        const index = remaining.findIndex(node => inputPorts(node).every(port => !port.source || !known.has(port.source) || ordered.some(item => item.id === port.source)));
        if (index < 0) throw Error('管道连接会形成循环，请调整输入');
        ordered.push(remaining.splice(index, 1)[0]);
    }
    return ordered;
}
export function graphConnections(document: PipelineDocument) {
    const used = new Set<number>();
    return semanticEdges(document.nodes).map((edge, index) => {
        const candidates = document.edges || [], exact = candidates.findIndex((item, i) => !used.has(i) && item.source === edge.source && item.target === edge.target && item.targetHandle === edge.port);
        const matched = exact >= 0 ? exact : candidates.findIndex((item, i) => !used.has(i) && item.source === edge.source && item.target === edge.target);
        if (matched >= 0) used.add(matched);
        const metadata = matched >= 0 ? candidates[matched] : undefined;
        return { ...edge, metadata, id: metadata?.id || 'view:' + edge.target + ':' + edge.port + ':' + index };
    });
}
export function updateNodes(document: PipelineDocument, nodes: PipelineNode[], removedConnections = new Set<string>()): PipelineDocument {
    const ordered = orderedNodes(nodes), next = semanticEdges(nodes);
    if (JSON.stringify(semanticEdges(document.nodes)) === JSON.stringify(next)) return { ...document, nodes: ordered };
    const all = graphConnections(document), before = all.filter(edge => !removedConnections.has(edge.id)), consumed = new Set<number>(), ids = new Set(nodes.map(node => node.id));
    const matches = next.map(edge => {
        const index = before.findIndex((old, index) => !consumed.has(index) && old.target === edge.target && old.source === edge.source && old.port === edge.port);
        if (index >= 0) consumed.add(index);
        return index;
    });
    for (const [index, edge] of next.entries()) if (matches[index] < 0) {
        const previous = before.findIndex((old, i) => !consumed.has(i) && old.target === edge.target && old.source === edge.source);
        if (previous >= 0) { consumed.add(previous); matches[index] = previous; }
    }
    for (const [index, edge] of next.entries()) if (matches[index] < 0) {
        const previous = before.findIndex((old, i) => !consumed.has(i) && old.target === edge.target && old.port === edge.port);
        if (previous >= 0) { consumed.add(previous); matches[index] = previous; }
    }
    const metadata = new Set(all.map(edge => edge.metadata)), edges: PipelineEdge[] = (document.edges || []).filter(edge => !metadata.has(edge) && ids.has(edge.source) && ids.has(edge.target));
    next.forEach((edge, index) => {
        const old = before[matches[index]], previous = old?.metadata;
        edges.push({ ...previous, id: previous?.id || crypto.randomUUID(), source: edge.source, target: edge.target, sourceHandle: previous?.sourceHandle ?? 'out', targetHandle: previous?.targetHandle && previous.targetHandle !== old.port ? previous.targetHandle : edge.port });
    });
    return { ...document, nodes: ordered, edges };
}
function withInput(nodes: PipelineNode[], targetId: string, port: string, source: string) {
    return nodes.map(node => {
        if (node.id !== targetId) return node;
        if (node.type === 'join') return { ...node, [port === 'right' ? 'right' : 'left']: source };
        if (node.type === 'union') { const inputs = [...(node.inputs || [])]; if (port === 'add') { if (source) inputs.push(source); } else { const index = Number(port.slice(6)); if (source) inputs[index] = source; else inputs.splice(index, 1); } return { ...node, inputs }; }
        return { ...node, input: source };
    });
}
export function setInput(document: PipelineDocument, targetId: string, port: string, source: string) { return updateNodes(document, withInput(document.nodes, targetId, port, source)); }
function connectionNodes(document: PipelineDocument, source: string, target: string, port: string, replacing?: string) {
    const old = graphConnections(document).find(edge => edge.id === replacing);
    if (!old || old.target === target && old.port === port) return { nodes: withInput(document.nodes, target, port, source), port };
    const base = withInput(document.nodes, old.target, old.port, '');
    if (old.target === target && port.startsWith('input-') && old.port.startsWith('input-') && Number(old.port.slice(6)) < Number(port.slice(6))) port = 'input-' + (Number(port.slice(6)) - 1);
    return { nodes: withInput(base, target, port, source), port };
}
export function canConnect(document: PipelineDocument, source: string, target: string, port: string, replacing?: string) {
    const node = document.nodes.find(node => node.id === target);
    if (!source || source === target || !node || node.type === 'source' || !document.nodes.some(node => node.id === source)) return false;
    if (!inputPorts(node).some(input => input.id === port) && !(node.type === 'union' && port === 'add')) return false;
    try { orderedNodes(connectionNodes(document, source, target, port, replacing).nodes); return true; } catch { return false; }
}
export function connectInput(document: PipelineDocument, source: string, target: string, port: string, sourceHandle: string, targetHandle: string, replacing?: string) {
    const original = graphConnections(document).find(edge => edge.id === replacing), connection = connectionNodes(document, source, target, port, replacing), next = updateNodes(document, connection.nodes);
    const actualPort = port === 'add' ? 'input-' + ((next.nodes.find(node => node.id === target)?.inputs?.length || 1) - 1) : connection.port;
    const added = graphConnections(next).find(edge => edge.target === target && edge.port === actualPort);
    return { ...next, edges: next.edges?.map(edge => edge === added?.metadata ? { ...original?.metadata, ...edge, id: original?.metadata?.id || edge.id, sourceHandle, targetHandle: targetHandle === 'add' ? actualPort : targetHandle } : edge) };
}
export function removeNodes(document: PipelineDocument, ids: string[]) {
    const removed = new Set(ids), nodes = document.nodes.filter(node => !removed.has(node.id)).map(node => ({ ...node,
        ...(node.input && removed.has(node.input) ? { input: '' } : {}), ...(node.left && removed.has(node.left) ? { left: '' } : {}), ...(node.right && removed.has(node.right) ? { right: '' } : {}), ...(node.inputs ? { inputs: node.inputs.filter(id => !removed.has(id)) } : {}) }));
    return { ...updateNodes(document, nodes), ...(document.outputNode && removed.has(document.outputNode) ? { outputNode: '' } : {}) };
}
export function removeConnections(document: PipelineDocument, ids: string[]) {
    const removed = new Set(ids), connections = graphConnections(document).filter(edge => removed.has(edge.id));
    return updateNodes(document, document.nodes.map(node => {
        const ports = new Set(connections.filter(edge => edge.target === node.id).map(edge => edge.port));
        if (!ports.size) return node;
        if (node.type === 'union') return { ...node, inputs: (node.inputs || []).filter((_, index) => !ports.has('input-' + index)) };
        if (node.type === 'join') return { ...node, ...(ports.has('left') ? { left: '' } : {}), ...(ports.has('right') ? { right: '' } : {}) };
        return { ...node, input: '' };
    }), removed);
}
export function createNode(type: PipelineKind, model: AccessDefinition): PipelineNode {
    const id = crypto.randomUUID();
    if (type === 'source') return { id, type, sourceType: model.sourceType, dbCode: model.dbCode, fileSourceId: model.fileSourceId, tableName: model.tableName, physicalTableName: model.physicalTableName, ...(model.sourceType === 'http' ? { httpConfig: structuredClone(model.httpConfig || { method: 'GET', url: '' }) } : {}), rowLimit: 5000 };
    if (type === 'join') return { id, type, left: '', right: '', joinType: 'left', conditions: [] };
    if (type === 'union') return { id, type, inputs: [], alignFields: true };
    return { id, type, input: '', ...(type === 'filter' ? { conditions: [] } : type === 'map' ? { fields: [] } : type === 'aggregate' ? { groupFields: [], metrics: [] } : { sortBy: '', order: 'asc', offset: 0 }) };
}
export function legacyPipeline(value: unknown): PipelineDocument {
    const designer = record(value), sources = (Array.isArray(designer.sources) ? designer.sources : []).map(record);
    const nodes: PipelineNode[] = sources.map((source, index) => ({ ...source, id: String(source.id ?? 's' + (index + 1)), type: 'source', sourceType: (source.sourceType || 'db') as PipelineNode['sourceType'] }));
    let output = nodes[0]?.id || '';
    for (const [index, raw] of (Array.isArray(designer.joins) ? designer.joins : []).entries()) { const join = record(raw); nodes.push({ ...join, id: String(join.id ?? 'join' + (index + 1)), type: 'join' }); output = nodes.at(-1)!.id; }
    for (const [index, raw] of (Array.isArray(designer.filters) ? designer.filters : []).entries()) { const filter = record(raw); const id = String(filter.id ?? 'filter' + (index + 1)); nodes.push({ ...filter, id, type: 'filter', input: String(filter.input || output), conditions: [{ ...filter }] }); output = id; }
    if (Array.isArray(designer.fields) && designer.fields.length) { nodes.push({ id: 'mapOutput', type: 'map', input: output, fields: structuredClone(designer.fields) }); output = 'mapOutput'; }
    return { version: Number(designer.version ?? 1), rowLimit: Number(designer.rowLimit ?? 5000), nodes, outputNode: output };
}
export function nodePositions(nodes: PipelineNode[]) {
    const columns = new Map<string, number>(), rows = new Map<number, number>(), result: Record<string, { x: number; y: number }> = {};
    for (const node of orderedNodes(nodes)) { const level = Math.max(-1, ...inputPorts(node).map(port => columns.get(port.source) ?? -1)) + 1, row = rows.get(level) || 0; columns.set(node.id, level); rows.set(level, row + 1); result[node.id] = { x: level * 260, y: row * 150 }; }
    return result;
}
export function patchNode(document: PipelineDocument, id: string, patch: DataRecord) { return updateNodes(document, document.nodes.map(node => node.id === id ? { ...node, ...patch } as PipelineNode : node)); }
