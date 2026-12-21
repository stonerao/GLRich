import { useEffect, useMemo, useState, type HTMLAttributes, type MouseEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Button, Checkbox, IconButton, Input, Menu, MenuContent, MenuItem, MenuTrigger, Spinner } from '@w3d/ui';
import { ChevronDown, ChevronRight, Folder, FolderOpen, FolderPlus, MoreHorizontal, Search, Trash2 } from 'lucide-react';
import { readToken } from '../../../api/client';
import { fetchCategories } from '../../../api/dataset-categories';
import type { Dataset } from '../DatasetDirectory';
import { DatasetDeleteDialog } from '../DeleteDialog';
import { useAction, useResource } from '../useResource';
import { CategoryDialog, transferDatasets, type CategoryOperation, type DatasetTransfer } from './CategoryDialog';
import { categoryTree, normalizeCategorySearch, type CategoryNode } from './tree';
import { useDatasetDrag } from './useDatasetDrag';
import './styles.css';

export interface CategoryManagement { canManage: boolean; editable: (item: Dataset) => boolean; refresh: () => void }
export interface CategoryColumns {
    path: (item: Dataset) => string; select?: (item: Dataset) => ReactNode; selectPage?: (items: Dataset[]) => ReactNode;
    rowProps?: (item: Dataset) => HTMLAttributes<HTMLTableRowElement> | undefined;
    transferActions?: (item: Dataset) => ReactNode;
}
const keyOf = (item: Dataset) => item.kind + ':' + item.value.id;
function datasetTransfer(kind: DatasetTransfer['kind'], rows: Dataset[]): DatasetTransfer {
    const items = rows.map(item => ({ kind: item.kind, id: item.value.id! }));
    return kind === 'copy' ? { kind, items, requestId: crypto.randomUUID() } : { kind, items };
}

