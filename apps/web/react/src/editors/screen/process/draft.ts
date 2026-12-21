import { connectionIssue, flowKey, layoutProcess, parseProcessGraph, processIssues, processKey, type ProcessEdge, type ProcessGraph, type ProcessNode, type ProcessPort, type ProcessRef } from './model';

interface DraftState { graph: ProcessGraph | null; base: string; node: ProcessRef | null; edge: ProcessRef | null; undo: ProcessGraph[]; redo: ProcessGraph[]; error: string }
export function createProcessDraft() {
    let state: DraftState = { graph: null, base: '', node: null, edge: null, undo: [], redo: [], error: '' };
    const listeners = new Set<() => void>(), publish = (patch: Partial<DraftState>) => { state = { ...state, ...patch }; listeners.forEach(listener => listener()); };
    const mutate = (change: (graph: ProcessGraph) => void) => {
        if (!state.graph) return;
        const graph = structuredClone(state.graph); change(graph);
        if (JSON.stringify(graph) !== JSON.stringify(state.graph)) publish({ graph, undo: [...state.undo, state.graph].slice(-50), redo: [], error: '' });
    };
    const node = () => state.node === null ? undefined : state.graph?.nodes.find(item => processKey(item.id) === processKey(state.node!));
    const candidate = (connection: { source: string; target: string; sourceHandle?: string | null; targetHandle?: string | null }): ProcessEdge | null => {
        const source = state.graph?.nodes.find(item => flowKey(item.id) === connection.source), target = state.graph?.nodes.find(item => flowKey(item.id) === connection.target);
        const out = source?.ports.find(item => flowKey(item.id) === connection.sourceHandle), into = target?.ports.find(item => flowKey(item.id) === connection.targetHandle);
        return source && target && out && into ? { id: 'candidate', name: `${source.name} → ${target.name}`, source: source.id, sourcePort: out.id, target: target.id, targetPort: into.id, transmits: false } : null;
    };
    return {
        subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; }, getSnapshot: () => state,
        begin(graph: unknown) { try { const parsed = parseProcessGraph(graph); publish({ graph: structuredClone(parsed), base: JSON.stringify(graph), node: null, edge: null, undo: [], redo: [], error: '' }); } catch (reason) { publish({ error: reason instanceof Error ? reason.message : '工艺结构无效' }); } },
        cancel() { publish({ graph: null, base: '', node: null, edge: null, undo: [], redo: [], error: '' }); },
        error(error: string) { publish({ error }); },
        selectNode(id: ProcessRef) { publish({ node: id, edge: null, error: '' }); }, selectEdge(id: ProcessRef) { publish({ node: null, edge: id, error: '' }); },
        mutate,
        validated() { if (!state.graph) throw Error('请先开始编辑流程'); const graph = parseProcessGraph(state.graph), issues = processIssues(graph); if (issues.length) throw Error(issues.join('；')); return graph; },
        addNode() { if (!state.graph) return; const id = crypto.randomUUID(); mutate(graph => graph.nodes.push({ id, name: '新工艺单元', symbol: 'unit', entity: null, sceneEntity: '', sceneFeature: '', position: { x: graph.nodes.length % 4 * 280, y: Math.floor(graph.nodes.length / 4) * 190 }, ports: [] })); publish({ node: id, edge: null }); },
        updateNode(patch: Partial<ProcessNode>) { const id = state.node; if (id !== null) mutate(graph => { const item = graph.nodes.find(item => processKey(item.id) === processKey(id)); if (item) Object.assign(item, patch); }); },
        updateEdge(patch: Partial<ProcessEdge>) { const id = state.edge; if (id !== null) mutate(graph => { const item = graph.edges.find(item => processKey(item.id) === processKey(id)); if (item) Object.assign(item, patch); }); },
        updateRules(rules: ProcessGraph['rules']) { mutate(graph => { graph.rules = structuredClone(rules); }); },
        addPort() { const selected = node(); if (selected) mutate(graph => graph.nodes.find(item => processKey(item.id) === processKey(selected.id))!.ports.push({ id: crypto.randomUUID(), name: '新端口', direction: 'in', medium: '', maxConnections: 1, required: false })); },
        updatePort(id: ProcessRef, patch: Partial<ProcessPort>) { const selected = node(); if (selected) mutate(graph => { const port = graph.nodes.find(item => processKey(item.id) === processKey(selected.id))?.ports.find(item => processKey(item.id) === processKey(id)); if (port) Object.assign(port, patch); }); },
        deletePort(id: ProcessRef) { const selected = node(); if (selected) mutate(graph => { graph.nodes.find(item => processKey(item.id) === processKey(selected.id))!.ports = selected.ports.filter(item => processKey(item.id) !== processKey(id)); graph.edges = graph.edges.filter(edge => !(processKey(edge.source) === processKey(selected.id) && processKey(edge.sourcePort) === processKey(id) || processKey(edge.target) === processKey(selected.id) && processKey(edge.targetPort) === processKey(id))); }); },
        removeSelection() { const { node, edge } = state; mutate(graph => { if (node !== null) { graph.nodes = graph.nodes.filter(item => processKey(item.id) !== processKey(node)); graph.edges = graph.edges.filter(item => processKey(item.source) !== processKey(node) && processKey(item.target) !== processKey(node)); } else if (edge !== null) graph.edges = graph.edges.filter(item => processKey(item.id) !== processKey(edge)); }); publish({ node: null, edge: null }); },
        connectionIssue(connection: Parameters<typeof candidate>[0]) { const edge = candidate(connection); return !state.graph || !edge ? '请连接明确的输出与输入端口' : connectionIssue(state.graph, edge); },
        connect(connection: Parameters<typeof candidate>[0]) { const edge = candidate(connection); if (!state.graph || !edge) { publish({ error: '请连接明确的输出与输入端口' }); return; } const issue = connectionIssue(state.graph, edge); if (issue) { publish({ error: issue }); return; } edge.id = crypto.randomUUID(); mutate(graph => graph.edges.push(edge)); },
        move(nodes: { id: string; position: { x: number; y: number } }[]) { mutate(graph => { for (const moved of nodes) { const node = graph.nodes.find(item => flowKey(item.id) === moved.id); if (node) node.position = { ...node.position, ...moved.position }; } }); },
        arrange() { mutate(graph => { graph.nodes = layoutProcess(graph).nodes; }); },
        step(back: boolean) { const from = back ? state.undo : state.redo, value = from.at(-1); if (!state.graph || !value) return; const target = [...(back ? state.redo : state.undo), state.graph].slice(-50); publish({ graph: value, undo: back ? from.slice(0, -1) : target, redo: back ? target : from.slice(0, -1), error: '' }); }
    };
}
export type ProcessDraft = ReturnType<typeof createProcessDraft>;
