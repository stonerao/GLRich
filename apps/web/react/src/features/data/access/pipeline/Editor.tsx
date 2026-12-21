import { useMemo, useState } from 'react';
import { record, type DataRecord } from '@w3d/screen-core';
import type { Connection, Edge } from '@xyflow/react';
import { Button, CommitTextField, EmptyState, FieldRow, NumericField, Select } from '@w3d/ui';
import type { AccessDefinition, DbSource, FileSource } from '../../../../api/data-access';
import { FlowSurface, type CardNode } from '../flow/Surface';
import { ReferenceSelect } from '../flow/Fields';
import { JsonDraft } from '../JsonDraft';
import { canConnect, connectInput, createNode, graphConnections, inputPorts, legacyPipeline, nodePositions, patchNode, readPipeline, removeConnections, removeNodes, setInput, updateNodes } from './document';
import { OperationFields } from './OperationFields';
import { NodePreview } from './NodePreview';
import { SourceFields } from './SourceFields';
import { pipelineKinds, type PipelineDocument, type PipelineKind, type PipelineLayout } from './types';

function outputFields(document: PipelineDocument, id: string, seen = new Set<string>()): string[] {
    if (seen.has(id)) return []; seen.add(id); const node = document.nodes.find(node => node.id === id); if (!node) return [];
    if (node.type === 'source') return (node.outputFields || []).map(field => node.id + '.' + (field.alias || field.name));
    if (node.type === 'map' && node.fields?.length) return node.fields.map(field => field.target || field.source || '').filter(Boolean);
    if (node.type === 'aggregate') return [...node.groupFields || [], ...(node.metrics || []).map(metric => metric.target || metric.source || '')].filter(Boolean);
    const fields = inputPorts(node).flatMap(port => outputFields(document, port.source, new Set(seen)));
    if (node.type === 'union' && node.alignFields) {
        const prefixes = document.nodes.filter(item => item.type === 'source').map(item => item.id + '.');
        return [...new Set(fields.map(field => field.slice(prefixes.find(prefix => field.startsWith(prefix))?.length ?? 0)))];
    }
    return [...new Set(fields)];
}
export function PipelineEditor({ model, databases, files, change, disabled }: { model: AccessDefinition; databases: DbSource[]; files: FileSource[]; change: (blueprint: DataRecord) => void; disabled?: boolean }) {
    const blueprint = model.blueprintData || {}, raw = blueprint.pipeline, layout = record(blueprint.pipelineLayout) as PipelineLayout, [selected, setSelected] = useState<string[]>([]), [kind, setKind] = useState<PipelineKind>('source'), [error, setError] = useState('');
    const parsed = useMemo(() => { try { const document = readPipeline(raw); return { document, positions: nodePositions(document.nodes), error: '' }; } catch (reason) { return { document: null, positions: {}, error: reason instanceof Error ? reason.message : '管道配置无效' }; } }, [raw]);
    const document = parsed.document, commit = (pipeline: PipelineDocument) => { change({ ...blueprint, pipeline }); setError(''); }, positions = { ...parsed.positions, ...layout.positions };
    const attempt = (operation: () => PipelineDocument) => { try { commit(operation()); } catch (reason) { setError(reason instanceof Error ? reason.message : '无法修改管道'); } };
    const connections = document ? graphConnections(document) : [], current = document?.nodes.find(node => node.id === selected.at(-1));
    const handles = (document?.nodes || []).flatMap(node => {
        const ports = inputPorts(node).map(port => ({ ...port, target: node.id, native: connections.find(edge => edge.target === node.id && edge.port === port.id)?.metadata?.targetHandle || port.id }));
        return ports.map(port => ({ ...port, view: ports.filter(other => other.native === port.native).length > 1 ? 'view:' + port.id : port.native }));
    });
    const nodes: CardNode[] = (document?.nodes || []).map(node => {
        const info = pipelineKinds.find(kind => kind.value === node.type), inputs = handles.filter(port => port.target === node.id).map(port => ({ id: port.view, label: port.label }));
        if (node.type === 'union') inputs.push({ id: 'add', label: '添加输入' });
        const existing = connections.filter(edge => edge.source === node.id).map(edge => edge.metadata?.sourceHandle || 'out'), outputs = [...new Set(existing.length ? existing : ['out'])].map(id => ({ id, label: '输出' }));
        const sourceDetail = node.sourceType === 'webhook' ? 'Webhook 接收' : node.tableName || node.httpConfig?.url || '选择数据来源';
        return { id: node.id, type: 'mogl', position: positions[node.id] || { x: 0, y: 0 }, selected: selected.includes(node.id), data: { label: node.label || info?.label || node.type, detail: node.type === 'source' ? sourceDetail : info?.description || '保留已有节点配置', badge: node.type, inputs, outputs, output: node.id === (document?.outputNode || document?.nodes.at(-1)?.id) } };
    });
    const edges: Edge[] = connections.map(edge => ({ ...edge.metadata, id: edge.id, source: edge.source, target: edge.target, sourceHandle: edge.metadata?.sourceHandle || 'out', targetHandle: handles.find(port => port.target === edge.target && port.id === edge.port)?.view || edge.port, type: 'smoothstep' }));
    const portFor = (target: string, handle: string) => handles.find(port => port.target === target && port.view === handle)?.id || handle;
    const connect = (connection: Connection, replacing?: string) => { if (!document) return; const target = handles.find(port => port.target === connection.target && port.view === connection.targetHandle); attempt(() => connectInput(document, connection.source, connection.target, target?.id || connection.targetHandle || 'input', connection.sourceHandle || 'out', target?.native || connection.targetHandle || 'input', replacing)); };
    const changeLayout = (patch: Partial<PipelineLayout>) => change({ ...blueprint, pipelineLayout: { ...layout, ...patch } });
    return <section className="pipeline-editor"><div className="flow-node-toolbar"><Select label="新增管道节点类型" value={kind} disabled={disabled} options={pipelineKinds.map(({ value, label }) => ({ value, label }))} onValueChange={value => setKind(value as PipelineKind)} /><Button disabled={disabled || !document} onClick={() => { if (document) { const node = createNode(kind, model); commit(updateNodes(document, [...document.nodes, node])); setSelected([node.id]); } }}>添加节点</Button><Button disabled={disabled || !document?.nodes.length} onClick={() => { if (document) changeLayout({ positions: { ...layout.positions, ...nodePositions(document.nodes) } }); }}>自动排列</Button>
        <FieldRow label="管道上限"><NumericField aria-label="管道记录上限" value={document?.rowLimit ?? 5000} min={1} max={50000} step={1} disabled={disabled || !document} onValueCommit={rowLimit => { if (document) commit({ ...document, rowLimit: rowLimit ?? 5000 }); }} /></FieldRow>
        <div className="flow-output-picker"><span className="muted">最终输出</span><ReferenceSelect label="管道最终输出" value={document?.outputNode} empty="最后执行节点" disabled={disabled || !document} options={(document?.nodes || []).map(node => ({ id: node.id, label: node.label || pipelineKinds.find(kind => kind.value === node.type)?.label || node.id }))} change={outputNode => { if (document) commit({ ...document, outputNode }); }} /></div>
    </div>{(error || parsed.error) && <p className="form-error" role="alert">{error || parsed.error}</p>}
        {!raw && Boolean(record(blueprint.pipelineDesigner).sources) && <div className="access-actions"><p className="muted">检测到旧设计配置，保留原配置后接续编辑。</p><Button disabled={disabled} onClick={() => attempt(() => readPipeline(legacyPipeline(blueprint.pipelineDesigner)))}>接续旧管道</Button></div>}
        {document && <div className="mogl-flow-layout"><FlowSurface nodes={nodes} edges={edges} selected={selected} onSelection={setSelected} disabled={disabled} viewport={layout.viewport}
            onPositions={next => changeLayout({ positions: { ...layout.positions, ...next } })} onViewport={viewport => changeLayout({ viewport })}
            onConnect={connect} canConnect={(connection, replacing) => canConnect(document, connection.source, connection.target, portFor(connection.target, connection.targetHandle || 'input'), replacing?.id)} onReconnect={(edge, connection) => connect(connection, edge.id)}
            onDeleteElements={(ids, edges) => attempt(() => removeConnections(removeNodes(document, ids), edges))} />
            <aside className="mogl-flow-inspector nowheel" aria-label="管道节点属性">{current ? <><h3>{pipelineKinds.find(kind => kind.value === current.type)?.label || current.type}</h3><FieldRow label="节点名称"><CommitTextField label="管道节点名称" disabled={disabled} value={current.label} onValueCommit={label => attempt(() => patchNode(document, current.id, { label }))} /></FieldRow>
                <div className="flow-input-list">{inputPorts(current).map(port => <FieldRow key={port.id} label={port.label}><ReferenceSelect label={port.label + '节点'} value={port.source} options={document.nodes.filter(node => node.id !== current.id && canConnect(document, node.id, current.id, port.id)).map(node => ({ id: node.id, label: node.label || pipelineKinds.find(kind => kind.value === node.type)?.label || node.id }))} disabled={disabled} change={source => attempt(() => setInput(document, current.id, port.id, source))} /></FieldRow>)}{current.type === 'union' && <ReferenceSelect label="添加合并输入" value="" empty="添加合并输入" disabled={disabled} options={document.nodes.filter(node => canConnect(document, node.id, current.id, 'add')).map(node => ({ id: node.id, label: node.label || node.id }))} change={source => attempt(() => setInput(document, current.id, 'add', source))} />}</div>
                {current.type === 'source' ? <SourceFields accessId={model.id} node={current} databases={databases} files={files} disabled={disabled} change={patch => attempt(() => patchNode(document, current.id, patch))} /> : <OperationFields node={current} fields={[...new Set(inputPorts(current).flatMap(port => outputFields(document, port.source)))]} parameters={(model.inputParams || []).map(parameter => parameter.name)} disabled={disabled} change={patch => attempt(() => patchNode(document, current.id, patch))} />}
                <div className="dialog-actions"><Button variant="danger" size="sm" disabled={disabled} onClick={() => { attempt(() => removeNodes(document, [current.id])); setSelected([]); }}>删除节点</Button></div>
            </> : <EmptyState title={document.nodes.length ? '选择节点查看属性' : '添加数据来源开始'} description="从输出端口连到输入端口，或在属性中选择输入节点。" />}</aside>
        </div>}
        {document && current && <NodePreview key={current.id} model={model} document={document} node={current}
            disabled={disabled} change={patch => attempt(() => patchNode(document, current.id, patch))} />}
        <details className="access-section"><summary>管道高级配置</summary><JsonDraft label="接入管道配置 JSON" value={raw || { version: 1, rowLimit: 5000, nodes: [] }} disabled={disabled} change={pipeline => change({ ...blueprint, pipeline })} /></details>
    </section>;
}
