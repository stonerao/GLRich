import { useEffect, useMemo, useRef, useState } from 'react';
import { Button, Input, VirtualList } from '@w3d/ui';
import type { ScreenRendererProps } from '../types';
import { monitorProps } from './defaults';
import { useMonitor } from './useMonitor';
import { descendantRows, entityKey } from './data';
import type { EntityNode } from './types';
import { MonitorFrame, MonitorMessage, StatusBadge } from './Frame';
import { SceneLocate } from './SceneLocate';

export function EntityTreeRenderer(input: ScreenRendererProps) {
    const props = monitorProps(input), model = useMonitor(props, { syncEntitySelection: true, selectionHierarchy: true }), { option, rows } = model, [search, setSearch] = useState(''), [expanded, setExpanded] = useState<Set<string> | null>(null), [searchCollapsed, setSearchCollapsed] = useState(new Set<string>()), viewport = useRef<HTMLDivElement>(null), pendingFocus = useRef<string | null>(null);
    const selectedKeys = model.selectedKeys;
    const tree = model.entityTree!;
    const expansion = expanded ?? new Set(tree.roots.map(node => node.key)), selectedKey = JSON.stringify([...selectedKeys].sort()), pattern = search.trim().toLocaleLowerCase();
    const sourceIdentity = JSON.stringify([option.dataMode, option.fields, props.dataState?.requestIdentity || props.component.request]);
    const previousTree = useRef<{ source: string; keys: Set<string> } | null>(null), revealedSelection = useRef('');
    const isExpanded = (key: string) => pattern ? !searchCollapsed.has(key) : expansion.has(key);
    useEffect(() => { pendingFocus.current = null; }, [tree]);
    useEffect(() => {
        if (!tree.nodes.size) return;
        const before = previousTree.current;
        const replaced = !before || before.source !== sourceIdentity || ![...tree.nodes.keys()].some(key => before.keys.has(key));
        previousTree.current = { source: sourceIdentity, keys: new Set(tree.nodes.keys()) };
        setExpanded(previous => {
            if (previous === null) return new Set(tree.roots.map(node => node.key));
            const valid = [...previous].filter(key => tree.nodes.has(key));
            if (valid.length) return new Set(valid);
            return previous.size || replaced ? new Set(tree.roots.map(node => node.key)) : previous;
        });
    }, [tree, sourceIdentity]);
    useEffect(() => {
        if (!selectedKeys.size) { revealedSelection.current = ''; return; }
        if (!tree.nodes.size) return;
        const paths = [...selectedKeys].sort().map(key => {
            const path = [key]; let node = tree.nodes.get(key);
            while (node?.parentKey) { path.push(node.parentKey); node = tree.nodes.get(node.parentKey); }
            return path;
        });
        const selectedRoot = model.ownsDirectSelection ? entityKey(model.selection?.value) : null;
        const signature = JSON.stringify([sourceIdentity, selectedRoot === null ? paths : [paths.find(path => path[0] === selectedRoot) || [selectedRoot]]]);
        if (revealedSelection.current === signature) return;
        revealedSelection.current = signature;
        setExpanded(previous => {
            const keys = new Set(previous ?? tree.roots.map(node => node.key));
            for (const path of paths) for (const key of path.slice(1)) keys.add(key);
            return keys;
        });
    }, [tree, selectedKey, sourceIdentity, model.ownsDirectSelection, model.selection?.value]);
    const flat = useMemo(() => {
        const matching = new Set<string>(); if (pattern) for (const node of tree.nodes.values()) if ((node.label + ' ' + String(node.row[option.fields.entity])).toLocaleLowerCase().includes(pattern)) { matching.add(node.key); let parent = node.parentKey; while (parent) { matching.add(parent); parent = tree.nodes.get(parent)?.parentKey || null; } }
        const output: { node: EntityNode; depth: number }[] = [], stack = [...tree.roots].reverse().map(node => ({ node, depth: 1 }));
        while (stack.length) { const item = stack.pop()!; if (pattern && !matching.has(item.node.key)) continue; output.push(item); if (isExpanded(item.node.key)) stack.push(...[...(item.node.children || [])].reverse().map(node => ({ node, depth: item.depth + 1 }))); } return output;
    }, [tree, expanded, pattern, searchCollapsed, option.fields.entity]);
    const rowHeight = option.density === 'compact' ? 32 : option.density === 'comfortable' ? 48 : 40;
    const expand = (key: string, value = !isExpanded(key)) => {
        if (pattern) setSearchCollapsed(previous => { const next = new Set(previous); if (value) next.delete(key); else next.add(key); return next; });
        else setExpanded(previous => { const next = new Set(previous ?? expansion); if (value) next.add(key); else next.delete(key); return next; });
    };
    const focusItem = (index: number) => {
        const item = flat[index], element = viewport.current; if (!item || !element) { pendingFocus.current = null; return; }
        pendingFocus.current = item.node.key;
        const top = index * rowHeight, bottom = top + rowHeight;
        if (top < element.scrollTop) element.scrollTop = top;
        else if (bottom > element.scrollTop + element.clientHeight) element.scrollTop = bottom - element.clientHeight;
        const target = [...element.querySelectorAll<HTMLElement>('[role=treeitem]')].find(value => value.dataset.entityKey === item.node.key);
        if (target) { pendingFocus.current = null; target.focus({ preventScroll: true }); }
    };
    return <MonitorFrame option={option} stale={model.stale} normalSubtitle={`${rows.length} 个实体`} toolbar={<><Input aria-label="搜索实体" placeholder="搜索名称或实体引用" value={search} disabled={!model.interactive} onFocus={() => { pendingFocus.current = null; }} onChange={event => { pendingFocus.current = null; setSearch(event.target.value); setSearchCollapsed(new Set()); }} /><Button size="sm" disabled={!model.interactive || !model.selection} onClick={() => model.select([], '')}>清除选择</Button></>}
        footer={option.selectDescendants ? '选择分组时包含下属实体' : '仅选择当前实体'}>
        {option.linkScene && <SceneLocate model={model} />}
        {model.message || tree.error || !flat.length ? <MonitorMessage>{model.message || tree.error || (pattern ? '没有匹配的实体' : '暂无实体')}</MonitorMessage> : <VirtualList ref={viewport} items={flat} itemHeight={rowHeight} itemKey={item => item.node.key} label={option.heading + '实体树'} role="tree" renderItem={({ node, depth }, index) => <div className="monitor-tree-row" style={{ paddingInlineStart: (depth - 1) * 16 }}>
            {node.children?.length ? <Button size="sm" variant="ghost" aria-label={(isExpanded(node.key) ? '折叠 ' : '展开 ') + node.label} aria-expanded={isExpanded(node.key)} disabled={!model.interactive} onClick={() => expand(node.key)}>{isExpanded(node.key) ? '−' : '+'}</Button> : <span style={{ width: 28 }} />}
            <Button variant="ghost" className="monitor-tree-item" role="treeitem" aria-level={depth} aria-selected={selectedKeys.has(node.key)} aria-expanded={node.children?.length ? isExpanded(node.key) : undefined} data-entity-key={node.key} disabled={!model.interactive} ref={element => { if (element && pendingFocus.current === node.key) { pendingFocus.current = null; element.focus({ preventScroll: true }); } }} onFocus={() => { pendingFocus.current = null; }} onBlur={event => { if (event.relatedTarget && !viewport.current?.contains(event.relatedTarget as Node)) pendingFocus.current = null; }}
                onKeyDown={event => {
                    if (!['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
                    event.preventDefault(); event.stopPropagation();
                    if (event.key === 'ArrowRight' && node.children?.length) {
                        if (!isExpanded(node.key)) expand(node.key, true);
                        else if (flat[index + 1]?.depth === depth + 1) focusItem(index + 1);
                    } else if (event.key === 'ArrowLeft') {
                        if (node.children?.length && isExpanded(node.key)) expand(node.key, false);
                        else if (node.parentKey) focusItem(flat.findIndex(item => item.node.key === node.parentKey));
                    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') focusItem(index + (event.key === 'ArrowDown' ? 1 : -1));
                    else if (event.key === 'Home' || event.key === 'End') focusItem(event.key === 'Home' ? 0 : flat.length - 1);
                }} onClick={() => model.select(descendantRows(node, option.selectDescendants === true), node.label, node.row[option.fields.entity])}><span>{node.label}</span><StatusBadge value={node.row[option.fields.status]} rules={option.statusRules} /></Button>
        </div>} />}
    </MonitorFrame>;
}
