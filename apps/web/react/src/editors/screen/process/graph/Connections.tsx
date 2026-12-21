import { useState } from 'react';
import { Button, FieldRow, Select } from '@w3d/ui';
import { connectionIssue, flowKey, type ProcessGraph } from '../model';
import type { ProcessDraft } from '../draft';

export function ProcessConnections({ graph, draft, disabled }: { graph: ProcessGraph; draft: ProcessDraft; disabled?: boolean }) {
    const [source, setSource] = useState(''), [target, setTarget] = useState('');
    const ports = graph.nodes.flatMap(node => node.ports.map(port => ({ node, port, key: JSON.stringify([node.id, port.id]), label: node.name + '／' + port.name + ' · ' + port.medium })));
    const outputs = ports.filter(item => item.port.direction === 'out'), inputs = ports.filter(item => item.port.direction === 'in'), out = outputs.find(item => item.key === source), into = inputs.find(item => item.key === target);
    const edge = out && into ? { id: 'candidate', name: '新连接', source: out.node.id, sourcePort: out.port.id, target: into.node.id, targetPort: into.port.id, transmits: false } : null;
    const issue = edge ? connectionIssue(graph, edge) : '';
    return <details><summary>明确连接端口</summary><FieldRow label="输出端口"><Select label="输出端口" placeholder="选择输出端口" disabled={disabled} value={source} options={outputs.map(item => ({ value: item.key, label: item.label }))} onValueChange={setSource} /></FieldRow>
        <FieldRow label="输入端口"><Select label="输入端口" placeholder="选择输入端口" disabled={disabled} value={target} options={inputs.map(item => ({ value: item.key, label: item.label }))} onValueChange={setTarget} /></FieldRow>
        {issue && <p role="status">{issue}</p>}<Button size="sm" disabled={disabled || !edge || Boolean(issue)} onClick={() => { if (edge) draft.connect({ source: flowKey(edge.source), sourceHandle: flowKey(edge.sourcePort), target: flowKey(edge.target), targetHandle: flowKey(edge.targetPort) }); }}>连接所选端口</Button>
    </details>;
}
