import type { KeyboardEvent, ReactNode } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { IconButton } from '@w3d/ui';

export interface TreeNodeData { id: string; label?: string; name?: string; children?: TreeNodeData[] }
export function TreeNode({ node, level = 0, selectedId, expandedIds, onSelect, onToggle, onFocus, actions, onContextMenu, onKeyDown }: {
    node: TreeNodeData; level?: number; selectedId: string | null; expandedIds: ReadonlySet<string>;
    onSelect: (id: string) => void; onToggle: (id: string) => void; onFocus?: (id: string) => void;
    actions?: (node: TreeNodeData) => ReactNode; onContextMenu?: (id: string, x: number, y: number, target: HTMLElement) => void;
    onKeyDown?: (event: KeyboardEvent<HTMLDivElement>) => void;
}) {
    const children = node.children || [], expanded = expandedIds.has(node.id), selected = selectedId === node.id, label = node.label || node.name || 'Unnamed';
    return <div role="treeitem" aria-label={label} aria-selected={selected} aria-expanded={children.length ? expanded : undefined} aria-level={level + 1} tabIndex={selected ? 0 : -1} data-component-id={node.id}
        className="w3dr-tree-node" onKeyDown={event => {
            if (event.target !== event.currentTarget && !(event.target as HTMLElement).classList.contains('w3dr-tree-label')) return;
            if (event.target === event.currentTarget && ['Enter', ' '].includes(event.key)) { event.preventDefault(); onSelect(node.id); }
            else if (event.key === 'ArrowRight' && children.length && !expanded || event.key === 'ArrowLeft' && expanded) { event.preventDefault(); onToggle(node.id); }
            onKeyDown?.(event);
        }} onContextMenu={event => { if (onContextMenu) { event.preventDefault(); event.stopPropagation(); onContextMenu(node.id, event.clientX, event.clientY, event.currentTarget); } }}>
        <div className={'w3dr-tree-row' + (selected ? ' is-selected' : '')} style={{ paddingLeft: level * 16 }}>
            {children.length ? <IconButton label={(expanded ? '折叠 ' : '展开 ') + label} onClick={() => onToggle(node.id)}>{expanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />}</IconButton> : <span className="w3dr-tree-spacer" />}
            <button className="w3dr-tree-label" onClick={() => onSelect(node.id)} onDoubleClick={() => onFocus?.(node.id)}>{label}</button>{actions?.(node)}
        </div>
        {expanded && children.length > 0 && <div role="group">{children.map(child => <TreeNode key={child.id} node={child} level={level + 1} selectedId={selectedId} expandedIds={expandedIds} onSelect={onSelect} onToggle={onToggle} onFocus={onFocus} actions={actions} onContextMenu={onContextMenu} />)}</div>}
    </div>;
}
