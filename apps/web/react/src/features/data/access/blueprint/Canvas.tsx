import { memo, useCallback, useEffect, useId, useMemo, useRef, useState, type MouseEvent, type RefObject } from 'react';
import { Background, Controls, Handle, Position, ReactFlow, ReactFlowProvider, useNodesInitialized, useNodesState, useReactFlow, useUpdateNodeInternals, type Connection, type Edge, type Node, type NodeProps, type OnConnectEnd, type Viewport, type XYPosition } from '@xyflow/react';
import { Button, IconButton, Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger, useToast } from '@w3d/ui';
import type { DataBlueprint, DataBlueprintNode, DataBlueprintSource } from '@w3d/contracts/schemas';
import { Boxes, Check, Ellipsis, Eye, GitBranch, Settings2, Target, Trash2, X } from 'lucide-react';
import { useAppTheme } from '../../../../app/theme';
import { blueprintFields, branchId, branchTree, childPosition, fieldKeyLabel, pathLabel, valueLabel, type BranchLayout, type FieldPath } from './branches';
import { BlueprintContextMenu, CanvasMenu, NodeDetails, NodeMenu, type CanvasActionTarget, type NodeActionTarget } from './NodeActions';
import { ProgramNodeSettings, ProgramNodeView, type ProgramFlowNode } from './ProgramNode';
import { ProgramResultDialog } from './ProgramNodeResult';
import { connectSource, disconnectNode, newProgramNode, nodeKinds, sourcePorts } from './program';
import type { ProgramPreview } from '../../../../api/access-dataset';
import '@xyflow/react/dist/style.css';
import './styles.css';

type FieldNode = Node<{
    path: FieldPath; value: unknown; jsonText: boolean; loaded: boolean; opened: Set<string>; disabled?: boolean;
    toggle: (path: FieldPath, remove: boolean) => void;
    openMenu: (event: MouseEvent, id: string) => void;
    portDragged: RefObject<boolean>;
    datasetOutput: boolean;
    programmable: boolean;
    connectedPorts: string[];
}, 'field'>;

