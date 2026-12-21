import { useEffect, useState } from 'react';
import { Button, Input, Menu, MenuContent, MenuItem, MenuTrigger } from '@w3d/ui';
import type { ScreenRendererProps } from '../types';
import { useControl } from './useControl';
import { choiceKey, selectionValues, treeChoices, type ControlChoice } from './options';
import { ControlMessage } from './Basic';
import { treeDataset, treeEvent, treeSelectionState, validatedTreeValue } from './tree-data';
import { modelTreeFields } from './model-choices';

export function TreeRenderer(props: ScreenRendererProps) {
    const control = useControl(props), option = props.component.option, [search, setSearch] = useState(''), [expanded, setExpanded] = useState<Record<string, boolean>>({});
    let nodes: ControlChoice[] = [], error = '';
    try { nodes = treeChoices(treeDataset(option.dataset), modelTreeFields(props.component, Boolean(props.dataState?.remote)), String(option.pathSeparator || ' / ')); } catch (reason) { error = reason instanceof Error ? reason.message : '树数据无效'; }
    const values = selectionValues(option.selectValue), byId = new Map(nodes.map(node => [String(node.value), node]));
    const selection = treeSelectionState(nodes, values, Boolean(option.multiple && option.cascade), Boolean(option.leafOnly));
    const nodeKeys = JSON.stringify(nodes.map(node => node.value)), valueKey = JSON.stringify(option.selectValue);
    useEffect(() => {
        if (props.editing || props.dataState?.loading || props.dataState?.error || error) return;
        const next = validatedTreeValue(option.selectValue, nodes, Boolean(option.multiple), Boolean(option.showAll));
        if (JSON.stringify(next) !== valueKey) {
            const selectedLabel = selectionValues(next).map(value => byId.get(String(value))?.label).filter(Boolean).join(', ');
            control.patch({ selectValue: next, selectedLabel }, 'selectValue');
        }
    }, [nodeKeys, valueKey, option.multiple, option.showAll, props.editing, props.dataState?.loading, props.dataState?.error, error]);
    const label = values.map(value => { const node = byId.get(String(value)); return node ? option.showPath ? node.path : node.label : String(value) + '（节点未加载）'; }).join('、');
    const isExpanded = (node: ControlChoice) => expanded[String(node.value)] ?? (option.defaultExpandAll === true || Number(node.depth) < Number(option.defaultExpandedLevel || 1) - 1);
    const visible = (node: ControlChoice) => {
        if (search) return String(node.path).toLocaleLowerCase().includes(search.toLocaleLowerCase());
        let parent = node.parent; while (parent && byId.has(parent)) { if (!isExpanded(byId.get(parent)!)) return false; parent = byId.get(parent)!.parent; } return true;
    };
    const choose = (node?: ControlChoice, clear = false) => {
        if (node && option.leafOnly && node.branch && !(option.multiple && option.cascade)) return;
        let next: unknown = node ? node.value : option.multiple ? [] : clear ? null : option.showAll ? '' : null;
        if (node && option.multiple) next = selection.toggle(node);
        const chosen = selectionValues(next).map(value => byId.get(String(value))).filter((item): item is ControlChoice => Boolean(item));
        const payload = treeEvent(next, chosen, String(option.pathSeparator || ' / '));
        if (control.patch({ selectValue: next, selectedLabel: payload.label }, 'selectValue')) void control.emit(payload);
    };
    return <div className="screen-input-control screen-tree-control" style={{ fontSize: Number(option.fontSize || 14), fontWeight: String(option.fontWeight || '400'), color: String(option.textColor || 'inherit'), backgroundColor: String(option.bgColor || 'transparent'), border: `${Number(option.borderWidth || 0)}px solid ${String(option.borderColor || 'transparent')}`, borderRadius: Number(option.borderRadius || 0) }}><Menu onOpenChange={open => { if (!open) setSearch(''); }}><MenuTrigger asChild><Button variant="secondary" className="screen-choice-trigger" disabled={!control.canInteract} aria-label="树选择器"><span>{label || String(option.allLabel || '请选择')}</span><span aria-hidden="true">⌄</span></Button></MenuTrigger>
        <MenuContent className="screen-choice-menu" aria-label="树节点候选">{Boolean(option.filterable) && <Input aria-label="搜索树节点" placeholder="搜索节点" value={search} onChange={event => setSearch(event.target.value)} onKeyDown={event => { if (!['Escape', 'Tab'].includes(event.key)) event.stopPropagation(); }} />}
            {Boolean(option.showAll && !option.multiple) && <MenuItem onSelect={() => choose()}>{String(option.allLabel || '全部')}</MenuItem>}
            {Boolean(option.clearable) && <MenuItem onSelect={() => choose(undefined, true)}>清空选择</MenuItem>}
            <div className="screen-control-tree">{nodes.filter(visible).map(node => <div className="screen-tree-node" key={choiceKey(node.value)} style={{ paddingInlineStart: Number(node.depth || 0) * 12 }}>
                {node.branch && <Button size="sm" variant="ghost" aria-label={'展开 ' + node.label} aria-expanded={isExpanded(node)} onClick={() => setExpanded(previous => ({ ...previous, [String(node.value)]: !isExpanded(node) }))}>{isExpanded(node) ? '⌄' : '›'}</Button>}
                <MenuItem disabled={Boolean(option.leafOnly && node.branch && !(option.multiple && option.cascade))} onSelect={event => { if (option.multiple) event.preventDefault(); choose(node); }} aria-checked={option.multiple && selection.indeterminate.has(String(node.value)) ? 'mixed' : selection.checked.has(String(node.value))} role={option.multiple ? 'menuitemcheckbox' : 'menuitemradio'}>{selection.indeterminate.has(String(node.value)) ? <span aria-hidden="true">− </span> : selection.checked.has(String(node.value)) && <span aria-hidden="true">✓ </span>}{node.label}</MenuItem>
            </div>)}</div><ControlMessage message={error || (!nodes.length ? '暂无节点' : '')} />
        </MenuContent></Menu><ControlMessage message={control.error} /></div>;
}
