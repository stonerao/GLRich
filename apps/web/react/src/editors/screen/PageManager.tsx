import { memo, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, Copy, CornerDownRight, Eye, File, Folder, FolderInput, FolderPlus, Home, MonitorPlay, MoreHorizontal, Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react';
import type { ScreenSession } from '@w3d/screen-core';
import { Button, Checkbox, Dialog, DialogContent, EmptyState, FieldRow, IconButton, Input, Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger, NumericField, PanelHeader, Select, Spinner, Textarea } from '@w3d/ui';
import { fetchProject, type PageFolder, type Project, type ProjectPage } from '../../api/projects';
import { copyProjectPage, createProjectPage, removeProjectPage, saveProjectPageTree, setProjectHomePage, updateProjectPage } from '../../api/pages';
import { pageDemoModeEnabled, setPageDemoMode } from './pages/demo';
import { buildPageTree, expandedFoldersKey, planPageDrop, readExpandedFolders, type PageDropTarget, type PageTreeNode } from './pages/tree';
import { usePageTreeDrag } from './pages/usePageTreeDrag';
import { ApiError } from '../../api/client';
import { createPageOperation, type PageOperation } from './pages/operation';
import { usePageManagerUi } from './pages/scope';
import { useScreenNavigationGuard } from './plan/points/navigation';
import { findSubrouteViewport } from './subroutes/model';
import { prefetchEditorPage } from '../../app/editor-loaders';
import { prepareScreenPage } from './route-resource';
import { desktopTabs, workspaceHref } from '../../desktop/tabs';
import { projectEditorUrl } from '../../features/projects/routes';

type PageDialog = { mode: 'create' | 'subroute' | 'edit' | 'move' | 'copy' | 'home' | 'delete'; page?: ProjectPage };
type FolderDialog = { mode: 'create' | 'edit' | 'delete'; folder?: PageFolder };
type PageOperationOwner = ReturnType<ScreenSession['lockForPageOperation']>;

function DemoMenuLabel({ page, pageUid, session }: { page: ProjectPage; pageUid: string; session: ScreenSession }) {
    return pageDemoModeEnabled(page, pageUid, session) ? '取消演示页面' : '设为演示页面';
}

const noPages: ProjectPage[] = [], noFolders: PageFolder[] = [];
const pageIcons = {
    page: <File size={13} />, home: <Home size={13} />, child: <CornerDownRight size={13} />,
    folder: <Folder size={14} />, expanded: <ChevronDown size={12} />, collapsed: <ChevronRight size={12} />,
};

// 切页时仅禁用菜单入口，保留整棵目录的菜单实例。展开项仍使用当前页面的回调。
const PageTreeMenu = memo(function PageTreeMenu({ id, label, disabled, select, children }: {
    id: string; label: string; disabled: boolean; select: (id: string) => void; children: ReactNode;
}) {
    const menu = useMemo(() => <Menu onOpenChange={open => select(open ? id : '')}>
        <MenuTrigger asChild><IconButton label={label} size="sm" variant="ghost"><MoreHorizontal size={13} /></IconButton></MenuTrigger>
        {children}
    </Menu>, [id, label, select, children]);
    return <fieldset role="presentation" disabled={disabled} inert={disabled || undefined} style={{ display: 'contents' }}>{menu}</fieldset>;
});

export const PageManager = memo(function PageManager({ project, displayedPages, pageUid, session, lockSessionId, onChanged, onSwitch, onDeleted, onError, onBusyChange, onPreview, onSubrouteCreated, prepareSave, switching = false }: {
    project: Project; displayedPages?: ProjectPage[]; pageUid: string; session: ScreenSession; lockSessionId?: string; onChanged: (project: Project) => void;
    onSwitch: (pageUid: string) => void; onDeleted: (pageUid?: string) => void; onError: (message: string) => void;
    onBusyChange?: (busy: boolean) => void;
    onPreview?: (pageUid: string) => void;
    onSubrouteCreated: () => void;
    prepareSave?: () => Promise<void>;
    switching?: boolean;
}) {
    const [dialog, setDialog] = useState<PageDialog | null>(null), [folderDialog, setFolderDialog] = useState<FolderDialog | null>(null);
    const [name, setName] = useState(''), [description, setDescription] = useState(''), [folder, setFolder] = useState('root');
    const [width, setWidth] = useState(1920), [height, setHeight] = useState(1080);
    const [pageRole, setPageRole] = useState<'display' | 'control'>('display');
    const [isHome, setIsHome] = useState(false);
    const { query, setQuery, createRequested, clearCreate } = usePageManagerUi();
    const navigationGuard = useScreenNavigationGuard();
    const [selectedFolder, setSelectedFolder] = useState<string | null>(null);
    const [expanded, setExpanded] = useState(() => readExpandedFolders(project.id));
    const [operating, setBusy] = useState(false), [error, setError] = useState('');
    const busy = operating || switching;
    const [copied, setCopied] = useState<string | null>(null), [renaming, setRenaming] = useState(''), [renameValue, setRenameValue] = useState('');
    const renameDraft = useRef<{ page: ProjectPage; value: string } | null>(null);
    const [pendingUid, setPendingUid] = useState('');
    const [activeMenu, setActiveMenu] = useState('');
    const pendingSelect = useRef<(() => void) | null>(null);
    const preparing = useRef<(() => void) | null>(null);
    useEffect(() => () => { preparing.current?.(); preparing.current = null; }, [session, switching]);
    const cancelSelect = useCallback(() => {
        pendingSelect.current?.();
        pendingSelect.current = null;
        setPendingUid('');
    }, []);
    const operation = useRef<PageOperation | null>(null);
    useEffect(() => () => { operation.current?.abort(); pendingSelect.current?.(); }, [session]);
    useEffect(() => { cancelSelect(); }, [session, switching, operating, cancelSelect]);
    const folders = project.pageFolders ?? noFolders, pages = project.pages ?? noPages;
    const tree = useMemo(() => buildPageTree(folders, displayedPages ?? pages, query), [folders, displayedPages, pages, query]);
    const { pagesByUid, defaults } = useMemo(() => {
        const pagesByUid = new Map(pages.map(page => [page.pageUid, page]));
        const defaults = new Map<string, ProjectPage>();
        for (const child of pages) {
            const parent = child.parentPageUid;
            if (!parent) continue;
            const previous = defaults.get(parent), chosen = pagesByUid.get(parent)?.defaultChildPageUid;
            if (!previous || child.pageUid === chosen || (previous.pageUid !== chosen && (child.sortOrder ?? 0) < (previous.sortOrder ?? 0)))
                defaults.set(parent, child);
        }
        return { pagesByUid, defaults };
    }, [pages]);
    const changeExpanded = (next: Set<string>) => {
        setExpanded(next);
        try { localStorage.setItem(expandedFoldersKey(project.id), JSON.stringify([...next])); }
        catch { onError('目录展开状态无法保存在当前浏览器中'); }
    };
    const revealFolder = (folderId: string | null, treeFolders = folders) => {
        const next = new Set(expanded), visited = new Set<string>();
        let current = treeFolders.find(item => item.id === folderId);
        while (current && !visited.has(current.id)) { visited.add(current.id); next.add(current.id); current = treeFolders.find(item => item.id === current?.parentId); }
        changeExpanded(next);
    };
    const excluded = new Set(folderDialog?.folder ? [folderDialog.folder.id] : []);
    let previous = -1;
    while (previous !== excluded.size) { previous = excluded.size; for (const item of folders) if (item.parentId && excluded.has(item.parentId)) excluded.add(item.id); }
    const folderOptions = [{ value: 'root', label: '项目根目录' }, ...folders.filter(item => !excluded.has(item.id)).map(item => ({ value: item.id, label: item.name }))];
    const openPage = useCallback((next: PageDialog, parentId = selectedFolder) => {
        setName(next.mode === 'subroute' ? '新子页面' : next.page?.pageName || '新页面');
        setDescription(next.mode === 'subroute' ? '' : next.page?.description || '');
        setFolder(next.page ? next.page.folderId || 'root' : parentId || 'root'); setPageRole('display'); setIsHome(false);
        const canvas = session.getSnapshot().document.editCanvasConfig;
        const current = next.page?.pageUid === pageUid;
        setWidth(current ? canvas.width : next.page?.width || canvas.width); setHeight(current ? canvas.height : next.page?.height || canvas.height); setError(''); setDialog(next);
    }, [selectedFolder, session, pageUid]);
    useEffect(() => { if (createRequested) { clearCreate(); openPage({ mode: 'create' }); } }, [createRequested, clearCreate, openPage]);
    const openFolder = (next: FolderDialog, parentId = selectedFolder) => { setName(next.folder?.name || '新文件夹'); setFolder(next.folder ? next.folder.parentId || 'root' : parentId || 'root'); setError(''); setFolderDialog(next); };
    const refresh = async (op: PageOperation) => { const next = await op.run(signal => fetchProject(project.id, signal)); onChanged(next); return next; };
    const perform = async (action: (op: PageOperation, owner: PageOperationOwner) => Promise<(() => void) | void>, prepare?: () => Promise<void>) => {
        if (switching || operation.current) return;
        const op = createPageOperation(); operation.current = op;
        setBusy(true); onBusyChange?.(true); setError(''); onError('');
        let owner: PageOperationOwner | undefined;
        let after: (() => void) | void = undefined;
        try {
            if (prepare) await op.run(prepare);
            const lease = session.lockForPageOperation(); owner = lease;
            op.signal.addEventListener('abort', lease.release, { once: true });
            await op.run(() => lease.waitForSave());
            after = await action(op, lease);
        }
        catch (reason) {
            if (!op.signal.aborted) {
                const message = reason instanceof ApiError && (reason.status === 0 || reason.status >= 500) ? '页面操作结果尚未确认，请重新加载工程核对' : reason instanceof Error ? reason.message : '页面操作失败';
                setError(message); onError(message);
            }
        } finally {
            if (owner) { op.signal.removeEventListener('abort', owner.release); owner.release(); }
            if (operation.current === op) operation.current = null;
            if (!op.signal.aborted) { setBusy(false); onBusyChange?.(false); }
        }
        if (!op.signal.aborted) after?.();
    };
    const startRename = (page: ProjectPage) => {
        cancelSelect();
        renameDraft.current = { page, value: page.pageName }; setRenameValue(page.pageName); setRenaming(page.pageUid);
    };
    const finishRename = () => {
        const draft = renameDraft.current; renameDraft.current = null; setRenaming('');
        if (!draft) return;
        const pageName = draft.value.trim();
        if (!pageName) { onError('页面名称不能为空'); return; }
        if (pageName === draft.page.pageName) return;
        void perform(async op => {
            const receipt = await op.run(signal => updateProjectPage({ projectId: project.id, pageUid: draft.page.pageUid, pageName, expectedRevision: session.getSnapshot().draftRevision }, signal));
            session.adoptRevision(receipt.draftRevision); await refresh(op);
        });
    };
    const toggleDemo = (page: ProjectPage) => { void perform(async (op, owner) => {
        await setPageDemoMode(project.id, pageUid, page, session, !pageDemoModeEnabled(page, pageUid, session), op.signal, owner);
        await refresh(op);
    }); };
    const savePage = () => { if (!dialog || (dialog.mode !== 'delete' && !name.trim())) return; void perform(async (op, owner) => {
        if (dialog.mode === 'delete' && dialog.page) {
            if (dialog.page.pageUid === pageUid) navigationGuard?.assertPointClean();
            const receipt = await op.run(signal => removeProjectPage(project.id, dialog.page!.pageUid, session.getSnapshot().draftRevision,
                dialog.page!.pageUid === pageUid ? lockSessionId : undefined, signal)); session.adoptRevision(receipt.draftRevision);
            const next = await refresh(op); setDialog(null);
            if (dialog.page.pageUid === pageUid) return () => onDeleted(dialog.page?.parentPageUid || next.pages?.find(page => page.isHome === 1)?.pageUid || next.pages?.[0]?.pageUid);
        } else if (dialog.mode === 'copy' && dialog.page) {
            if (dialog.page.pageUid === pageUid) await op.run(() => owner.save());
            const receipt = await op.run(signal => copyProjectPage(project.id, dialog.page!.pageUid, session.getSnapshot().draftRevision, signal)); session.adoptRevision(receipt.draftRevision);
            await refresh(op); setDialog(null); setCopied(receipt.pageUid);
        } else if (dialog.mode === 'home' && dialog.page) {
            const receipt = await op.run(signal => setProjectHomePage(project.id, dialog.page!.pageUid, session.getSnapshot().draftRevision, signal)); session.adoptRevision(receipt.draftRevision);
            await refresh(op); setDialog(null);
        } else if (dialog.mode === 'subroute' && dialog.page) {
            const parent = dialog.page, editingParent = parent.pageUid === pageUid;
            if (editingParent) await op.run(() => owner.save());
            const receipt = await op.run(signal => createProjectPage({
                projectId: project.id, pageName: name.trim(), description, width, height,
                parentPageUid: parent.pageUid, expectedRevision: session.getSnapshot().draftRevision,
                lockSessionId: editingParent ? lockSessionId : undefined,
            }, signal));
            const next = await refresh(op);
            const parentContent = next.pages?.find(item => item.pageUid === parent.pageUid)?.contentJson;
            revealFolder(parent.folderId || null); setQuery(''); setDialog(null);
            return () => {
                if (!editingParent || !parentContent || !session.refreshSaved(parentContent, next.draftRevision ?? receipt.draftRevision)) {
                    session.adoptRevision(receipt.draftRevision);
                }
                if (editingParent) {
                    const viewport = findSubrouteViewport(session.getSnapshot().document);
                    if (viewport) session.select([viewport.id]);
                } else onSwitch(parent.pageUid);
                onSubrouteCreated();
            };
        } else if (dialog.mode === 'create') {
            const receipt = await op.run(signal => createProjectPage({ projectId: project.id, pageName: name.trim(), description, width, height, folderId: folder === 'root' ? null : folder, pageRole, isHome: pageRole === 'control' ? 0 : Number(isHome), inheritProjectResponsive: true, expectedRevision: session.getSnapshot().draftRevision }, signal));
            session.adoptRevision(receipt.draftRevision); revealFolder(folder === 'root' ? null : folder); await refresh(op); setDialog(null); setQuery(''); return () => onSwitch(receipt.pageUid);
        } else if (dialog.mode === 'move' && dialog.page) {
            const receipt = await op.run(signal => updateProjectPage({ projectId: project.id, pageUid: dialog.page!.pageUid, folderId: folder === 'root' ? null : folder, expectedRevision: session.getSnapshot().draftRevision }, signal));
            session.adoptRevision(receipt.draftRevision); revealFolder(folder === 'root' ? null : folder); await refresh(op); setDialog(null);
        } else if (dialog.page) {
            const current = dialog.page.pageUid === pageUid;
            const receipt = await op.run(signal => updateProjectPage({ projectId: project.id, pageUid: dialog.page!.pageUid, pageName: name.trim(), description, width, height, folderId: folder === 'root' ? null : folder,
                expectedRevision: session.getSnapshot().draftRevision, lockSessionId: current ? lockSessionId : undefined }, signal));
            session.adoptRevision(receipt.draftRevision);
            if (current) owner.execute({ label: '修改页面尺寸' }, draft => { draft.editCanvasConfig.width = width; draft.editCanvasConfig.height = height; });
            await refresh(op); setDialog(null);
        }
    }, dialog.mode === 'subroute' && dialog.page?.pageUid === pageUid ? prepareSave : undefined); };
    const chooseDefault = (parent: ProjectPage, child: ProjectPage) => { void perform(async op => {
        const receipt = await op.run(signal => updateProjectPage({
            projectId: project.id, pageUid: parent.pageUid, defaultChildPageUid: child.pageUid,
            expectedRevision: session.getSnapshot().draftRevision,
        }, signal));
        session.adoptRevision(receipt.draftRevision); await refresh(op);
    }); };
    const saveFolder = () => { if (!folderDialog || (folderDialog.mode !== 'delete' && !name.trim())) return; void perform(async op => {
        const map = Object.fromEntries(pages.map(page => [page.id, page.folderId || null]));
        let next: PageFolder[];
        if (folderDialog.mode === 'delete' && folderDialog.folder) {
            const removed = folderDialog.folder;
            next = folders.filter(item => item.id !== removed.id).map(item => item.parentId === removed.id ? { ...item, parentId: removed.parentId || null } : item);
            for (const [id, owner] of Object.entries(map)) if (owner === removed.id) map[id] = removed.parentId || null;
        } else if (folderDialog.mode === 'create') next = [...folders, { id: crypto.randomUUID(), name: name.trim(), parentId: folder === 'root' ? null : folder, order: folders.length }];
        else next = folders.map(item => item.id === folderDialog.folder?.id ? { ...item, name: name.trim(), parentId: folder === 'root' ? null : folder } : item);
        const receipt = await op.run(signal => saveProjectPageTree({ projectId: project.id, pageFolders: next, pageFolderMap: map,
            expectedRevision: project.draftRevision ?? session.getSnapshot().draftRevision }, signal)); session.adoptRevision(receipt.draftRevision);
        if (folderDialog.mode === 'delete' && selectedFolder === folderDialog.folder?.id) setSelectedFolder(folderDialog.folder?.parentId || null);
        if (folderDialog.mode === 'create') revealFolder(folder === 'root' ? null : folder);
        await refresh(op); setFolderDialog(null); setQuery('');
    }); };
    const pageMoveDisabled = busy || Boolean(query.trim() || renaming);
    const movePage = (sourceUid: string, target: PageDropTarget) => {
        if (pageMoveDisabled || !planPageDrop(pages, folders, sourceUid, target)) return;
        void perform(async op => {
            const latest = await op.run(signal => fetchProject(project.id, signal)), pageFolders = latest.pageFolders || [];
            const move = planPageDrop(latest.pages || [], pageFolders, sourceUid, target);
            if (!move) { onChanged(latest); return; }
            const receipt = await op.run(signal => saveProjectPageTree({
                projectId: project.id, pageFolders, pageFolderMap: move.pageFolderMap, pageOrderMap: move.pageOrderMap,
                expectedRevision: latest.draftRevision ?? session.getSnapshot().draftRevision,
            }, signal));
            session.adoptRevision(receipt.draftRevision);
            if (move.folderId) revealFolder(move.folderId, pageFolders);
            await refresh(op);
        });
    };
    const pageDrag = usePageTreeDrag({ pages: pagesByUid, folders: new Set(folders.map(item => item.id)), disabled: pageMoveDisabled,
        onStart: cancelSelect, onMove: movePage });
    function renderPages(nodes: PageTreeNode[], depth = 0) {
        return nodes.map((node, index) => {
            if (node.type === 'folder') {
                const item = node.folder, open = Boolean(query.trim()) || expanded.has(item.id);
                return <div key={item.id} className="screen-page-folder">
                <div className="screen-page-row" data-selected={selectedFolder === item.id || undefined} style={{ paddingLeft: 8 + depth * 12 }} {...pageDrag.folder(item.id)}>
                    <button className="screen-page-target" disabled={operating} aria-label={'文件夹 ' + item.name} aria-expanded={open} onClick={() => {
                        setSelectedFolder(item.id); const next = new Set(expanded); if (next.has(item.id)) next.delete(item.id); else next.add(item.id); changeExpanded(next);
                    }}>{open ? pageIcons.expanded : pageIcons.collapsed}{pageIcons.folder}<span>{item.name}</span></button>
                    <PageTreeMenu id={'folder:' + item.id} label={'文件夹操作 ' + item.name} disabled={busy} select={setActiveMenu}>
                        {activeMenu === 'folder:' + item.id && <MenuContent><MenuItem onSelect={() => openFolder({ mode: 'create' }, item.id)}><FolderPlus size={13} />新建子文件夹</MenuItem>
                            <MenuItem onSelect={() => openPage({ mode: 'create' }, item.id)}><Plus size={13} />新建页面</MenuItem>
                            <MenuItem onSelect={() => openFolder({ mode: 'edit', folder: item })}><Pencil size={13} />编辑文件夹</MenuItem>
                            <MenuItem danger onSelect={() => openFolder({ mode: 'delete', folder: item })}><Trash2 size={13} />删除文件夹</MenuItem></MenuContent>}
                    </PageTreeMenu>
                </div>{open && renderPages(node.children, depth + 1)}
            </div>;
            }
            const page = pagesByUid.get(node.page.pageUid) ?? node.page, parent = pagesByUid.get(page.parentPageUid || '');
            const isDefault = parent && defaults.get(parent.pageUid) === page;
            const hasChildren = defaults.has(page.pageUid);
            const previous = nodes[index - 1], next = nodes[index + 1];
            return <div key={page.pageUid}><div className="screen-page-row" data-current={page.pageUid === pageUid || undefined} data-selected={pendingUid === page.pageUid || undefined} style={{ paddingLeft: 8 + depth * 12 }} {...pageDrag.page(page.pageUid)}>
                {renaming === page.pageUid ? <Input className="screen-page-rename" aria-label={'重命名页面 ' + page.pageName} autoFocus maxLength={100} value={renameValue} disabled={busy}
                    onFocus={event => event.target.select()} onChange={event => { renameDraft.current = { page, value: event.target.value }; setRenameValue(event.target.value); }}
                    onBlur={finishRename} onKeyDown={event => {
                        if (event.key === 'Enter') { event.preventDefault(); event.stopPropagation(); finishRename(); }
                        if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); renameDraft.current = null; setRenaming(''); }
                    }} /> : <button className="screen-page-target" disabled={operating} aria-current={page.pageUid === pageUid ? 'page' : undefined}
                    onClick={event => {
                        cancelSelect();
                        if (event.detail > 1) return;
                        const select = () => { setSelectedFolder(null); onSwitch(page.pageUid); };
                        if (parent || event.detail === 0 || switching) { select(); return; }
                        if (page.pageUid === pageUid) return;
                        setPendingUid(page.pageUid);
                        const snapshot = session.getSnapshot();
                        const discard = !snapshot.dirty && snapshot.saveState === 'saved' ? prefetchEditorPage(project.id, page.pageUid, (request, actor, signal) => {
                            preparing.current?.();
                            preparing.current = prepareScreenPage(project.id, page.pageUid, request, actor, signal);
                        }) : undefined;
                        const timer = setTimeout(() => {
                            pendingSelect.current = null;
                            setPendingUid('');
                            select();
                            if (discard) setTimeout(discard, 0);
                        }, 220);
                        pendingSelect.current = () => { clearTimeout(timer); discard?.(); };
                    }} onDoubleClick={parent || switching ? undefined : () => startRename(page)}>
                    {node.page.parentPageUid && parent ? pageIcons.child : page.isHome === 1 ? pageIcons.home : pageIcons.page}
                    <span>{page.pageName}</span>{node.page.parentPageUid && isDefault && <small className="muted">默认</small>}</button>}
                <PageTreeMenu id={page.pageUid} label={'页面操作 ' + page.pageName} disabled={busy} select={setActiveMenu}>
                    {activeMenu === page.pageUid && <MenuContent className="screen-page-menu"><MenuItem onSelect={() => openPage({ mode: 'edit', page })}><Pencil size={13} />页面设置</MenuItem>
                        {desktopTabs() && <MenuItem onSelect={() => desktopTabs()?.open(workspaceHref(projectEditorUrl(project, page.pageUid)), project.projectName + ' / ' + page.pageName)}>
                            <Plus size={13} />在新标签页打开</MenuItem>}
                        {!pageMoveDisabled && previous?.type === 'page' && <MenuItem onSelect={() => movePage(page.pageUid, { pageUid: previous.page.pageUid, position: 'before' })}><ArrowUp size={13} />上移页面</MenuItem>}
                        {!pageMoveDisabled && next?.type === 'page' && <MenuItem onSelect={() => movePage(page.pageUid, { pageUid: next.page.pageUid, position: 'after' })}><ArrowDown size={13} />下移页面</MenuItem>}
                        {!parent && page.pageRole !== 'control' && <MenuItem onSelect={() => openPage({ mode: 'subroute', page })}><Plus size={13} />新建子路由</MenuItem>}
                        {parent && <MenuItem disabled={isDefault} onSelect={() => chooseDefault(parent, page)}>设为默认子路由</MenuItem>}
                        {onPreview && <MenuItem onSelect={() => onPreview(page.pageUid)}><Eye size={13} />预览页面</MenuItem>}
                        <MenuItem onSelect={() => startRename(page)}><Pencil size={13} />重命名</MenuItem>
                        <MenuItem onSelect={() => openPage({ mode: 'copy', page })}><Copy size={13} />复制页面</MenuItem>
                        {!parent && <MenuItem onSelect={() => openPage({ mode: 'move', page })}><FolderInput size={13} />移动到文件夹</MenuItem>}
                        {!parent && <MenuItem disabled={page.isHome === 1 || page.pageRole === 'control'} onSelect={() => openPage({ mode: 'home', page })}><Home size={13} />设为首页</MenuItem>}
                        {page.pageRole !== 'control' && <MenuItem onSelect={() => toggleDemo(page)}><MonitorPlay size={13} /><DemoMenuLabel page={page} pageUid={pageUid} session={session} /></MenuItem>}
                        <MenuSeparator /><MenuItem danger disabled={pages.length <= 1 || hasChildren} onSelect={() => openPage({ mode: 'delete', page })}><Trash2 size={13} />删除页面</MenuItem></MenuContent>}
                </PageTreeMenu>
            </div>{renderPages(node.children, depth + 1)}</div>;
        });
    }
    return <div className="screen-pages"><PanelHeader title="页面"><span className="muted">{pages.length}</span>
        {operating && <Spinner />}<IconButton label="新建页面" size="sm" variant="ghost" disabled={busy} onClick={() => openPage({ mode: 'create' })}><Plus size={14} /></IconButton>
        <IconButton label="刷新页面列表" size="sm" variant="ghost" disabled={busy} onClick={() => { void perform(async op => { await refresh(op); }); }}><RefreshCw size={13} /></IconButton>
        <IconButton label="新建页面文件夹" size="sm" variant="ghost" disabled={busy} onClick={() => openFolder({ mode: 'create' })}><FolderPlus size={14} /></IconButton>
    </PanelHeader><div className="screen-page-search"><Input aria-label="搜索页面或文件夹" placeholder="搜索页面或文件夹…" value={query} onChange={event => setQuery(event.target.value)} /></div>
        <Button className="screen-page-root" variant="ghost" size="sm" aria-pressed={selectedFolder === null} disabled={operating} onClick={() => setSelectedFolder(null)} {...pageDrag.folder(null)}><Folder size={13} />{project.projectName}</Button>
        <div className="screen-page-tree">{tree.length ? renderPages(tree) : <EmptyState title={query.trim() ? '未找到匹配的页面或文件夹' : '暂无页面'} />}</div>
        <Dialog open={dialog !== null} onOpenChange={open => { if (!open && !busy) setDialog(null); }}><DialogContent
            title={dialog?.mode === 'subroute' ? '新建子路由' : dialog?.mode === 'create' ? '新建页面' : dialog?.mode === 'delete' ? '删除页面' : dialog?.mode === 'copy' ? '复制页面' : dialog?.mode === 'home' ? '设置首页' : dialog?.mode === 'move' ? '移动页面' : '页面设置'}
            description={dialog?.mode === 'subroute' ? '子页面会使用父页面视口的尺寸。' : dialog?.mode === 'delete' ? '删除后该页面及其内容将从项目中移除。当前页未保存的修改也会被放弃。' : dialog?.mode === 'copy' ? '复制当前页前会先保存当前编辑内容。' : dialog?.mode === 'home' ? '工程打开时将优先展示所选页面。' : dialog?.mode === 'move' ? '选择目标文件夹，页面内容会保留。' : '设置页面名称、尺寸和所在文件夹。'}>
            {dialog?.mode === 'delete' ? <p>确定删除“{dialog.page?.pageName}”？</p> : dialog?.mode === 'copy' ? <p>确定复制“{dialog.page?.pageName}”？</p> : dialog?.mode === 'home' ? <p>将“{dialog.page?.pageName}”设为工程首页？</p> : <>
                {dialog?.mode !== 'move' && <><FieldRow label="页面名称"><Input aria-label="页面名称" value={name} maxLength={100} disabled={busy} onChange={event => setName(event.target.value)} /></FieldRow>
                {(dialog?.mode === 'create' || dialog?.mode === 'subroute' || dialog?.mode === 'edit') && <FieldRow label="页面描述"><Textarea aria-label="页面描述" value={description} rows={2} disabled={busy} placeholder="可选" onChange={event => setDescription(event.target.value)} /></FieldRow>}
                {dialog?.mode === 'create' && <FieldRow label="页面角色"><Select label="页面角色" value={pageRole} disabled={busy}
                    options={[{ value: 'display', label: '展示页' }, { value: 'control', label: '操作页', disabled: pages.some(page => page.pageRole === 'control') }]}
                    onValueChange={value => { const role = value === 'control' ? 'control' : 'display'; setPageRole(role); if (role === 'control') setIsHome(false); }} /></FieldRow>}
                {dialog?.mode === 'create' && <FieldRow label="设为首页"><Checkbox aria-label="创建时设为首页" checked={isHome} disabled={busy || pageRole === 'control'} onCheckedChange={value => setIsHome(value === true)} /></FieldRow>}
                {dialog?.mode !== 'subroute' && <><FieldRow label="页面宽度"><NumericField aria-label="页面宽度" value={width} min={1} disabled={busy} onValueCommit={value => { if (value !== null) setWidth(value); }} /></FieldRow>
                <FieldRow label="页面高度"><NumericField aria-label="页面高度" value={height} min={1} disabled={busy} onValueCommit={value => { if (value !== null) setHeight(value); }} /></FieldRow></>}</>}
                {dialog?.mode !== 'subroute' && !dialog?.page?.parentPageUid && <FieldRow label="所在文件夹"><Select label="页面文件夹" value={folder} disabled={busy} options={folderOptions} onValueChange={setFolder} /></FieldRow>}
            </>}
            {error && <p className="form-error" role="alert">{error}</p>}<div className="dialog-actions"><Button disabled={busy} onClick={() => setDialog(null)}>取消</Button>
                <Button variant={dialog?.mode === 'delete' ? 'danger' : 'primary'} disabled={busy || (dialog?.mode !== 'delete' && !name.trim())} onClick={savePage}>{busy ? '处理中…' : dialog?.mode === 'delete' ? '删除' : dialog?.mode === 'copy' ? '复制' : '确定'}</Button></div>
        </DialogContent></Dialog>
        <Dialog open={folderDialog !== null} onOpenChange={open => { if (!open && !busy) setFolderDialog(null); }}><DialogContent
            title={folderDialog?.mode === 'create' ? '新建文件夹' : folderDialog?.mode === 'delete' ? '删除文件夹' : '编辑文件夹'} description={folderDialog?.mode === 'delete' ? '页面和子文件夹将移动到上一级，页面内容会保留。' : '整理项目内的页面目录。'}>
            {folderDialog?.mode === 'delete' ? <p>确定删除“{folderDialog.folder?.name}”？</p> : <>
                <FieldRow label="文件夹名称"><Input aria-label="文件夹名称" value={name} disabled={busy} onChange={event => setName(event.target.value)} /></FieldRow>
                <FieldRow label="上级文件夹"><Select label="上级文件夹" value={folder} disabled={busy} options={folderOptions} onValueChange={setFolder} /></FieldRow>
            </>}
            {error && <p className="form-error" role="alert">{error}</p>}<div className="dialog-actions"><Button disabled={busy} onClick={() => setFolderDialog(null)}>取消</Button>
                <Button variant={folderDialog?.mode === 'delete' ? 'danger' : 'primary'} disabled={busy || (folderDialog?.mode !== 'delete' && !name.trim())} onClick={saveFolder}>{busy ? '处理中…' : folderDialog?.mode === 'delete' ? '删除' : '确定'}</Button></div>
        </DialogContent></Dialog>
        <Dialog open={copied !== null} onOpenChange={open => { if (!open) setCopied(null); }}><DialogContent title="复制成功" description="副本已创建，可选择留在当前页或切换到副本。">
            <div className="dialog-actions"><Button onClick={() => setCopied(null)}>留在当前页</Button><Button variant="primary" onClick={() => { const target = copied; setCopied(null); if (target) onSwitch(target); }}>切换到副本</Button></div>
        </DialogContent></Dialog>
    </div>;
});
