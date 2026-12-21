import { useEffect, useRef, useState, type DragEvent } from 'react';
import {
    applyEdgeChanges,
    applyNodeChanges,
    Background,
    Handle,
    Position,
    ReactFlow,
    ReactFlowProvider,
    useReactFlow,
    type Connection,
    type Edge,
    type Node,
    type NodeProps,
    type Viewport
} from '@xyflow/react';
import { Button } from '@w3d/ui';
import { useAppTheme } from '../../app/theme';
import '@xyflow/react/dist/style.css';
import './styles.css';

export interface CardData extends Record<string, unknown> {
    label: string;
    detail: string;
    badge: string;
    output?: boolean;
    inputs: { id: string; label: string }[];
    outputs: { id: string; label: string }[];
}
export type CardNode = Node<CardData, 'mogl'>;
export interface FlowMenuTarget {
    nodeId?: string;
    edgeId?: string;
    x: number;
    y: number;
    position: { x: number; y: number };
    source?: Pick<Connection, 'source' | 'sourceHandle'>;
    input?: Pick<Connection, 'target' | 'targetHandle'>;
    fitView(): void;
}
function Card({ data, selected, isConnectable }: NodeProps<CardNode>) {
    return (
        <div className="mogl-flow-card" data-selected={selected} data-output={data.output}>
            <div className="mogl-flow-card-title">
                <span>{data.badge}</span>
                <strong>{data.label}</strong>
                {data.output && <small>输出</small>}
            </div>
            <p>{data.detail}</p>
            {data.inputs.map((port, index) => (
                <div
                    className="mogl-flow-port mogl-flow-port--input"
                    key={'in:' + port.id}
                    style={{ top: 72 + index * 22 }}
                >
                    <Handle type="target" position={Position.Left} id={port.id} isConnectable={isConnectable} />
                    <span>{port.label}</span>
                </div>
            ))}
            {data.outputs.map((port, index) => (
                <div
                    className="mogl-flow-port mogl-flow-port--output"
                    key={'out:' + port.id}
                    style={{ top: 72 + index * 22 }}
                >
                    <Handle type="source" position={Position.Right} id={port.id} isConnectable={isConnectable} />
                    <span>{port.label}</span>
                </div>
            ))}
            <div style={{ height: Math.max(data.inputs.length, data.outputs.length) * 22 }} />
        </div>
    );
}
const nodeTypes = { mogl: Card };
interface SurfaceProps {
    nodes: CardNode[];
    edges: Edge[];
    disabled?: boolean;
    viewport?: Viewport;
    selected: string[];
    onSelection: (ids: string[]) => void;
    onPositions: (positions: Record<string, { x: number; y: number }>) => void;
    onViewport: (viewport: Viewport) => void;
    onConnect?: (connection: Connection) => void;
    canConnect?: (connection: Connection | Edge, replacing?: Edge) => boolean;
    onReconnect?: (edge: Edge, connection: Connection) => void;
    onDeleteElements?: (nodes: string[], edges: string[]) => void;
    label?: string;
    onEdgeSelection?: (id: string | null) => void;
    onDropNode?: (event: DragEvent<HTMLDivElement>, position: { x: number; y: number }) => void;
    onMenu?: (target: FlowMenuTarget) => void;
    onQuickAdd?: (target: FlowMenuTarget) => void;
}
function Toolbar({ disabled, changed }: { disabled?: boolean; changed: (viewport: Viewport) => void }) {
    const flow = useReactFlow();
    const move = async (action: () => Promise<boolean>) => {
        await action();
        if (!disabled) changed(flow.getViewport());
    };
    return (
        <div className="mogl-flow-controls">
            <Button
                size="sm"
                aria-label="放大流程图"
                onClick={() => {
                    void move(() => flow.zoomIn());
                }}
            >
                ＋
            </Button>
            <Button
                size="sm"
                aria-label="缩小流程图"
                onClick={() => {
                    void move(() => flow.zoomOut());
                }}
            >
                −
            </Button>
            <Button
                size="sm"
                onClick={() => {
                    void move(() => flow.zoomTo(1));
                }}
            >
                100%
            </Button>
            <Button
                size="sm"
                onClick={() => {
                    void move(() => flow.fitView({ padding: 0.15 }));
                }}
            >
                适配流程图
            </Button>
        </div>
    );
}
function ControlledSurface(props: SurfaceProps) {
    const flow = useReactFlow<CardNode, Edge>();
    const { theme } = useAppTheme(),
        [nodes, setNodes] = useState(props.nodes),
        [edges, setEdges] = useState(props.edges),
        currentNodes = useRef(nodes),
        currentEdges = useRef(edges),
        reconnecting = useRef<Edge | undefined>(undefined),
        connecting = useRef<Pick<FlowMenuTarget, 'source' | 'input'> | null>(null);
    const menuPosition = (x: number, y: number) => ({
        x,
        y,
        position: flow.screenToFlowPosition({ x, y }),
        fitView: () => { void flow.fitView({ padding: 0.15 }); }
    });
    currentNodes.current = nodes;
    currentEdges.current = edges;
    useEffect(() => {
        setNodes((previous) =>
            props.nodes.map((node) => ({
                ...node,
                selected: props.selected.includes(node.id),
                measured: previous.find((item) => item.id === node.id)?.measured
            }))
        );
    }, [props.nodes, props.selected]);
    useEffect(() => {
        setEdges((previous) =>
            props.edges.map((edge) => ({ ...edge, selected: previous.find((item) => item.id === edge.id)?.selected }))
        );
    }, [props.edges]);
    return (
        <div
            className="mogl-flow-surface"
            onDragOver={
                props.onDropNode && !props.disabled
                    ? (event) => {
                          event.preventDefault();
                          event.dataTransfer.dropEffect = 'move';
                      }
                    : undefined
            }
            onDrop={
                props.onDropNode && !props.disabled
                    ? (event) => {
                          event.preventDefault();
                          props.onDropNode!(event, flow.screenToFlowPosition({ x: event.clientX, y: event.clientY }));
                      }
                    : undefined
            }
        >
            <ReactFlow<CardNode, Edge>
                aria-label={props.label || '流程图画布'}
                nodes={nodes}
                edges={edges}
                nodeTypes={nodeTypes}
                colorMode={theme === 'light' ? 'light' : 'dark'}
                nodesDraggable={!props.disabled}
                nodesConnectable={!props.disabled && Boolean(props.onConnect)}
                edgesReconnectable={!props.disabled && Boolean(props.onReconnect)}
                deleteKeyCode={props.disabled || !props.onDeleteElements ? null : ['Backspace', 'Delete']}
                minZoom={0.2}
                maxZoom={2}
                snapToGrid
                snapGrid={[20, 20]}
                defaultViewport={props.viewport}
                fitView={!props.viewport}
                onNodesChange={(changes) => {
                    const next = applyNodeChanges(changes, currentNodes.current);
                    currentNodes.current = next;
                    setNodes(next);
                    if (changes.some((change) => change.type === 'select'))
                        props.onSelection(next.filter((node) => node.selected).map((node) => node.id));
                    if (!props.disabled) {
                        const positions = Object.fromEntries(
                            changes.flatMap((change) =>
                                change.type === 'position' && change.position && !change.dragging
                                    ? [[change.id, change.position]]
                                    : []
                            )
                        );
                        if (Object.keys(positions).length) props.onPositions(positions);
                    }
                }}
                onEdgesChange={(changes) => {
                    const next = applyEdgeChanges(changes, currentEdges.current);
                    currentEdges.current = next;
                    setEdges(next);
                }}
                onDelete={({ nodes, edges }) => {
                    if (!props.disabled)
                        props.onDeleteElements?.(
                            nodes.map((node) => node.id),
                            edges.map((edge) => edge.id)
                        );
                }}
                onNodeDragStop={(_, _node, selected) => {
                    if (!props.disabled)
                        props.onPositions(Object.fromEntries(selected.map((node) => [node.id, node.position])));
                }}
                onNodeClick={(_, node) => {
                    if (!props.selected.includes(node.id)) props.onSelection([node.id]);
                    props.onEdgeSelection?.(null);
                }}
                onEdgeClick={(_, edge) => {
                    if (props.onEdgeSelection) {
                        props.onSelection([]);
                        props.onEdgeSelection(edge.id);
                    }
                }}
                onPaneClick={() => {
                    props.onSelection([]);
                    props.onEdgeSelection?.(null);
                }}
                onNodeContextMenu={(event, node) => {
                    if (props.onMenu) {
                        event.preventDefault();
                        props.onMenu({ ...menuPosition(event.clientX, event.clientY), nodeId: node.id });
                    }
                }}
                onEdgeContextMenu={(event, edge) => {
                    if (props.onMenu) {
                        event.preventDefault();
                        props.onMenu({ ...menuPosition(event.clientX, event.clientY), edgeId: edge.id });
                    }
                }}
                onPaneContextMenu={(event) => {
                    if (props.onMenu) {
                        event.preventDefault();
                        props.onMenu(menuPosition(event.clientX, event.clientY));
                    }
                }}
                onConnectStart={(_, target) => {
                    connecting.current = null;
                    if (props.disabled || reconnecting.current || !target.nodeId) return;
                    connecting.current = target.handleType === 'source'
                        ? { source: { source: target.nodeId, sourceHandle: target.handleId } }
                        : { input: { target: target.nodeId, targetHandle: target.handleId } };
                }}
                onConnect={(connection) => {
                    connecting.current = null;
                    if (!props.disabled) props.onConnect?.(connection);
                }}
                onConnectEnd={(event) => {
                    const connection = connecting.current;
                    connecting.current = null;
                    if (props.disabled || !connection || !(event.target instanceof Element) || !event.target.closest('.react-flow__pane')) return;
                    const point = 'changedTouches' in event ? event.changedTouches[0] : event;
                    if (point) props.onQuickAdd?.({ ...menuPosition(point.clientX, point.clientY), ...connection });
                }}
                isValidConnection={(connection) => props.canConnect?.(connection, reconnecting.current) ?? true}
                onReconnect={props.disabled ? undefined : props.onReconnect}
                onReconnectStart={(_, edge) => {
                    connecting.current = null;
                    reconnecting.current = edge;
                }}
                onReconnectEnd={() => {
                    reconnecting.current = undefined;
                }}
                onMoveEnd={(event, viewport) => {
                    if (event && !props.disabled) props.onViewport(viewport);
                }}
                ariaLabelConfig={{
                    'node.a11yDescription.default': '按方向键移动节点，Shift 加速；按 Enter 选择。',
                    'node.a11yDescription.ariaLiveMessage': ({ direction }) =>
                        '已向' +
                        ({ left: '左', right: '右', up: '上', down: '下' }[direction] || direction) +
                        '移动所选节点',
                    'controls.zoomIn.ariaLabel': '放大流程图',
                    'controls.zoomOut.ariaLabel': '缩小流程图'
                }}
            >
                <Background gap={20} size={1} />
                <Toolbar disabled={props.disabled} changed={props.onViewport} />
            </ReactFlow>
        </div>
    );
}
export function FlowSurface(props: SurfaceProps) {
    return (
        <ReactFlowProvider>
            <ControlledSurface {...props} />
        </ReactFlowProvider>
    );
}
