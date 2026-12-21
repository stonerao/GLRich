import { Button, Checkbox } from '@w3d/ui';
import { selectionRows, selectionSelectable, type SelectionNode } from './data.js';

export function SelectionTree({ nodes, selected, expanded, active, search, groups, disabled, limit, toggle, select, expand }: { nodes: SelectionNode[]; selected: unknown[]; expanded: Set<string>; active: string; search: boolean; groups: boolean; disabled: boolean; limit: number; toggle(name: string): void; select(id: string): void; expand(id: string): void }) {
    return <ul className="w3dr-mesh-selection-tree" aria-label="Mesh 与 Group 节点">{selectionRows(nodes, expanded, search).slice(0, limit).map(({ node, depth }) => <li key={node.id} className={active === node.id ? 'is-active' : undefined} style={{ paddingInlineStart: Math.min(depth, 12) * 12 }}>
        {node.children.length ? <Button size="sm" variant="ghost" aria-label={(expanded.has(node.id) ? '收起节点 ' : '展开节点 ') + node.name} aria-expanded={search || expanded.has(node.id)} onClick={() => expand(node.id)}>{search || expanded.has(node.id) ? '▾' : '▸'}</Button> : <span className="w3dr-device-spacer" />}
        {selectionSelectable(node, groups) && <Checkbox aria-label={'选择节点 ' + node.name + ' (' + node.id + ')'} checked={selected.includes(node.name)} disabled={disabled} onCheckedChange={() => toggle(node.name)} />}
        <Button size="sm" variant="ghost" aria-pressed={active === node.id} className="w3dr-mesh-selection-name" onClick={() => select(node.id)}>{node.name}</Button><small>{node.type}</small>
    </li>)}</ul>;
}
