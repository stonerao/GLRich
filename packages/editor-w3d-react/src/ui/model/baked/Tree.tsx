import { Button } from '@w3d/ui';
import type { Config } from '../../../core/index.js';
import { ResourceThumbnail } from '../../assets/Thumbnail.js';
import { structureRows, type StructureNode } from '../structure/data.js';
import { meshTextureName } from '../selection/data.js';

export function BakedTree({ nodes, mapping, query, expanded, active, disabled, resolver, setExpanded, select, texture, clear }: { nodes: StructureNode[]; mapping: Config; query: string; expanded: Set<string>; active: string; disabled: boolean; resolver?: unknown; setExpanded(value: Set<string>): void; select(name: string): void; texture(name: string): void; clear(name: string): void }) {
    const rows = structureRows(nodes, expanded, query);
    return rows.length ? <ul className="w3dr-baked-tree" aria-label="烘焙模型节点">{rows.map(row => {
        const path = String(mapping[row.node.name] || ''), canConfigure = row.node.isMesh || row.node.type === 'Group';
        return <li key={row.key} className={active === row.node.name ? 'is-active' : undefined} style={{ paddingInlineStart: Math.min(row.depth, 12) * 12 }}>
            {row.node.children.length ? <Button size="sm" variant="ghost" aria-label={(expanded.has(row.key) ? '收起 ' : '展开 ') + row.node.name} aria-expanded={Boolean(query.trim()) || expanded.has(row.key)} onClick={() => { const next = new Set(expanded); if (next.has(row.key)) next.delete(row.key); else next.add(row.key); setExpanded(next); }}>{query.trim() || expanded.has(row.key) ? '▾' : '▸'}</Button> : <span className="w3dr-device-spacer" />}
            <Button size="sm" variant="ghost" className="w3dr-baked-node-name" aria-pressed={active === row.node.name} onClick={() => select(row.node.name)}>{row.node.name}<small>{row.node.type}</small></Button>
            {canConfigure && <><div className="w3dr-baked-texture">{path && <><ResourceThumbnail source={path} category="texture" resolver={resolver} /><span title={path}>{meshTextureName(path)}</span></>}</div><Button size="sm" disabled={disabled} aria-label={(path ? '更换贴图 ' : '选择贴图 ') + row.node.name} onClick={() => texture(row.node.name)}>{path ? '更换' : '选择贴图'}</Button>{path && <Button size="sm" disabled={disabled} aria-label={'移除贴图 ' + row.node.name} onClick={() => clear(row.node.name)}>移除</Button>}</>}
        </li>;
    })}</ul> : <p>{query ? '未找到匹配的 Mesh' : '未找到任何 Mesh'}</p>;
}
