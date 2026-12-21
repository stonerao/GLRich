import { getEventMetadata } from '@w3d/model';
import { asRecord, type Config, type W3DComponent } from '../../core/index.js';
import { defaultConditionCode, validateConditionReferences } from './references.js';

export interface EventNode extends Config { id: string; type: string; x: number; y: number; data: Config }
export interface EventEdge extends Config { id: string; source: string; target: string }
// 已删除的入口仍可能被其他分支经过；标记只属于编辑草稿，不写入蓝图。
const detachedEntries = Symbol('detachedEventEntries');
export interface EventGraph extends Config { nodes: EventNode[]; edges: EventEdge[]; [detachedEntries]?: string[] }
export const interactionEvents = ['onClick', 'onDoubleClick', 'onHover', 'onHoverOut'];
export const nodeLabels: Record<string, string> = { root: '当前组件', trigger: '事件入口', condition: '判断条件', method: '调用组件方法', variable: '设置变量', code: '自定义脚本' };

export function isDetachedEventEntry(graph: EventGraph, id: string) { return graph[detachedEntries]?.includes(id) === true; }
export function restoreDetachedEventEntry(graph: EventGraph, id: string): EventGraph {
    if (!isDetachedEventEntry(graph, id)) return graph;
    return { ...graph, [detachedEntries]: graph[detachedEntries]?.filter(entry => entry !== id), nodes: graph.nodes.map(node => node.id === id
        ? { ...node, data: { ...node.data, eventId: crypto.randomUUID(), createdAt: Date.now() } } : node) };
}

export function normalizeEventTargetFilter(componentType: string, eventType: string, value: unknown, legacyAll = false): Config | null {
    if (componentType !== 'ModelLoader' || !interactionEvents.includes(eventType)) return null;
    const filter = asRecord(value);
    const names = (input: unknown) => Array.isArray(input) ? [...new Set(input.map(item => String(item || '').trim()).filter(Boolean))] : [];
    return {
        ...filter, enabled: filter.enabled !== false,
        mode: filter.mode === 'all' || (!value && legacyAll) ? 'all' : 'target',
        meshNames: names(filter.meshNames), nodePaths: names(filter.nodePaths), includeChildren: filter.includeChildren !== false
    };
}

export function createEventNode(type: string, index: number): EventNode {
    const data: Config = { label: nodeLabels[type] || type };
    if (type === 'trigger') Object.assign(data, { eventType: 'onClick', enabled: true, eventId: crypto.randomUUID(), createdAt: Date.now(), targetFilter: { enabled: true, mode: 'target', meshNames: [], nodePaths: [], includeChildren: true } });
    if (type === 'condition') Object.assign(data, { conditionMode: 'expression', expression: 'true', conditionInputs: [], operator: 'eq', leftExpression: '', rightExpression: '', conditionCode: defaultConditionCode });
    if (type === 'method') Object.assign(data, { targetComponentId: '', methodName: '', parameters: [] });
    if (type === 'variable') Object.assign(data, { variableName: '', valueExpression: 'current.name' });
    if (type === 'code') data.code = "async ({ eventData, component, getComponent }) => {\n  console.log('事件触发', eventData, component)\n}";
    return { id: crypto.randomUUID(), type, x: 280 + Math.floor(index / 5) * 240, y: 40 + index % 5 * 120, data };
}

