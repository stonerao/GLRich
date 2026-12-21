import { useEffect, useRef, useState, type Dispatch, type SetStateAction, type MouseEvent } from 'react';
import { Button, Menu, MenuContent, MenuItem, MenuTrigger, Select } from '@w3d/ui';
import { availableVariables, type AvailableVariable, type W3DComponent, type W3DProject } from '../../core/index.js';
import { createEventNode, eventNodeLabel, isDetachedEventEntry, nodeLabels, type EventGraph, type EventNode } from './graph.js';
import { arrangeEventGraph, connectEventNodes, eventEdgePath, eventNodeSize, removeEventNode } from './graphEditing.js';
import { changeTriggerType, eventChoices } from './eventChoices.js';
import type { W3DRuntime } from '../../runtime/scene.js';
import { useEventModel } from './modelState.js';
import { targetRows } from './targetTree.js';
import { eventNodeSummary } from './nodeSummary.js';

interface Selection { kind: 'node' | 'edge'; id: string }
interface Props {
    graph: EventGraph;
    setGraph: Dispatch<SetStateAction<EventGraph>>;
    component: W3DComponent;
    project: W3DProject;
    variables?: AvailableVariable[];
    runtime: W3DRuntime | null;
    selection: Selection | null;
    onSelect(selection: Selection | null): void;
}

const paletteTypes = ['trigger', 'condition', 'method', 'variable', 'code'];
const paletteFormat = 'application/x-w3d-event-node';