const FieldCard = memo(function FieldCard({ id, data }: Pick<NodeProps<FieldNode>, 'id' | 'data'>) {
    const { value, path, loaded, opened, toggle, openMenu, portDragged, disabled, programmable, connectedPorts, datasetOutput } = data;
    const updateInternals = useUpdateNodeInternals();
    const isArray = Array.isArray(value), container = value !== null && typeof value === 'object';
    const fields = useMemo(() => blueprintFields(value, path), [value, path]);
    const fieldPorts = useMemo(() => new Set(fields.map(field => field.portId)), [fields]);
    useEffect(() => { updateInternals(id); }, [id, fields, opened, connectedPorts, programmable, updateInternals]);
    const last = path.at(-1);
    const title = last === undefined ? '返回结果' : fieldKeyLabel(last);
    return <article className="result-blueprint-card nopan" aria-label={pathLabel(path)}>
        {path.length > 0 && <Handle type="target" position={Position.Left} isConnectable={programmable && !disabled} isConnectableStart={false} />}
        <header className="result-blueprint-drag-handle" title={disabled ? undefined : '拖动节点'}><Boxes size={15} aria-hidden="true" /><strong title={title}>{title}</strong>
            <IconButton className="nodrag result-blueprint-node-menu" size="sm" variant="ghost" label={'节点操作 ' + pathLabel(path)} aria-haspopup="menu"
                onClick={event => openMenu(event, id)}><Ellipsis size={15} /></IconButton>
            {path.length > 0 && <IconButton className="nodrag" size="sm" label={'收起分支 ' + pathLabel(path)} disabled={disabled}
                onClick={() => toggle(path, true)}><X size={14} /></IconButton>}</header>
        <code className="result-blueprint-path" title={pathLabel(path)}>{pathLabel(path)}</code>
        {datasetOutput && <span className="result-blueprint-summary">数据集默认输出</span>}
        {container ? <>
            <span className="result-blueprint-summary">{data.jsonText && 'JSON 文本 · '}{isArray ? '数组' : '对象'} · {fields.length} {isArray ? '项' : '个属性'}</span>
            {fields.map(({ child, portId, label, summary }) => {
                const expanded = opened.has(portId);
                return <div className="result-blueprint-field-row" key={portId}>
                    <button type="button" className="result-blueprint-field nodrag" disabled={disabled}
                        aria-label={(expanded ? '收起 ' : '拆分 ') + pathLabel(child)} aria-expanded={expanded}
                        title={(expanded ? '收起 ' : '拆分 ') + pathLabel(child)} onClick={() => toggle(child, expanded)}>
                        <code>{label}</code><span title={summary}>{summary}</span>
                    </button>
                    <Handle id={portId} type="source" position={Position.Right} className="result-blueprint-port"
                        isConnectable={!disabled && (!expanded || programmable)} isConnectableStart={!disabled && (!expanded || programmable)} isConnectableEnd={false}
                        title={disabled || (expanded && !programmable) ? undefined : '拖出字段或连接节点'} aria-hidden="true"
                        onPointerDown={() => { portDragged.current = false; }}
                        onClick={() => { if (!portDragged.current) toggle(child, expanded); }}>
                        {expanded ? <Check size={14} /> : <GitBranch size={14} />}
                    </Handle>
                </div>;
            })}
        </> : <pre className="result-blueprint-value nowheel nopan" tabIndex={0}>{loaded ? valueLabel(value) : '运行后查看值'}</pre>}
        {/* 字段缺失时，保留已拆分分支的连线。 */}
        {[...new Set([...opened, ...connectedPorts])].filter(portId => !fieldPorts.has(portId)).map(portId =>
            <Handle key={portId} id={portId} type="source" position={Position.Right} className="result-blueprint-port-missing"
                isConnectable={false} isConnectableStart={false} isConnectableEnd={false} />)}
        {programmable && <Handle id="out" type="source" position={Position.Right} isConnectable={!disabled} isConnectableEnd={false} />}
    </article>;
});
const nodeTypes = { field: ({ id, data }: NodeProps<FieldNode>) => <FieldCard id={id} data={data} />, program: ProgramNodeView };
type FlowNode = FieldNode | ProgramFlowNode;
const fitOptions = { padding: 0.18, maxZoom: 1 };
type Props = BranchLayout & { value: unknown; loaded?: boolean; update: (layout: BranchLayout) => void;
    viewport: RefObject<Viewport | undefined>; disabled?: boolean; program?: DataBlueprint;
    changeProgram?: (program: DataBlueprint) => void; createProgram?: (initial?: DataBlueprintNode) => void; preview?: ProgramPreview;
    defaultField?: FieldPath; publishField?: (path: FieldPath) => void; publishProgramNode?: (id: string) => void; activeProgram?: boolean };