export function readEventGraph(component: W3DComponent): EventGraph {
    const events = (Array.isArray(component.events) ? component.events : []).map(asRecord);
    const graph: EventGraph = { version: 1, nodes: [{ id: 'component_root', type: 'root', x: 30, y: 100, data: { label: component.name } }], edges: [] };
    const loaded = new Set<string>();
    for (const [index, event] of events.entries()) {
        const saved = asRecord(event.blueprint);
        if (event.handlerType === 'blueprint' && Array.isArray(saved.nodes) && Array.isArray(saved.edges)) {
            const signature = JSON.stringify(saved);
            if (loaded.has(signature)) continue;
            loaded.add(signature);
            if (loaded.size === 1) Object.assign(graph, { ...structuredClone(saved), nodes: graph.nodes, edges: graph.edges });
            const imported = structuredClone(saved) as EventGraph;
            const offset = loaded.size > 1 ? Math.max(...graph.nodes.map(node => node.x)) + 260 : 0;
            const ids = new Map<string, string>();
            for (const node of imported.nodes) {
                ids.set(node.id, node.type === 'root' ? 'component_root' : graph.nodes.some(item => item.id === node.id) ? crypto.randomUUID() : node.id);
            }
            const linkedEvents = events.filter(item => item.handlerType === 'blueprint' && JSON.stringify(item.blueprint) === signature);
            const assigned = new Map<string, Config[]>(), unresolved: { event: Config; source?: string }[] = [];
            for (const item of linkedEvents) {
                const source = item.blueprintTriggerNodeId || imported.nodes.find(node => node.type === 'trigger' && (asRecord(node.data).eventId === item.id || asRecord(node.data).eventType === item.type))?.id;
                if (!imported.nodes.some(node => node.id === source && node.type === 'trigger')) { unresolved.push({ event: item, source: typeof source === 'string' ? source : undefined }); continue; }
                const entries = assigned.get(String(source)) || []; entries.push(item); assigned.set(String(source), entries);
            }
            const duplicates = new Map<string, string[]>();
            const eventData = (data: Config, linked: Config): Config => ({ ...data, eventId: linked.id, eventType: linked.type, enabled: linked.enabled !== false,
                createdAt: linked.createdAt ?? data.createdAt, ...(Object.hasOwn(linked, 'targetFilter') ? { targetFilter: structuredClone(linked.targetFilter) } : {}) });
            for (const [row, node] of imported.nodes.entries()) {
                if (node.type === 'root') {
                    if (loaded.size === 1) Object.assign(graph.nodes[0], { ...node, id: 'component_root', x: Number.isFinite(node.x) ? node.x : 30, y: Number.isFinite(node.y) ? node.y : 100, data: { ...asRecord(node.data), label: component.name } });
                    continue;
                }
                const linked = node.type === 'trigger' ? assigned.get(node.id) || [] : [];
                const importedNode = { ...node, id: ids.get(node.id)!, x: offset + (Number.isFinite(node.x) ? node.x : 280 + Math.floor(row / 5) * 240), y: Number.isFinite(node.y) ? node.y : 40 + row % 5 * 120,
                    data: linked.length ? eventData(asRecord(node.data), linked[0]) : { ...asRecord(node.data) } };
                graph.nodes.push(importedNode);
                if (node.type === 'trigger' && !linked.length) (graph[detachedEntries] ||= []).push(importedNode.id);
                for (const [copyIndex, item] of linked.slice(1).entries()) {
                    const id = crypto.randomUUID(), copies = duplicates.get(node.id) || []; copies.push(id); duplicates.set(node.id, copies);
                    graph.nodes.push({ ...importedNode, id, y: importedNode.y + (copyIndex + 1) * 130, data: eventData(asRecord(node.data), item) });
                }
            }
            if (imported.nodes.some(node => node.type === 'trigger')) {
                for (const [row, item] of unresolved.entries()) {
                    const node = createEventNode('trigger', graph.nodes.length + row); node.data = eventData(node.data, item.event); graph.nodes.push(node);
                    graph.edges.push({ id: crypto.randomUUID(), source: 'component_root', target: node.id });
                    if (item.source) { const copies = duplicates.get(item.source) || []; copies.push(node.id); duplicates.set(item.source, copies); }
                }
            }
            for (const edge of imported.edges) {
                const source = ids.get(edge.source) || edge.source, target = ids.get(edge.target) || edge.target;
                graph.edges.push({ ...edge, id: edge.id && !graph.edges.some(item => item.id === edge.id) ? edge.id : crypto.randomUUID(), source, target });
                // 多个事件引用同一入口时复制出口，不复制其他分支的入边。
                for (const id of duplicates.get(edge.source) || []) graph.edges.push({ ...edge, id: crypto.randomUUID(), source: id, target });
                if (source === 'component_root') for (const id of duplicates.get(edge.target) || []) graph.edges.push({ ...edge, id: crypto.randomUUID(), source, target: id });
            }
            continue;
        }
        const trigger = createEventNode('trigger', index);
        trigger.data = { ...trigger.data, eventType: event.type, enabled: event.enabled !== false, eventId: event.id, createdAt: event.createdAt, targetFilter: event.targetFilter || { mode: 'all', meshNames: [], nodePaths: [], includeChildren: true } };
        const action = createEventNode(event.handlerType === 'method' ? 'method' : 'code', index);
        action.x += 250;
        if (event.handlerType === 'method') action.data = { ...action.data, ...structuredClone(asRecord(event.methodCallConfig)) };
        else if (event.handler) action.data.code = `async ({ eventArgs }) => {\n  const handler = ${String(event.handler)};\n  return await handler(...eventArgs);\n}`;
        graph.nodes.push(trigger, action);
        graph.edges.push({ id: crypto.randomUUID(), source: 'component_root', target: trigger.id }, { id: crypto.randomUUID(), source: trigger.id, target: action.id });
    }
    for (const node of graph.nodes.filter(node => node.type === 'trigger' && !isDetachedEventEntry(graph, node.id))) {
        const filter = normalizeEventTargetFilter(component.type, String(node.data.eventType), node.data.targetFilter, true);
        if (filter) node.data.targetFilter = filter;
        else delete node.data.targetFilter;
    }
    return graph;
}

