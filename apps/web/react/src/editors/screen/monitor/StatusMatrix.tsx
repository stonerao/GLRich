import { useMemo, useState } from 'react';
import { Button, Input, VirtualList } from '@w3d/ui';
import type { ScreenRendererProps } from '../types';
import { monitorProps } from './defaults';
import { useMonitor } from './useMonitor';
import { indexEntities } from './data';
import type { EntityNode } from './types';
import { resolveStatus } from './status';
import { MonitorFrame, MonitorMessage, StatusBadge } from './Frame';

export function StatusMatrixRenderer(input: ScreenRendererProps) {
    const props = monitorProps(input), model = useMonitor(props, { filterRows: true, syncEntitySelection: true }), { option, rows } = model, [search, setSearch] = useState(''), [status, setStatus] = useState('');
    const indexed = useMemo(() => { try { return { nodes: [...indexEntities(rows, option.fields).values()], error: '' }; } catch (reason) { return { nodes: [] as EntityNode[], error: reason instanceof Error ? reason.message : '实体引用无效' }; } }, [rows, JSON.stringify(option.fields)]);
    const statusKey = (value: unknown) => { const rule = resolveStatus(value, option.statusRules); return JSON.stringify([rule.value, rule.tone]); };
    const counts = new Map<string, { value: unknown; count: number }>(); for (const row of rows) { const value = row[option.fields.status], key = statusKey(value), previous = counts.get(key); counts.set(key, { value, count: (previous?.count || 0) + 1 }); }
    const text = search.trim().toLocaleLowerCase(), nodes = indexed.nodes.filter(node => (!status || statusKey(node.row[option.fields.status]) === status) && (!text || (node.label + ' ' + String(node.row[option.fields.entity])).toLocaleLowerCase().includes(text)));
    const columns = Math.max(1, Math.min(option.matrixColumns || 4, Math.floor((props.component.attr.w - 24) / 112) || 1)), rowHeight = option.density === 'compact' ? 64 : option.density === 'comfortable' ? 96 : 80;
    const grid = []; for (let index = 0; index < nodes.length; index += columns) grid.push({ key: nodes[index].key, nodes: nodes.slice(index, index + columns) });
    return <MonitorFrame option={option} stale={model.stale} normalSubtitle={`${rows.length} 个实体`} toolbar={<><Input aria-label="搜索设备" placeholder="搜索设备" disabled={!model.interactive} value={search} onChange={event => setSearch(event.target.value)} /><Button size="sm" disabled={!model.interactive || !model.selection} onClick={() => model.select([], '')}>清除选择</Button></>}
        footer={`显示 ${nodes.length} / ${rows.length} · 选中 ${model.selectedKeys.size} 个`}>
        <div className="monitor-matrix-legend" aria-label="状态筛选"><Button size="sm" aria-pressed={!status} disabled={!model.interactive} onClick={() => setStatus('')}>全部 {rows.length}</Button>{[...counts].map(([key, item]) => <Button size="sm" key={key} aria-pressed={status === key} disabled={!model.interactive} onClick={() => setStatus(previous => previous === key ? '' : key)}><StatusBadge value={item.value} rules={option.statusRules} />{item.count}</Button>)}</div>
        {model.message || indexed.error || !nodes.length ? <MonitorMessage>{model.message || indexed.error || '当前条件下暂无设备'}</MonitorMessage> : <VirtualList items={grid} itemHeight={rowHeight} itemKey={item => item.key} label={option.heading + '设备列表'} renderItem={item => <div className="monitor-matrix-row" style={{ gridTemplateColumns: `repeat(${columns},minmax(0,1fr))` }}>{item.nodes.map(node => <Button key={node.key} variant="secondary" className="monitor-matrix-cell" disabled={!model.interactive} aria-pressed={model.selectedKeys.has(node.key)} title={node.label + ' · ' + resolveStatus(node.row[option.fields.status], option.statusRules).label} onClick={() => model.select([node.row], node.label, node.row[option.fields.entity])}><strong>{node.label}</strong><StatusBadge value={node.row[option.fields.status]} rules={option.statusRules} /></Button>)}</div>} />}
    </MonitorFrame>;
}