export function CategoryBrowser({ items, management, children, toolbar, changePage, ready }: {
    items: Dataset[]; management?: CategoryManagement; ready: boolean; changePage: () => void;
    toolbar: (deleteAction: ReactNode) => ReactNode;
    children: (visible: Dataset[], columns: CategoryColumns) => ReactNode;
}) {
    const categories = useResource(readToken(), fetchCategories);
    const tree = useMemo(() => categoryTree(categories.data || []), [categories.data]);
    const [categorySearch, setCategorySearch] = useState('');
    const query = normalizeCategorySearch(categorySearch);
    const matchesPath = (path: string) => normalizeCategorySearch(path).includes(query);
    const branches = query ? [...tree.nodes.values()].filter(node => matchesPath(node.path)) : tree.roots;
    const shortcuts = [['all', '全部数据集'], ['unfiled', '未分类']].filter(([, label]) => matchesPath(label));
    const [scope, setScope] = useState('all'), [collapsed, setCollapsed] = useState(new Set<string>());
    const [selected, setSelected] = useState(new Set<string>()), [operation, setOperation] = useState<CategoryOperation>();
    const [removing, setRemoving] = useState<Dataset[]>();
    const [notice, setNotice] = useState('');
    const transferAction = useAction();
    const [context, setContext] = useState<{ x: number; y: number; node?: CategoryNode; origin: HTMLElement } | null>(null);
    const active = tree.nodes.get(scope);
    const current = active?.id || (scope === 'unfiled' ? scope : 'all');
    const counts = new Map<string, number>();
    const visible = items.filter(item => {
        const id = item.value.categoryId;
        const ancestors = id ? tree.nodes.get(id)?.ancestors ?? [] : ['unfiled'];
        for (const ancestor of ancestors) counts.set(ancestor, (counts.get(ancestor) || 0) + 1);
        return current === 'all' || ancestors.includes(current);
    });
    const picked = management?.canManage ? visible.filter(item => selected.has(keyOf(item)) && management.editable(item)) : [];
    function choose(next: string) { setScope(next); setSelected(new Set()); setNotice(''); changePage(); }
    function transferred(op: DatasetTransfer, target?: string | null) {
        const path = target && tree.nodes.get(target)?.path || '未分类';
        setNotice(`已将 ${op.items.length} 个数据集${op.kind === 'copy' ? '复制' : '移动'}到「${path}」`);
        setSelected(new Set());
        management?.refresh();
    }
    const drag = useDatasetDrag((rows, target, copy) => {
        const op = datasetTransfer(copy ? 'copy' : 'assign', rows);
        setNotice('');
        void transferAction.run(async () => {
            try { await transferDatasets(op, target); }
            catch (reason) {
                setOperation({ ...op, target, error: reason instanceof Error ? reason.message : '操作失败，请重试' });
                return;
            }
            transferred(op, target);
        });
    });
    const canTransfer = management?.canManage && ready && Boolean(categories.data) && !transferAction.busy;
    useEffect(() => {
        const id = drag.hover;
        if (query || !id || !collapsed.has(id)) return;
        const timer = window.setTimeout(() => setCollapsed(previous => {
            const next = new Set(previous); next.delete(id); return next;
        }), 600);
        return () => window.clearTimeout(timer);
    }, [drag.hover, collapsed, query]);
    function openContext(event: MouseEvent<HTMLElement>, id: string, node?: CategoryNode) {
        if (!management?.canManage) return;
        event.preventDefault();
        const origin = event.currentTarget.querySelector<HTMLButtonElement>('button[aria-pressed]') ?? event.currentTarget;
        const bounds = origin.getBoundingClientRect();
        const point = event.clientX || event.clientY ? { x: event.clientX, y: event.clientY } : { x: bounds.left, y: bounds.bottom };
        if (current !== id) choose(id);
        setContext({ ...point, node, origin });
    }
    function categoryActions(node?: CategoryNode) {
        return <>
            <MenuItem onSelect={() => setOperation({ kind: 'create', parent: node })}>{node ? '新建子分类' : '新建一级分类'}</MenuItem>
            {node && <>
                <MenuItem onSelect={() => setOperation({ kind: 'rename', node })}>重命名</MenuItem>
                <MenuItem onSelect={() => setOperation({ kind: 'move', node })}>移动分类</MenuItem>
                <MenuItem danger onSelect={() => setOperation({ kind: 'delete', node })}>删除空分类</MenuItem>
            </>}
        </>;
    }
    function toggle(rows: Dataset[], check: boolean) {
        setSelected(previous => {
            const next = new Set(previous);
            for (const row of rows) { if (check) next.add(keyOf(row)); else next.delete(keyOf(row)); }
            return next;
        });
    }
    function renderBranch(node: CategoryNode): ReactNode {
        const expandable = !query && node.children.length > 0;
        const open = expandable && !collapsed.has(node.id), Icon = node.id === current ? FolderOpen : Folder;
        return <li key={node.id}><div className="dataset-category-row" {...(canTransfer && drag.targetProps(node.id))} onContextMenu={event => openContext(event, node.id, node)}>
            {expandable && <IconButton size="sm" label={(open ? '收起 ' : '展开 ') + node.name} aria-expanded={open}
                onClick={() => setCollapsed(old => { const next = new Set(old); if (open) next.add(node.id); else next.delete(node.id); return next; })}>
                {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}</IconButton>}
            <Button size="sm" variant="ghost" title={node.path} aria-pressed={current === node.id} onClick={() => {
                if (query && node.parentId) setCollapsed(previous => {
                    const next = new Set(previous);
                    for (const ancestor of node.ancestors) if (ancestor !== node.id) next.delete(ancestor);
                    return next;
                });
                choose(node.id);
            }}>
                <Icon size={15} /><span>{query ? node.path : node.name}</span>{ready && <small>{counts.get(node.id) || 0}</small>}</Button></div>
            {open && <ul>{node.children.map(renderBranch)}</ul>}</li>;
    }
    const columns: CategoryColumns = { path: item => item.value.categoryId ? tree.nodes.get(item.value.categoryId)?.path || '分类已变更' : '未分类' };
    if (management?.canManage) {
        columns.rowProps = item => canTransfer && management.editable(item) ? drag.rowProps(selected.has(keyOf(item)) ? picked : [item]) : undefined;
        columns.transferActions = item => <>
            <MenuItem disabled={!canTransfer} onSelect={() => setOperation(datasetTransfer('assign', [item]))}>移动到…</MenuItem>
            <MenuItem disabled={!canTransfer} onSelect={() => setOperation(datasetTransfer('copy', [item]))}>复制到…</MenuItem>
        </>;
        columns.select = item => <Checkbox aria-label={'选择 ' + (item.kind === 'model' ? item.value.modelName : item.value.accessName) + ' · ' + columns.path(item)}
            checked={selected.has(keyOf(item))} disabled={!management.editable(item)} onCheckedChange={v => toggle([item], v === true)} />;
        columns.selectPage = rows => {
            const writable = rows.filter(management.editable), n = writable.filter(row => selected.has(keyOf(row))).length;
            const checked = n > 0 && n < writable.length ? 'indeterminate' : n > 0;
            return <Checkbox aria-label="选择本页可管理的数据集" disabled={!writable.length}
                checked={checked} onCheckedChange={v => toggle(writable, v === true)} />;
        };
    }
    return <>
        {toolbar(management?.canManage && <Button variant="danger" disabled={!ready || !picked.length}
            onClick={() => setRemoving(picked)}><Trash2 size={16} />删除所选{picked.length > 0 && '（' + picked.length + '）'}</Button>)}
        <div className="dataset-category-layout">
        <aside className="dataset-category-sidebar"><header><strong>数据集分类</strong>
            {management?.canManage && <Button size="sm" disabled={!categories.data} aria-label={active ? '新建子分类' : '新建一级分类'}
                onClick={() => setOperation({ kind: 'create', parent: active })}>
                <FolderPlus size={15} />{active ? '新建子分类' : '新建分类'}</Button>}</header>
            <div className="search-field dataset-category-search"><Search size={15} aria-hidden="true" /><Input type="search" aria-label="搜索分类" placeholder="搜索分类名称或路径"
                data-staged-draft-ignore value={categorySearch} onChange={event => setCategorySearch(event.target.value)} /></div>
            <nav aria-label="数据集分类" data-searching={query ? true : undefined}><ul>{shortcuts.map(([id, label]) => <li className="dataset-category-row" key={id}
                {...(canTransfer && id === 'unfiled' && drag.targetProps(id))} onContextMenu={event => openContext(event, id)}>
                <Button variant="ghost" size="sm" aria-pressed={current === id} onClick={() => choose(id)}><span>{label}</span>
                    {ready && <small>{id === 'all' ? items.length : counts.get(id) || 0}</small>}</Button></li>)}{branches.map(renderBranch)}</ul>
                {query && categories.data && !shortcuts.length && !branches.length && <p role="status" className="muted">没有匹配的分类</p>}</nav>
        </aside>
        <section className="dataset-category-list"><header><strong>{active?.path ?? (current === 'all' ? '全部数据集' : '未分类')}</strong>
            {active && management?.canManage && <Menu><MenuTrigger asChild><IconButton label="分类操作"><MoreHorizontal size={16} /></IconButton></MenuTrigger>
                <MenuContent>{categoryActions(active)}</MenuContent></Menu>}
            {management?.canManage && <div className="dataset-category-batch">
                <Button size="sm" disabled={!canTransfer || !picked.length} onClick={() => setOperation(datasetTransfer('assign', picked))}>移动所选{picked.length > 0 && '（' + picked.length + '）'}</Button>
                <Button size="sm" disabled={!canTransfer || !picked.length} onClick={() => setOperation(datasetTransfer('copy', picked))}>复制所选{picked.length > 0 && '（' + picked.length + '）'}</Button>
            </div>}</header>
            {(notice || transferAction.busy) && <p role="status" className="dataset-transfer-status">{transferAction.busy ? '正在处理数据集…' : notice}</p>}
            {categories.error ? <p role="alert" className="form-error">{categories.error} <Button onClick={categories.reload}>重试</Button></p> :
                categories.loading ? <Spinner showLabel label="读取分类" /> : children(visible, columns)}
        </section>
        {context && management?.canManage && <Menu open modal={false} onOpenChange={open => { if (!open) setContext(null); }}>
            {createPortal(<MenuTrigger asChild><button type="button" tabIndex={-1} aria-hidden="true" className="dataset-category-menu-anchor"
                style={{ left: context.x, top: context.y }} /></MenuTrigger>, document.body)}
            <MenuContent aria-label="分类快捷菜单" align="start" sideOffset={0} collisionPadding={8}
                onEscapeKeyDown={() => context.origin.focus({ preventScroll: true })} onCloseAutoFocus={event => event.preventDefault()}>
                {categoryActions(context.node)}
            </MenuContent>
        </Menu>}
        {operation && management?.canManage && <CategoryDialog operation={operation} nodes={tree.nodes} close={() => setOperation(undefined)} done={next => {
            if (operation.kind === 'assign' || operation.kind === 'copy') transferred(operation, next);
            else { categories.reload(); setCollapsed(new Set()); if (next) choose(next); }
            setOperation(undefined);
        }} />}
        </div>
        {removing && management?.canManage && <DatasetDeleteDialog items={removing} close={() => setRemoving(undefined)} done={() => {
            setRemoving(undefined); setSelected(new Set()); management.refresh();
        }} />}
    </>;
}
