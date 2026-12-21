import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { applyNodeChanges, Background, MarkerType, ReactFlow, ReactFlowProvider, useNodesInitialized, useStore, type Connection, type Edge, type ReactFlowInstance } from '@xyflow/react';
import type { StatusRule } from '../../monitor/status';
import { resolveStatus } from '../../monitor/status';
import { flowKey, processKey, type ProcessGraph, type ProcessRef } from '../model';
import { ProcessNodeView, type ProcessFlowNode } from './Node';
import '@xyflow/react/dist/style.css';

const nodeTypes = { process: ProcessNodeView };
export type ProcessFlowInstance = ReactFlowInstance<ProcessFlowNode, Edge>;
interface Props {
    graph: ProcessGraph; states?: Map<string, { status: StatusRule; affectedBy: ProcessRef[] }>; selectedNode: ProcessRef | null; selectedEdge: ProcessRef | null;
    selectedEntities?: Set<string>; editing: boolean; interactive: boolean; showPortLabels: boolean; fitKey: string;
    selectNode: (id: ProcessRef) => void; selectEdge: (id: ProcessRef) => void; move: (nodes: ProcessFlowNode[]) => void;
    connect: (connection: Connection) => void; validConnection: (connection: Connection | Edge) => boolean; ready: (instance: ProcessFlowInstance | null) => void;
}
function Surface(props: Props) {
    const instanceId = useId();
    const width = useStore(state => state.width), height = useStore(state => state.height), initialized = useNodesInitialized(), [ready, setReady] = useState(false);
    const projected = useMemo<ProcessFlowNode[]>(() => props.graph.nodes.map(node => {
        const state = props.states?.get(processKey(node.id));
        return { id: flowKey(node.id), type: 'process', position: { ...node.position }, data: { node, status: state?.status || resolveStatus(null, []),
            affected: (state?.affectedBy || []).map(id => props.graph.nodes.find(item => processKey(item.id) === processKey(id))?.name || String(id)),
            selected: props.selectedNode !== null && processKey(props.selectedNode) === processKey(node.id) || node.entity !== null && props.selectedEntities?.has(processKey(node.entity)) === true,
            editing: props.editing && props.interactive, interactive: props.interactive, showPortLabels: props.showPortLabels, select: () => props.selectNode(node.id) } };
    }), [props.graph, props.states, props.selectedNode, props.selectedEntities, props.editing, props.interactive, props.showPortLabels, props.selectNode]);
    const [nodes, setNodes] = useState(projected), instance = useRef<ProcessFlowInstance | null>(null), nodeIds = props.graph.nodes.map(node => flowKey(node.id)).join('|');
    // 遥测和选择只刷新内容；拖动中的实际位置留给 React Flow，松手后一次写入本地草稿。
    useEffect(() => { setNodes(before => projected.map(node => { const previous = before.find(item => item.id === node.id); return { ...node, measured: previous?.measured, ...(previous?.dragging ? { position: previous.position, dragging: true } : {}) }; })); }, [projected]);
    useEffect(() => { if (ready && initialized && width > 0 && height > 0) void instance.current?.fitView({ padding: .18 }); }, [ready, initialized, width, height, nodeIds, props.fitKey]);
    useEffect(() => () => { instance.current = null; props.ready(null); }, [props.ready]);
    const edges = useMemo<Edge[]>(() => props.graph.edges.map(edge => ({ id: flowKey(edge.id), source: flowKey(edge.source), target: flowKey(edge.target), sourceHandle: flowKey(edge.sourcePort), targetHandle: flowKey(edge.targetPort), type: 'smoothstep', label: edge.name, ariaLabel: edge.name,
        selected: props.selectedEdge !== null && processKey(props.selectedEdge) === processKey(edge.id), markerEnd: { type: MarkerType.ArrowClosed, color: 'var(--insight-accent)' },
        style: { stroke: 'var(--insight-accent)', strokeWidth: 2 }, labelStyle: { fill: 'var(--insight-text)', fontSize: 10 }, labelBgStyle: { fill: 'var(--insight-bg)', fillOpacity: .95 } })), [props.graph, props.selectedEdge]);
    return <div className="process-surface" onPointerDown={event => { if (props.interactive) event.stopPropagation(); }} onWheel={event => { if (props.interactive) event.stopPropagation(); }}>
        <ReactFlow<ProcessFlowNode, Edge> id={'process-' + instanceId} aria-label="工艺结构画布" nodes={nodes} edges={edges} nodeTypes={nodeTypes} fitView fitViewOptions={{ padding: .18 }} minZoom={.15} maxZoom={2.5} deleteKeyCode={null}
            nodesDraggable={props.editing && props.interactive} nodesConnectable={props.editing && props.interactive} elementsSelectable={props.interactive} nodesFocusable={false} edgesFocusable={props.interactive}
            panOnDrag={props.interactive} zoomOnScroll={props.interactive} zoomOnPinch={props.interactive} zoomOnDoubleClick={false} preventScrolling={props.interactive}
            onInit={value => { instance.current = value; setReady(true); props.ready(value); }} onNodesChange={changes => setNodes(before => applyNodeChanges(changes, before))}
            onNodeClick={(_event, node) => { if (props.interactive) props.selectNode(node.data.node.id); }} onEdgeClick={(_event, edge) => { const source = props.graph.edges.find(item => flowKey(item.id) === edge.id); if (source && props.interactive) props.selectEdge(source.id); }}
            onNodeDragStop={(_event, _node, nodes) => { if (props.editing && props.interactive) props.move(nodes); }} onConnect={props.connect} isValidConnection={props.validConnection}>
            <Background gap={24} color="var(--insight-border)" />
        </ReactFlow>{!props.graph.nodes.length && <div className="process-empty">{props.editing ? '添加节点并配置端口后连接' : '请配置工艺结构或载入示例'}</div>}
    </div>;
}
export function ProcessSurface(props: Props) { return <ReactFlowProvider><Surface {...props} /></ReactFlowProvider>; }