function Canvas({ value, loaded = true, paths, positions, update, viewport, disabled, program, changeProgram, createProgram,
    preview, defaultField, publishField, publishProgramNode, activeProgram }: Props) {
    const { theme } = useAppTheme(), flow = useReactFlow<FlowNode, Edge>(), initialized = useNodesInitialized();
    const feedback = useToast();
    const programmable = Boolean(program && changeProgram);
    const canAddNode = !disabled && (program ? programmable && program.nodes.length < 64 : Boolean(createProgram));
    const flowId = useId();
    const [focus, setFocus] = useState<FieldPath>();
    const [context, setContext] = useState<CanvasActionTarget | NodeActionTarget>(), [details, setDetails] = useState<NodeActionTarget>();
    const [editing, setEditing] = useState<string>();
    const [viewing, setViewing] = useState<string>();
    const surface = useRef<HTMLDivElement>(null), portDragged = useRef(false);
    const [initialViewport] = useState(() => viewport.current);
    const branches = useMemo(() => branchTree(value, paths), [value, paths]);
    const defaultFieldId = defaultField && branchId(defaultField);
    const editNode = program?.nodes.find(node => node.id === editing);
    const viewNode = program?.nodes.find(node => node.id === viewing);
    const previewSource = { value, loaded, enabled: Boolean(changeProgram) };
    const menu = context && 'id' in context ? context : undefined;
    const menuNode = menu && branches.find(node => node.id === menu.id);
    const menuProgramNode = menu && program?.nodes.find(node => node.id === menu.id);
    const closeContext = () => setContext(current => current === context ? undefined : current);
    const detailNode = details && branches.find(node => node.id === details.id);
    const openMenu = useCallback((event: MouseEvent, id: string) => {
        event.preventDefault();
        event.stopPropagation();
        if (!(event.currentTarget instanceof HTMLElement)) return;
        const origin = event.currentTarget.querySelector<HTMLElement>('.result-blueprint-node-menu') ?? event.currentTarget;
        const bounds = origin.getBoundingClientRect();
        const point = event.type === 'contextmenu' && (event.clientX || event.clientY)
            ? { x: event.clientX, y: event.clientY } : { x: bounds.left, y: bounds.bottom };
        setContext({ id, origin, ...point });
    }, []);
    useEffect(() => {
        if (!focus || !initialized || !flow.getNode(branchId(focus))?.measured?.width) return;
        const nodes = [focus, focus.slice(0, -1)].map(path => ({ id: branchId(path) }));
        void flow.fitView({ ...fitOptions, nodes });
        setFocus(undefined);
    }, [focus, initialized, flow]);
    const toggle = useCallback((path: FieldPath, remove: boolean, placement?: XYPosition) => {
        if (disabled) return;
        const id = branchId(path);
        if (!remove && branches.some(branch => branch.id === id)) return;
        const next = { ...positions };
        const inBranch = (entry: FieldPath) => path.every((key, i) => entry[i] === key);
        if (remove) {
            for (const branch of branches) {
                if (inBranch(branch.path)) delete next[branch.id];
                else next[branch.id] ??= branch.position;
            }
        } else if (placement) {
            for (const branch of branches) next[branch.id] ??= branch.position;
            next[id] = placement;
        } else {
            const parent = next[branchId(path.slice(0, -1))];
            if (parent) next[id] = childPosition(parent, branches, next);
        }
        update({ paths: remove ? paths.filter(entry => !inBranch(entry)) : [...paths, path], positions: next });
        setFocus(remove || placement ? undefined : path);
    }, [branches, disabled, paths, positions, update]);
    const programEdges = useMemo(() => {
        const fieldIds = new Set(branches.map(branch => branch.id)), ports = new Map<string, string[]>();
        const edges = (program?.nodes ?? []).flatMap(node => sourcePorts(node).flatMap(({ port, source }) => {
            if (source.kind === 'literal') return [];
            if (source.kind === 'node') return [{ id: node.id + ':' + port, source: source.id, sourceHandle: 'out', target: node.id, targetHandle: port }];
            const parent = branchId(source.path.slice(0, -1));
            if (!source.path.length || !fieldIds.has(parent))
                return [{ id: node.id + ':' + port, source: branchId([]), sourceHandle: 'out', target: node.id, targetHandle: port }];
            const sourceHandle = branchId(source.path);
            ports.set(parent, [...(ports.get(parent) ?? []), sourceHandle]);
            return [{ id: node.id + ':' + port, source: parent, sourceHandle, target: node.id, targetHandle: port }];
        }));
        return { edges, ports };
    }, [branches, program?.nodes]);
    const projectedNodes = useMemo<FlowNode[]>(() => [...branches.map((branch): FieldNode => ({ id: branch.id, type: 'field',
        dragHandle: '.result-blueprint-drag-handle', position: positions[branch.id] ?? branch.position,
        data: { path: branch.path, value: branch.value, jsonText: branch.jsonText, loaded, opened: new Set(branch.children.map(child => child.id)),
            disabled, toggle, portDragged, openMenu, programmable, datasetOutput: branch.id === defaultFieldId,
            connectedPorts: programEdges.ports.get(branch.id) ?? [] } })),
    ...(program?.nodes ?? []).map((node): ProgramFlowNode => ({ id: node.id, type: 'program', position: node.position,
        dragHandle: '.result-blueprint-drag-handle', data: { node, disabled, preview, edit: setEditing, inspect: setViewing, selectedOutput: node.id === program?.output } }))],
    [branches, positions, loaded, disabled, toggle, openMenu, programmable, programEdges.ports, program, preview, defaultFieldId]);
    const [nodes, setNodes, onNodesChange] = useNodesState(projectedNodes);
    useEffect(() => {
        setNodes(previous => {
            const byId = new Map(previous.map(node => [node.id, node]));
            // 保留已测量的尺寸，让卡片与端口在同步布局时持续可见。
            return projectedNodes.map(node => {
                const current = byId.get(node.id);
                return current ? {
                    ...node,
                    measured: current.measured,
                    ...(current.dragging && { dragging: true, position: current.position }),
                } : node;
            });
        });
    }, [projectedNodes, setNodes]);
    const edges = useMemo<Edge[]>(() => [...branches.flatMap(parent => parent.children.map(child => ({
        id: 'edge-' + child.id, source: parent.id, sourceHandle: child.id, target: child.id }))), ...programEdges.edges], [branches, programEdges.edges]);
    function patchNode(node: DataBlueprintNode) {
        if (program && !disabled) changeProgram?.({ ...program, nodes: program.nodes.map(item => item.id === node.id ? node : item) });
    }
    function insertNode(node: DataBlueprintNode) {
        if (!program) return;
        const names = new Set(program.nodes.map(item => item.name));
        let name = node.name, sequence = 2;
        while (names.has(name)) name = node.name + ' ' + sequence++;
        changeProgram?.({ ...program, nodes: [...program.nodes, { ...node, name }], output: program.output ?? node.id });
    }
    function addNode(kind: DataBlueprintNode['kind'], position?: XYPosition) {
        if (!canAddNode || !surface.current) return;
        const rect = surface.current.getBoundingClientRect();
        const point = flow.screenToFlowPosition(position ?? { x: rect.right - Math.min(240, rect.width / 2), y: rect.top + 52 });
        if (!position) {
            for (const node of flow.getNodes()) {
                if (Math.abs(node.position.x - point.x) < 260) point.y = Math.max(point.y, node.position.y + (node.measured?.height ?? 150) + 36);
            }
        }
        const next = newProgramNode(kind, point);
        if (program) insertNode(next);
        else createProgram?.(next);
    }
    function removeProgramNode(id: string) {
        if (!program || disabled || !changeProgram) return;
        changeProgram({ ...program, output: program.output === id ? undefined : program.output,
            nodes: program.nodes.filter(node => node.id !== id).map(node => disconnectNode(node, id)) });
        setEditing(undefined);
    }
    function connect(connection: Connection) {
        if (!program || disabled) return;
        const from = flow.getNode(connection.source), to = flow.getNode(connection.target);
        if (!from || !to) return;
        const source: DataBlueprintSource = from.type === 'program' ? { kind: 'node', id: from.id } : {
            kind: 'field', path: connection.sourceHandle === 'out' ? from.data.path
                : JSON.parse(decodeURIComponent(connection.sourceHandle!)) as FieldPath,
        };
        if (to.type === 'program') {
            const next = connectSource(program, to.data.node, connection.targetHandle ?? '', source);
            if (next) patchNode(next); else feedback.warning('该端口无法接入此来源');
            return;
        }
        if (program.nodes.length >= 64) return;
        const initial = newProgramNode('collect', { x: to.position.x + 326, y: to.position.y });
        for (const node of flow.getNodes()) {
            if (Math.abs(node.position.x - initial.position.x) < 260)
                initial.position.y = Math.max(initial.position.y, node.position.y + (node.measured?.height ?? 150) + 36);
        }
        const first = connectSource(program, initial, 'add', { kind: 'field', path: to.data.path })!;
        const next = connectSource(program, first, 'add', source);
        if (next) insertNode(next);
    }
    const finishConnection: OnConnectEnd = (event, connection) => {
        portDragged.current = true;
        const handleId = connection.fromHandle?.id;
        const pointer = 'changedTouches' in event ? event.changedTouches[0] : event;
        if (!handleId || handleId === 'out' || !pointer) return;
        const { clientX, clientY } = pointer;
        const pane = document.elementFromPoint(clientX, clientY);
        if (!pane?.matches('.react-flow__pane') || !surface.current?.contains(pane)) return;
        const path = JSON.parse(decodeURIComponent(handleId)) as FieldPath;
        toggle(path, false, flow.screenToFlowPosition({ x: clientX, y: clientY }));
    };
    const addOptions = (position?: XYPosition) => Object.entries(nodeKinds).map(([kind, label]) =>
        <MenuItem key={kind} onSelect={() => addNode(kind as DataBlueprintNode['kind'], position)}>{label}</MenuItem>);
    return <>
        {programmable && <div className="result-blueprint-program-actions">
            <Menu><MenuTrigger asChild><Button size="sm" disabled={!canAddNode}>添加节点</Button></MenuTrigger>
                <MenuContent aria-label="添加节点">{addOptions()}</MenuContent></Menu>
        </div>}
        <div className="result-blueprint" ref={surface} tabIndex={0} role="region" aria-label="数据蓝图工作区" onKeyDown={event => {
            if (event.currentTarget !== event.target || (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10'))) return;
            event.preventDefault();
            const bounds = event.currentTarget.getBoundingClientRect();
            setContext({ x: bounds.left + 24, y: bounds.top + 24, origin: event.currentTarget });
        }}>
        <ReactFlow<FlowNode, Edge> id={flowId} aria-label="数据蓝图画布" nodes={nodes} onNodesChange={onNodesChange}
            edges={edges} nodeTypes={nodeTypes} nodesDraggable={!disabled} nodesConnectable={!disabled} elementsSelectable={false} nodesFocusable={false} edgesFocusable={false}
            connectOnClick={false} connectionDragThreshold={5} onConnectEnd={finishConnection} onConnect={connect}
            onNodeContextMenu={(event, node) => openMenu(event, node.id)}
            onPaneContextMenu={event => {
                event.preventDefault();
                setContext({ x: event.clientX, y: event.clientY, origin: surface.current ?? undefined });
            }}
            panOnDrag={[0, 1]} onMoveEnd={(_, next) => { viewport.current = next; }}
            onNodeDragStop={(_, moved) => {
                if (disabled) return;
                if (moved.type === 'program') { patchNode({ ...moved.data.node, position: moved.position }); return; }
                const next = Object.fromEntries(nodes.filter(node => node.type === 'field').map(node => [node.id, node.id === moved.id ? moved.position : node.position]));
                update({ paths, positions: next });
            }}
            deleteKeyCode={null} colorMode={theme === 'light' ? 'light' : 'dark'} fitView={!initialViewport} defaultViewport={initialViewport}
            fitViewOptions={fitOptions} minZoom={0.15} maxZoom={2}
            ariaLabelConfig={{ 'controls.zoomIn.ariaLabel': '放大蓝图', 'controls.zoomOut.ariaLabel': '缩小蓝图', 'controls.fitView.ariaLabel': '适配蓝图' }}>
            <Background gap={20} size={1} /><Controls showInteractive={false} position="bottom-left" />
        </ReactFlow>
        {menu && menuNode && <NodeMenu target={menu} path={menuNode.path} disabled={disabled} close={closeContext}
            inspect={() => setDetails(menu)} remove={() => toggle(menuNode.path, true)} published={menu.id === defaultFieldId}
            publish={publishField ? () => publishField(menuNode.path) : undefined} />}
        {menu && menuProgramNode && program && <BlueprintContextMenu target={menu} label="节点操作" close={closeContext}>
            <MenuItem onSelect={() => { menu.origin.focus({ preventScroll: true }); setViewing(menu.id); }}>
                <Eye size={15} />{menuProgramNode.kind === 'collect' ? '查看汇总结果' : '查看节点结果'}
            </MenuItem>
            <MenuItem onSelect={() => { menu.origin.focus({ preventScroll: true }); setEditing(menu.id); }}><Settings2 size={15} />配置节点</MenuItem>
            <MenuItem disabled={disabled || !changeProgram || menu.id === program.output}
                onSelect={() => changeProgram?.({ ...program, output: menu.id })}><Target size={15} />设为蓝图输出</MenuItem>
            {publishProgramNode && <MenuItem disabled={disabled || (activeProgram && menu.id === program.output)}
                onSelect={() => publishProgramNode(menu.id)}><Target size={15} />设为数据集输出</MenuItem>}
            <MenuSeparator />
            <MenuItem danger disabled={disabled || !changeProgram} onSelect={() => removeProgramNode(menu.id)}><Trash2 size={15} />删除节点</MenuItem>
        </BlueprintContextMenu>}
        {details && detailNode && <NodeDetails target={details} path={detailNode.path} value={detailNode.value} loaded={loaded}
            jsonText={detailNode.jsonText} close={() => setDetails(undefined)} />}
        {context && !menu && <CanvasMenu key={context.x + ':' + context.y} target={context} showAdd={Boolean(program || createProgram)}
            canAdd={canAddNode} choices={addOptions(context)} create={createProgram && !disabled ? () => createProgram() : undefined}
            fit={() => { void flow.fitView(fitOptions); }} close={closeContext} />}
        {program && editNode && <ProgramNodeSettings key={editNode.id} node={editNode} program={program} preview={preview}
            source={previewSource} disabled={disabled} close={() => setEditing(undefined)} apply={patchNode} remove={() => removeProgramNode(editNode.id)} />}
        {program && viewNode && <ProgramResultDialog node={viewNode} program={program} cached={preview}
            source={previewSource} close={() => setViewing(undefined)} />}
    </div></>;
}

export function ResultBlueprint(props: Props) {
    return <ReactFlowProvider><Canvas {...props} /></ReactFlowProvider>;
}
