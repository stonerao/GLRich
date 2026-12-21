import { useEffect, useState } from 'react';
import { Button, CommitTextField, FieldRow, NumericField, Select, Switch, ValueField } from '@w3d/ui';
import { flowKey, processSymbols, type ProcessGraph, type ProcessNode, type ProcessEdge, type ProcessPort, type ProcessRef } from '../model';
import type { ProcessDraft } from '../draft';
import { ProcessConnections } from './Connections';

export function ProcessProperties({ graph, node, edge, draft, editing, interactive, selectEdge }: { graph: ProcessGraph; node: ProcessNode | null; edge: ProcessEdge | null; draft: ProcessDraft; editing: boolean; interactive: boolean; selectEdge: (id: ProcessRef) => void }) {
    const [entityType, setEntityType] = useState<'string' | 'number'>(typeof node?.entity === 'number' ? 'number' : 'string');
    useEffect(() => { setEntityType(typeof node?.entity === 'number' ? 'number' : 'string'); }, [node?.id]);
    useEffect(() => { if (node?.entity !== null && node?.entity !== undefined) setEntityType(typeof node.entity === 'number' ? 'number' : 'string'); }, [node?.entity]);
    const rules = graph.rules, values = (text: string) => text.split(/[,，]/).map(value => value.trim()).filter(Boolean);
    const portField = (port: ProcessPort, index: number) => <fieldset key={flowKey(port.id)}><legend>{port.name || '新端口'}</legend>
        <FieldRow label="端口名称"><CommitTextField label={`端口 ${index + 1} 名称`} value={port.name} disabled={!editing} onValueCommit={name => draft.updatePort(port.id, { name })} /></FieldRow>
        <FieldRow label="方向"><Select label={`端口 ${index + 1} 方向`} value={port.direction} disabled={!editing} options={[{ value: 'in', label: '输入' }, { value: 'out', label: '输出' }]} onValueChange={direction => draft.updatePort(port.id, { direction: direction as 'in' | 'out' })} /></FieldRow>
        <FieldRow label="介质"><CommitTextField label={`端口 ${index + 1} 介质`} value={port.medium} disabled={!editing} onValueCommit={medium => draft.updatePort(port.id, { medium })} /></FieldRow>
        <FieldRow label="连接上限"><NumericField aria-label={`端口 ${index + 1} 连接上限`} nullable value={port.maxConnections} min={1} step={1} disabled={!editing} placeholder="留空不限" onValueCommit={maxConnections => draft.updatePort(port.id, { maxConnections })} /></FieldRow>
        <FieldRow label="必须连接"><Switch aria-label={`端口 ${index + 1} 必须连接`} checked={port.required} disabled={!editing} onCheckedChange={required => draft.updatePort(port.id, { required })} /></FieldRow>
        {editing && <Button size="sm" onClick={() => draft.deletePort(port.id)}>删除端口及关联连线</Button>}
    </fieldset>;
    return <aside className="process-properties" aria-label="工艺属性">
        {graph.edges.length > 0 && <FieldRow label="查看连接"><Select label="查看连接" value={edge ? flowKey(edge.id) : ''} disabled={!interactive} placeholder="请选择连接" options={graph.edges.map(item => ({ value: flowKey(item.id), label: item.name }))} onValueChange={value => { const next = graph.edges.find(item => flowKey(item.id) === value); if (next) selectEdge(next.id); }} /></FieldRow>}
        {node ? <><h4>节点属性</h4><FieldRow label="名称"><CommitTextField label="工艺节点名称" value={node.name} disabled={!editing} onValueCommit={name => draft.updateNode({ name })} /></FieldRow>
            <FieldRow label="符号"><Select label="工艺节点符号" value={node.symbol} options={processSymbols} disabled={!editing} onValueChange={symbol => draft.updateNode({ symbol: symbol as ProcessNode['symbol'] })} /></FieldRow>
            <FieldRow label="实体引用类型"><Select label="实体引用类型" value={entityType} disabled={!editing} options={[{ value: 'string', label: '文本' }, { value: 'number', label: '数字' }]} onValueChange={type => {
                setEntityType(type as 'string' | 'number'); if (node.entity === null) return;
                const entity = type === 'number' ? Number(node.entity) : String(node.entity); if (typeof entity === 'number' && !Number.isFinite(entity)) { draft.error('实体引用不能转换成有限数字，原值保持'); return; } draft.updateNode({ entity });
            }} /></FieldRow>
            <FieldRow label="业务实体引用"><ValueField definition={{ label: '业务实体引用', kind: entityType === 'number' ? 'number' : 'text', nullable: true }} value={node.entity} disabled={!editing} onValueCommit={entity => draft.updateNode({ entity: entity === '' || entity === null ? null : entity as ProcessRef })} /></FieldRow>
            <FieldRow label="场景功能引用"><CommitTextField label="场景功能引用" value={node.sceneFeature} disabled={!editing} onValueCommit={sceneFeature => draft.updateNode({ sceneFeature })} /></FieldRow>
            <FieldRow label="场景实体引用"><CommitTextField label="场景实体引用" value={node.sceneEntity} disabled={!editing} onValueCommit={sceneEntity => draft.updateNode({ sceneEntity })} /></FieldRow>
            {(['x', 'y'] as const).map(axis => <FieldRow key={axis} label={'画布 ' + axis.toUpperCase()}><NumericField aria-label={'工艺节点 ' + axis.toUpperCase()} value={node.position[axis]} disabled={!editing} onValueCommit={value => draft.updateNode({ position: { ...node.position, [axis]: value } })} /></FieldRow>)}
            {editing && <Button size="sm" onClick={() => draft.addPort()}>添加端口</Button>}{node.ports.map(portField)}
        </> : edge ? <><h4>连接属性</h4><FieldRow label="名称"><CommitTextField label="工艺连接名称" value={edge.name} disabled={!editing} onValueCommit={name => draft.updateEdge({ name })} /></FieldRow><p>{graph.nodes.find(item => flowKey(item.id) === flowKey(edge.source))?.name} → {graph.nodes.find(item => flowKey(item.id) === flowKey(edge.target))?.name}</p>
            <FieldRow label="允许影响传播"><Switch aria-label="允许影响沿此连接传播" checked={edge.transmits} disabled={!editing} onCheckedChange={transmits => draft.updateEdge({ transmits })} /></FieldRow><p>传播只标注受影响节点，保留实际遥测状态。</p>
        </> : <p>选择节点或连接查看详情。编辑模式可拖动节点并连接端口。</p>}
        {editing && <><ProcessConnections graph={graph} draft={draft} /><details><summary>工程连接规则</summary>
            <FieldRow label="允许回路"><Switch aria-label="允许回路" checked={rules.allowCycles} onCheckedChange={allowCycles => draft.updateRules({ ...rules, allowCycles })} /></FieldRow>
            <FieldRow label="允许自连接"><Switch aria-label="允许自连接" checked={rules.allowSelfConnections} onCheckedChange={allowSelfConnections => draft.updateRules({ ...rules, allowSelfConnections })} /></FieldRow>
            <FieldRow label="启用状态影响传播"><Switch aria-label="启用状态影响传播" checked={rules.propagation.enabled} onCheckedChange={enabled => draft.updateRules({ ...rules, propagation: { ...rules.propagation, enabled } })} /></FieldRow>
            <FieldRow label="传播源状态"><CommitTextField label="传播源状态" value={rules.propagation.sourceValues.join(',')} onValueCommit={text => draft.updateRules({ ...rules, propagation: { ...rules.propagation, sourceValues: values(text) } })} /></FieldRow>
            <FieldRow label="停止传播的状态"><CommitTextField label="停止传播的状态" value={rules.propagation.stopValues.join(',')} onValueCommit={text => draft.updateRules({ ...rules, propagation: { ...rules.propagation, stopValues: values(text) } })} /></FieldRow>
        </details></>}
    </aside>;
}
