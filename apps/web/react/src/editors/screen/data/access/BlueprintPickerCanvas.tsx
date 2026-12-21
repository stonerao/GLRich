import { memo, useId, useMemo } from 'react';
import { Background, Controls, Handle, Position, ReactFlow, type Edge, type Node, type NodeProps } from '@xyflow/react';
import type { DataBlueprintOutput, DataBlueprintOutputCatalog } from '@w3d/contracts/schemas';
import { Boxes, Check, GitBranch, Workflow } from 'lucide-react';
import { useAppTheme } from '../../../../app/theme';
import { blueprintFields, branchId, branchTree, fieldKeyLabel, pathLabel, valueLabel } from '../../../../features/data/access/blueprint/branches';
import { nodeKinds } from '../../../../features/data/access/blueprint/program';
import '@xyflow/react/dist/style.css';
import '../../../../features/data/access/blueprint/styles.css';

type CatalogProgram = DataBlueprintOutputCatalog['programs'][number];
type Card = Node<{
    title: string;
    detail: string;
    field?: {
        rows: { id: string; label: string; expanded: boolean; summary: string }[];
        container?: string;
        value?: string;
    };
    root?: boolean;
    isDefault?: boolean;
    selected: boolean;
    select: () => void;
}, 'blueprintOutput'>;

const OutputCard = memo(function OutputCard({ data }: NodeProps<Card>) {
    const Icon = data.field ? Boxes : Workflow;
    return <article className="result-blueprint-card blueprint-picker-card" data-selected={data.selected || undefined}>
        {!data.root && <Handle type="target" position={Position.Left} isConnectable={false} />}
        <header><Icon size={15} aria-hidden="true" /><strong title={data.title}>{data.title}</strong>
            {data.selected && <Check size={15} aria-hidden="true" />}
        </header>
        {data.field ? <code title={data.detail} className="result-blueprint-path">{data.detail}</code>
            : <span className="result-blueprint-summary">{data.detail}</span>}
        {data.isDefault && <span className="result-blueprint-summary">蓝图默认输出</span>}
        {data.field?.container && <span className="result-blueprint-summary">{data.field.container}</span>}
        {data.field?.rows.map(field => <div className="result-blueprint-field-row" key={field.id}>
            <div className="result-blueprint-field" data-expanded={field.expanded || undefined}>
                <code title={field.label}>{field.label}</code>
                {field.summary && <span title={field.summary}>{field.summary}</span>}
            </div>
            <Handle id={field.id} type="source" position={Position.Right} className="result-blueprint-port" isConnectable={false}>
                {field.expanded ? <Check size={14} aria-hidden="true" /> : <GitBranch size={14} aria-hidden="true" />}
            </Handle>
        </div>)}
        {data.field?.value !== undefined && <pre className="result-blueprint-value">{data.field.value}</pre>}
        <Handle id="out" type="source" position={Position.Right} isConnectable={false} />
        <button type="button" className="blueprint-picker-card-action nodrag nopan"
            aria-label={'选择 ' + (data.field ? data.detail : data.title)} aria-pressed={data.selected} onClick={data.select} />
    </article>;
});
const nodeTypes = { blueprintOutput: OutputCard };

export function BlueprintPickerCanvas({ catalog, program, sample, selection, choose }: {
    catalog: DataBlueprintOutputCatalog; program?: CatalogProgram; selection?: DataBlueprintOutput;
    sample?: { value: unknown };
    choose: (output: DataBlueprintOutput) => void;
}) {
    const { theme } = useAppTheme();
    const flowId = useId();
    const { nodes, edges } = useMemo(() => {
        const branches = branchTree(sample?.value, catalog.fields);
        const selectable = selection?.kind === 'field' ? branchId(selection.path) : undefined;
        const selectedNode = selection?.kind === 'program' && selection.programId === program?.id
            ? selection.nodeId ?? program?.output : undefined;
        const nodes: Card[] = branches.map(branch => {
            const { value, path } = branch;
            const last = path.at(-1), expanded = new Set(branch.children.map(child => child.id));
            const rows = blueprintFields(value, path).map(field => ({
                id: field.portId, label: field.label, summary: field.summary, expanded: expanded.delete(field.portId),
            }));
            const count = rows.length;
            for (const child of branch.children) {
                if (expanded.has(child.id)) rows.push({ id: child.id, label: fieldKeyLabel(child.path.at(-1)!),
                    summary: sample ? '字段缺失' : '', expanded: true });
            }
            const container = value !== null && typeof value === 'object';
            const summary = Array.isArray(value) ? '数组 · ' + count + ' 项' : '对象 · ' + count + ' 个属性';
            return {
                id: branch.id, type: 'blueprintOutput', position: catalog.fieldPositions[branch.id] ?? branch.position,
                data: { title: last === undefined ? '返回结果' : fieldKeyLabel(last), detail: pathLabel(path), root: last === undefined,
                    field: { rows, container: container ? (branch.jsonText ? 'JSON 文本 · ' : '') + summary : undefined,
                        value: sample && !container ? valueLabel(value) : undefined },
                    selected: branch.id === selectable, select: () => choose({ kind: 'field', path }) },
            };
        });
        const fieldNodes = new Map(nodes.map(node => [node.id, node]));
        const edges: Edge[] = branches.flatMap(branch => branch.children.map(child => ({
            id: 'field:' + child.id, source: branch.id, sourceHandle: child.id, target: child.id,
        })));
        if (program) {
            for (const node of program.nodes) {
                nodes.push({ id: node.id, type: 'blueprintOutput', position: node.position, data: {
                    title: node.name, detail: nodeKinds[node.kind], isDefault: node.id === program.output,
                    selected: node.id === selectedNode, select: () => choose({ kind: 'program', programId: program.id, nodeId: node.id }),
                } });
                node.sources.forEach((source, index) => {
                    const parent = source.kind === 'field' && source.path.length ? fieldNodes.get(branchId(source.path.slice(0, -1))) : undefined;
                    const port = source.kind === 'field' ? branchId(source.path) : undefined;
                    edges.push({ id: node.id + ':' + index, source: source.kind === 'node' ? source.id : parent?.id ?? branchId([]),
                        sourceHandle: parent?.data.field?.rows.some(field => field.id === port) ? port : 'out', target: node.id });
                });
            }
        }
        return { nodes, edges };
    }, [catalog, program, sample, selection, choose]);
    return <div className="result-blueprint blueprint-picker-canvas">
        <ReactFlow<Card, Edge> id={flowId} aria-label="可选蓝图画布" nodes={nodes} edges={edges} nodeTypes={nodeTypes}
            nodesDraggable={false} nodesConnectable={false} elementsSelectable={false} nodesFocusable={false} edgesFocusable={false}
            deleteKeyCode={null} fitView fitViewOptions={{ padding: 0.18, maxZoom: 1 }} minZoom={0.15} maxZoom={2}
            colorMode={theme === 'light' ? 'light' : 'dark'}
            ariaLabelConfig={{ 'controls.zoomIn.ariaLabel': '放大蓝图', 'controls.zoomOut.ariaLabel': '缩小蓝图', 'controls.fitView.ariaLabel': '适配蓝图' }}>
            <Background gap={20} size={1} /><Controls showInteractive={false} position="bottom-left" />
        </ReactFlow>
    </div>;
}