export function compileEventGraph(component: W3DComponent, draft: EventGraph, meshCount = 0): Config[] {
    const original = (Array.isArray(component.events) ? component.events : []).map(asRecord), order = new Map(original.map((event, index) => [event.id, index]));
    const blueprint = structuredClone(draft), triggers = blueprint.nodes.filter(node => node.type === 'trigger' && !isDetachedEventEntry(draft, node.id))
        .sort((left, right) => (order.get(left.data.eventId) ?? original.length) - (order.get(right.data.eventId) ?? original.length));
    if (!triggers.length) throw new Error('至少需要一个事件入口');
    for (const trigger of triggers) {
        const filter = normalizeEventTargetFilter(component.type, String(trigger.data.eventType), trigger.data.targetFilter);
        if (filter) trigger.data.targetFilter = filter;
        else delete trigger.data.targetFilter;
    }
    for (const node of blueprint.nodes) {
        const data = node.data;
        if (node.type === 'condition') validateConditionReferences(data.conditionInputs);
        if (node.type === 'trigger' && !isDetachedEventEntry(draft, node.id) && !data.eventType) throw new Error('请选择事件类型');
        if (node.type === 'method' && (!data.targetComponentId || !data.methodName)) throw new Error('请配置目标组件和方法');
        if (node.type === 'variable' && (!data.variableName || !String(data.valueExpression || '').trim())) throw new Error('请配置变量和表达式');
        if (node.type === 'code' && !String(data.code || '').trim()) throw new Error('请填写自定义脚本');
        if (node.type === 'condition' && data.conditionMode === 'code' && !String(data.conditionCode || '').trim()) throw new Error('请填写判断脚本');
        if (node.type === 'trigger' && !isDetachedEventEntry(draft, node.id) && component.type === 'ModelLoader' && interactionEvents.includes(String(data.eventType))) {
            const filter = asRecord(data.targetFilter);
            if (filter.mode !== 'all' && !(Array.isArray(filter.meshNames) && filter.meshNames.length) && !(Array.isArray(filter.nodePaths) && filter.nodePaths.length)) throw new Error('请选择至少一个命中目标');
            const limit = ['onHover', 'onHoverOut'].includes(String(data.eventType)) ? 50 : 200;
            if (filter.mode === 'all' && meshCount > limit) throw new Error(`全部模式最多支持 ${limit} 个 Mesh，请指定目标`);
        }
    }
    Object.assign(blueprint, { componentId: component.id, componentName: component.name, updatedAt: Date.now() });
    const root = blueprint.nodes.find(node => node.type === 'root');
    if (root) root.data = { ...root.data, label: component.name };
    return triggers.map(trigger => {
        const data = trigger.data, existingId = data.eventId, id = existingId || crypto.randomUUID();
        data.eventId = id;
        const prior = original.find(event => event.id === id) || (!existingId ? original.find(event => event.blueprintTriggerNodeId === trigger.id) : undefined);
        const targetFilter = component.type === 'ModelLoader' && interactionEvents.includes(String(data.eventType)) ? data.targetFilter : null;
        return { ...prior, id, type: data.eventType, enabled: data.enabled !== false, handlerType: 'blueprint', handler: '', methodCallConfig: null, blueprint, blueprintTriggerNodeId: trigger.id, targetFilter, description: '蓝图事件流', createdAt: data.createdAt ?? Date.now() };
    });
}

export function eventNodeLabel(node: EventNode): string {
    return node.type === 'trigger' ? getEventMetadata(String(node.data.eventType))?.displayName || String(node.data.eventType || '事件入口') : String(node.data.label || nodeLabels[node.type] || node.type);
}
