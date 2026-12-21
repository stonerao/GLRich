import { useEffect } from 'react';
import { Handle, Position, useUpdateNodeInternals, type Node, type NodeProps } from '@xyflow/react';
import { statusSymbols, type StatusRule } from '../../monitor/status';
import { flowKey, type ProcessNode, type ProcessSymbol } from '../model';

export interface ProcessNodeData extends Record<string, unknown> {
    node: ProcessNode; status: StatusRule; affected: string[]; selected: boolean; editing: boolean; interactive: boolean; showPortLabels: boolean; select: () => void;
}
export type ProcessFlowNode = Node<ProcessNodeData, 'process'>;
function Symbol({ symbol }: { symbol: ProcessSymbol }) {
    return <svg className="process-node-symbol" viewBox="0 0 80 64" aria-hidden="true">
        {symbol === 'pump' ? <g><circle cx="40" cy="32" r="24" /><path d="M22 16L60 32L22 48Z" /></g> : symbol === 'valve' ? <path d="M10 12L70 52V12L10 52ZM40 32V4M28 4H52" /> :
            symbol === 'tank' ? <g><path d="M15 13V51C15 63 65 63 65 51V13" /><ellipse cx="40" cy="13" rx="25" ry="9" /></g> :
                symbol === 'filter' ? <path d="M8 32L40 5L72 32L40 59ZM25 18L55 46M17 25L47 53M33 11L63 39" /> :
                    symbol === 'exchanger' ? <g><rect x="6" y="8" width="68" height="48" rx="3" /><path d="M6 40H19L28 22L39 44L50 22L60 40H74M6 24H18M63 24H74" /></g> : <rect x="10" y="10" width="60" height="44" rx="6" />}
    </svg>;
}
export function ProcessNodeView({ data, id }: NodeProps<ProcessFlowNode>) {
    const update = useUpdateNodeInternals(), inputs = data.node.ports.filter(port => port.direction === 'in'), outputs = data.node.ports.filter(port => port.direction === 'out');
    const portsKey = JSON.stringify(data.node.ports.map(port => [port.id, port.direction]));
    useEffect(() => { update(id); }, [update, id, portsKey]);
    return <div className="process-node" data-selected={data.selected || undefined} data-affected={data.affected.length > 0 || undefined} style={{ minHeight: Math.max(120, Math.max(inputs.length, outputs.length) * 28 + 50) }}>
        <button type="button" className="process-node-title nodrag" aria-label={'选择 ' + data.node.name} disabled={!data.interactive} onClick={event => { event.stopPropagation(); data.select(); }}>{data.node.name}</button>
        <Symbol symbol={data.node.symbol} /><div className={'process-node-status ' + data.status.tone}>{statusSymbols[data.status.tone]} {data.status.label}</div>
        {data.affected.length > 0 && <div className="process-node-affected" title={'影响来源：' + data.affected.join('、')}>受影响 · {data.affected.length} 个来源</div>}
        {([{ direction: 'in', ports: inputs }, { direction: 'out', ports: outputs }] as const).map(({ direction, ports }) => ports.map((port, index) => {
            const top = 30 + (index + 1) / (ports.length + 1) * 60;
            return <div key={flowKey(port.id)}><Handle id={flowKey(port.id)} type={direction === 'in' ? 'target' : 'source'} position={direction === 'in' ? Position.Left : Position.Right} style={{ top: top + '%' }} isConnectable={data.editing} title={`${port.name} · ${port.medium || '未配置介质'} · ${direction === 'in' ? '输入' : '输出'}`} />
                {data.showPortLabels && <span className={'process-port-label ' + direction} style={{ top: top + '%' }} title={port.name + ' · ' + port.medium}>{port.name}</span>}</div>;
        }))}
    </div>;
}