export function EventGraphCanvas({ graph, setGraph, component, project, variables, runtime, selection, onSelect }: Props) {
    const model = useEventModel(component, runtime);
    const targets = targetRows(model.data.nodes, null, '');
    const canvas = useRef<HTMLDivElement>(null);
    const drag = useRef<{ id: string; x: number; y: number; startX: number; startY: number } | null>(null);
    const moved = useRef(false);
    const palette = useRef<{ type: string; eventType: string } | null>(null);
    const [connection, setConnection] = useState<{ id: string; mode: 'pointer' | 'click'; x: number; y: number } | null>(null);
    const [menu, setMenu] = useState<(Selection & { x: number; y: number }) | null>(null);
    useEffect(() => {
        if (connection && !graph.nodes.some(node => node.id === connection.id)) setConnection(null);
        if (drag.current && !graph.nodes.some(node => node.id === drag.current?.id)) drag.current = null;
    }, [graph.nodes, connection]);
    const options = eventChoices(component.type);
    const [paletteEvent, setPaletteEvent] = useState(options[0]?.value || '');
    const label = (node: EventNode) => node.type === 'trigger'
        ? options.find(option => option.value === node.data.eventType)?.label || eventNodeLabel(node)
        : eventNodeLabel(node);
    const point = (event: { clientX: number; clientY: number }) => {
        const rect = canvas.current!.getBoundingClientRect();
        return { x: event.clientX - rect.left, y: event.clientY - rect.top };
    };
    const choose = (node: EventNode) => {
        if (connection) setGraph(current => connectEventNodes(current, connection.id, node.id));
        setConnection(null);
        onSelect({ kind: 'node', id: node.id });
        setMenu(null);
    };
    const add = (type: string, eventType: string, position?: { x: number; y: number }) => {
        const node = createEventNode(type, graph.nodes.length - 1);
        if (type === 'trigger') {
            node.data = changeTriggerType(node.data, eventType, component.type);
            node.x = 300;
            node.y = 70 + graph.nodes.filter(item => item.type === 'trigger').length * 130;
        }
        if (type === 'variable') node.data.variableName = (variables ?? availableVariables(project))[0]?.name || '';
        if (position) Object.assign(node, { x: Math.max(0, position.x - eventNodeSize.width / 2), y: Math.max(0, position.y - eventNodeSize.height / 2) });
        setGraph(current => {
            const next = { ...current, nodes: [...current.nodes, node] };
            return type === 'trigger' && !position ? connectEventNodes(next, 'component_root', node.id) : next;
        });
        onSelect({ kind: 'node', id: node.id });
    };
    const openMenu = (event: MouseEvent, target: Selection) => {
        event.preventDefault(); event.stopPropagation();
        onSelect(target);
        setConnection(null);
        setMenu({ ...target, ...point(event) });
    };
    const remove = (target: Selection) => {
        setGraph(current => target.kind === 'node' ? removeEventNode(current, target.id) : { ...current, edges: current.edges.filter(edge => edge.id !== target.id) });
        if (connection?.id === target.id) setConnection(null);
        onSelect(null);
        setMenu(null);
        canvas.current?.focus({ preventScroll: true });
    };
    const source = graph.nodes.find(node => node.id === connection?.id);
    return <main className="w3dr-event-main">
        <div className="w3dr-event-toolbar">
            <Select label="待添加事件类型" value={paletteEvent} options={options} onValueChange={setPaletteEvent} />
            {paletteTypes.map(type => <Button key={type} size="sm" draggable
                onDragStart={event => {
                    palette.current = { type, eventType: paletteEvent };
                    event.dataTransfer.setData(paletteFormat, JSON.stringify(palette.current));
                    event.dataTransfer.effectAllowed = 'copy';
                }}
                onDragEnd={() => { palette.current = null; }}
                onClick={() => add(type, paletteEvent)}>{'添加' + nodeLabels[type]}</Button>)}
            <Button size="sm" onClick={() => setGraph(arrangeEventGraph)}>自动排列</Button>
            {connection && <Button size="sm" onClick={() => setConnection(null)}>取消连线</Button>}
        </div>
        <div className="w3dr-event-scroll">
            <div ref={canvas} className="w3dr-event-canvas" tabIndex={-1} aria-label="事件图画布"
                style={{ width: Math.max(1100, ...graph.nodes.map(node => node.x + eventNodeSize.width + 40)), height: Math.max(650, ...graph.nodes.map(node => node.y + eventNodeSize.height + 40)) }}
                onDragOver={event => { if (palette.current || event.dataTransfer.types.includes(paletteFormat)) { event.preventDefault(); event.dataTransfer.dropEffect = 'copy'; } }}
                onDrop={event => {
                    event.preventDefault(); event.stopPropagation();
                    let payload = palette.current;
                    try {
                        const raw = event.dataTransfer.getData(paletteFormat);
                        if (raw) payload = JSON.parse(raw);
                    } catch { /* 浏览器未提供可读拖放数据时沿用当前拖动项。 */ }
                    palette.current = null;
                    if (payload && paletteTypes.includes(payload.type)) add(payload.type, payload.eventType, point(event));
                }}
                onClick={event => { if (event.target === event.currentTarget) { onSelect(null); setConnection(null); setMenu(null); } }}
                onContextMenu={event => { event.preventDefault(); setMenu(null); }}
                onPointerMove={event => {
                    if (connection) setConnection({ ...connection, ...point(event) });
                }}
                onPointerUp={event => {
                    if (connection?.mode !== 'pointer') return;
                    const input = document.elementFromPoint(event.clientX, event.clientY)?.closest('[data-event-input]');
                    const target = input?.getAttribute('data-event-input');
                    if (target) setGraph(current => connectEventNodes(current, connection.id, target));
                    setConnection(null);
                }}
                onPointerCancel={() => setConnection(null)}
                onKeyDown={event => {
                    if (event.key === 'Escape' && connection) { event.preventDefault(); setConnection(null); }
                }}>
                <svg className="w3dr-event-edges" aria-label="事件连线">
                    {graph.edges.map(edge => {
                        const from = graph.nodes.find(node => node.id === edge.source), to = graph.nodes.find(node => node.id === edge.target);
                        if (!from || !to) return null;
                        const name = `${label(from)} → ${label(to)}`;
                        const path = eventEdgePath({ x: from.x + eventNodeSize.width, y: from.y + eventNodeSize.height / 2 }, { x: to.x, y: to.y + eventNodeSize.height / 2 });
                        return <g key={edge.id} className={selection?.kind === 'edge' && selection.id === edge.id ? 'is-selected' : ''}>
                            <path d={path} className="w3dr-event-edge-line" />
                            <path d={path} className="w3dr-event-edge-hit" role="button" tabIndex={0} aria-label={name}
                                aria-pressed={selection?.kind === 'edge' && selection.id === edge.id}
                                onClick={() => { onSelect({ kind: 'edge', id: edge.id }); setConnection(null); }}
                                onContextMenu={event => openMenu(event, { kind: 'edge', id: edge.id })}
                                onKeyDown={event => {
                                    if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onSelect({ kind: 'edge', id: edge.id }); }
                                    if (event.key === 'Delete' || event.key === 'Backspace') { event.preventDefault(); remove({ kind: 'edge', id: edge.id }); }
                                }} />
                        </g>;
                    })}
                    {source && connection && <path className="w3dr-event-edge-preview" d={eventEdgePath({ x: source.x + eventNodeSize.width, y: source.y + eventNodeSize.height / 2 }, connection)} />}
                </svg>
                {graph.nodes.map(node => <div key={node.id} data-event-node={node.id}
                    className={'w3dr-event-node' + (selection?.kind === 'node' && selection.id === node.id ? ' is-selected' : '')}
                    style={{ left: node.x, top: node.y, width: eventNodeSize.width, height: eventNodeSize.height }}
                    onClick={() => { if (!moved.current) choose(node); moved.current = false; }}
                    onContextMenu={event => { if (node.type !== 'root') openMenu(event, { kind: 'node', id: node.id }); }}
                    onPointerDown={event => {
                        if (event.button !== 0 || connection) return;
                        onSelect({ kind: 'node', id: node.id });
                        event.currentTarget.setPointerCapture(event.pointerId);
                        const start = point(event);
                        drag.current = { id: node.id, x: node.x, y: node.y, startX: start.x, startY: start.y };
                        moved.current = false;
                    }}
                    onPointerMove={event => {
                        const start = drag.current;
                        if (!start || start.id !== node.id) return;
                        const current = point(event), dx = current.x - start.startX, dy = current.y - start.startY;
                        if (Math.abs(dx) + Math.abs(dy) > 3) moved.current = true;
                        setGraph(value => ({ ...value, nodes: value.nodes.map(item => item.id === node.id ? { ...item, x: Math.max(0, start.x + dx), y: Math.max(0, start.y + dy) } : item) }));
                    }}
                    onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }} onLostPointerCapture={() => { drag.current = null; }}>
                    {node.type !== 'root' && <button className="w3dr-event-port is-input" data-event-input={node.id} aria-label={'连接到 ' + label(node)}
                        onPointerDown={event => event.stopPropagation()} onClick={event => { event.stopPropagation(); choose(node); }} />}
                    <button className="w3dr-event-node-title" title={label(node)} onKeyDown={event => {
                        if (node.type !== 'root' && (event.key === 'Delete' || event.key === 'Backspace')) { event.preventDefault(); remove({ kind: 'node', id: node.id }); }
                    }}>{label(node)}</button>
                    <span className="w3dr-event-node-summary" title={eventNodeSummary(node, component, project, targets)}>{eventNodeSummary(node, component, project, targets)}{isDetachedEventEntry(graph, node.id) ? ' · 入口已移除' : node.type === 'trigger' && node.data.enabled === false ? ' · 停用' : ''}</span>
                    <Button size="sm" onPointerDown={event => event.stopPropagation()} onClick={event => {
                        event.stopPropagation(); onSelect({ kind: 'node', id: node.id });
                        setConnection({ id: node.id, mode: 'click', x: node.x + eventNodeSize.width + 50, y: node.y + eventNodeSize.height / 2 });
                    }}>连接到…</Button>
                    <button className="w3dr-event-port is-output" aria-label={'从 ' + label(node) + ' 连线'}
                        onPointerDown={event => {
                            if (event.button !== 0) return;
                            event.stopPropagation();
                            canvas.current!.setPointerCapture(event.pointerId);
                            onSelect({ kind: 'node', id: node.id });
                            setConnection({ id: node.id, mode: 'pointer', ...point(event) });
                        }}
                        onClick={event => {
                            event.stopPropagation();
                            if (event.detail === 0) setConnection({ id: node.id, mode: 'click', x: node.x + eventNodeSize.width + 50, y: node.y + eventNodeSize.height / 2 });
                        }} />
                </div>)}
                <Menu open={Boolean(menu)} modal={false} onOpenChange={open => { if (!open) setMenu(null); }}>
                    <MenuTrigger asChild><button className="w3dr-event-menu-anchor" aria-label="图操作菜单" tabIndex={-1} style={{ left: menu?.x || 0, top: menu?.y || 0 }} /></MenuTrigger>
                    <MenuContent align="start" onCloseAutoFocus={event => { event.preventDefault(); canvas.current?.focus({ preventScroll: true }); }}>
                        <MenuItem danger onSelect={() => { if (menu) remove(menu); }}>{menu?.kind === 'edge' ? '删除连线' : '删除节点'}</MenuItem>
                    </MenuContent>
                </Menu>
            </div>
        </div>
    </main>;
}
