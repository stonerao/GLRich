import { useId } from 'react';
import { ChevronDown, ChevronRight, Folder, FolderOpen, FolderPlus, MoreHorizontal, Pencil, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { pageVariableGroupKey, pageVariableGroupPath, pageVariableLabel, pageVariableName, type VariableDefinition, type VariableRuntime } from '@w3d/variables';
import { Button, IconButton, Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from '@w3d/ui';
import type { VariableGroupRequest } from './GroupDialog';

type VariableRow = { value: VariableDefinition; index: number };
type GroupNode = { groups: (readonly string[])[]; variables: VariableRow[] };
type VariableActions = {
    edit: (row: VariableRow) => void;
    reset: (row: VariableRow) => void;
    remove: (row: VariableRow, trigger: HTMLElement | null) => void;
};

function treeNodes(groups: readonly (readonly string[])[], variables: readonly VariableDefinition[]) {
    const nodes = new Map<string, GroupNode>();
    const ensureGroup = (path: readonly string[]) => {
        const key = pageVariableGroupKey(path);
        const group = nodes.get(key) ?? { groups: [], variables: [] };
        nodes.set(key, group);
        return group;
    };
    for (const path of groups) ensureGroup(path.slice(0, -1)).groups.push(path);
    variables.forEach((value, index) => ensureGroup(pageVariableGroupPath(value)).variables.push({ value, index }));
    return nodes;
}

function VariableItem({ row, actions, runtime, disabled, removing }: {
    row: VariableRow;
    actions: VariableActions;
    runtime?: VariableRuntime;
    disabled: boolean;
    removing?: string;
}) {
    const detail = useId(), triggerId = detail + '-actions';
    const { value: variable } = row, name = pageVariableName(variable), label = pageVariableLabel(variable);
    const value = JSON.stringify(variable.value), live = JSON.stringify(runtime?.getValue(variable.ref));
    return <li className="page-variable-row">
        <Button variant="ghost" className="page-variable-open" aria-label={'编辑 ' + label} aria-haspopup="dialog"
            aria-describedby={`${detail}-type ${detail}-value`} disabled={disabled} onClick={() => actions.edit(row)}>
            <span className="page-variable-identity">
                <strong title={name}>{name}</strong>
                <small id={detail + '-type'}>{variable.type}</small>
            </span>
            <span id={detail + '-value'} className="page-variable-value" title={value}>
                <span className="mogl-visually-hidden">当前值</span><code>{value}</code>
            </span>
            {live !== undefined && live !== value && <small className="page-variable-runtime">运行值 <code title={live}>{live}</code></small>}
        </Button>
        <Menu>
            <MenuTrigger asChild><IconButton id={triggerId} size="sm" variant="ghost" label={'更多操作 ' + label} disabled={disabled}>
                <MoreHorizontal size={15} aria-hidden="true" />
            </IconButton></MenuTrigger>
            <MenuContent align="end" onCloseAutoFocus={event => { if (removing === variable.id) event.preventDefault(); }}>
                <MenuItem onSelect={() => actions.reset(row)}><RotateCcw size={14} aria-hidden="true" />重置为默认值</MenuItem>
                <MenuSeparator />
                <MenuItem danger onSelect={() => actions.remove(row, document.getElementById(triggerId))}><Trash2 size={14} aria-hidden="true" />删除变量</MenuItem>
            </MenuContent>
        </Menu>
    </li>;
}

export function VariableTree({ groups, variables, collapsed, toggle, disabled, runtime, actions, removing, add, openGroup }: {
    groups: readonly (readonly string[])[];
    variables: readonly VariableDefinition[];
    collapsed: ReadonlySet<string>;
    toggle: (key: string) => void;
    disabled: boolean;
    runtime?: VariableRuntime;
    actions: VariableActions;
    removing?: string;
    add: (path: readonly string[]) => void;
    openGroup: (request: VariableGroupRequest) => void;
}) {
    const nodes = treeNodes(groups, variables);
    const render = (path: readonly string[]) => {
        const node = nodes.get(pageVariableGroupKey(path));
        if (!node) return <p className="page-variable-group-empty muted">暂无变量</p>;
        return <ul className={path.length ? 'page-variable-branch' : 'page-variable-list'} aria-label={path.join(' / ') || '页面变量列表'}>
            {node.groups.map(group => {
                const name = group.at(-1), key = pageVariableGroupKey(group), label = group.join(' / ');
                const expanded = !collapsed.has(key);
                return <li key={key} className="page-variable-group">
                    <div className="page-variable-group-row">
                        <Button variant="ghost" className="page-variable-group-toggle" aria-label={'分组 ' + label} aria-expanded={expanded} onClick={() => toggle(key)}>
                            {expanded ? <ChevronDown size={13} aria-hidden="true" /> : <ChevronRight size={13} aria-hidden="true" />}
                            {expanded ? <FolderOpen size={15} aria-hidden="true" /> : <Folder size={15} aria-hidden="true" />}
                            <span title={label}>{name}</span>
                        </Button>
                        <Menu>
                            <MenuTrigger asChild><IconButton size="sm" variant="ghost" label={'分组操作 ' + label} disabled={disabled}><MoreHorizontal size={15} aria-hidden="true" /></IconButton></MenuTrigger>
                            <MenuContent align="end">
                                <MenuItem onSelect={() => add(group)}><Plus size={14} aria-hidden="true" />添加变量</MenuItem>
                                <MenuItem onSelect={() => openGroup({ mode: 'create', path: group })}><FolderPlus size={14} aria-hidden="true" />新建子分组</MenuItem>
                                <MenuItem onSelect={() => openGroup({ mode: 'edit', path: group })}><Pencil size={14} aria-hidden="true" />编辑分组</MenuItem>
                                <MenuSeparator />
                                <MenuItem danger onSelect={() => openGroup({ mode: 'delete', path: group })}><Trash2 size={14} aria-hidden="true" />删除分组</MenuItem>
                            </MenuContent>
                        </Menu>
                    </div>
                    {expanded && render(group)}
                </li>;
            })}
            {node.variables.map(row => <VariableItem key={row.value.id} row={row} actions={actions} runtime={runtime} disabled={disabled} removing={removing} />)}
        </ul>;
    };
    return render([]);
}
