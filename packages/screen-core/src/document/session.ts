import { findComponentById, freezeDocument, readDocument, serializeDocument, shareUnchanged, walkComponents } from './serialization.js';
import type { CommandInfo, PersistDocument, SaveReceipt, ScreenComponent, ScreenDocument, ScreenSnapshot } from './types.js';
import { equalDraftValue, mergeScreenDraft } from './merge-draft.js';
export { ScreenDraftConflict } from './merge-draft.js';
import * as operations from './operations.js';
import { copyComponents, pasteComponents, type PasteOptions, type ScreenClipboard } from './clipboard.js';
import { editableSelection, type ContainerViewport, type Rect } from './tree.js';
import { withNavigationGeometry } from './navigation-geometry.js';

export class RevisionConflictError extends Error {
    readonly code = 'PROJECT_REVISION_CONFLICT';
    constructor(readonly expectedRevision: number, readonly currentRevision?: number) {
        super('工程版本已变化，请重新加载或比较后再保存。');
        this.name = 'RevisionConflictError';
    }
}

export class PageLockConflictError extends Error {
    readonly code = 'PAGE_LOCK_CONFLICT';
    constructor(message = '页面编辑锁已变化，当前更改尚未保存；请先备份，再重新打开页面。') {
        super(message);
        this.name = 'PageLockConflictError';
    }
}

export interface ScreenSessionOptions {
    projectId: string;
    pageUid: string;
    content: string | ScreenDocument;
    draftRevision: number;
    persist?: PersistDocument;
    historyLimit?: number;
    canvasDefaults?: { width?: number; height?: number; name?: string };
    reconcileChange?: (before: ScreenDocument, after: ScreenDocument, info: CommandInfo) => ScreenDocument;
}

interface HistoryEntry extends CommandInfo { before: ScreenDocument; after: ScreenDocument; selectionBefore: readonly string[]; selectionAfter: readonly string[]; subjects: readonly string[] }
export type ScreenTransitionKind = 'execute' | 'commit' | 'undo' | 'redo' | 'select';
export type ScreenTransitionGuard = (document: ScreenDocument, selection: readonly string[], kind: ScreenTransitionKind) => void;

// 移动与缩放仅写 attr，导航投影会临时替换容器配置。其余冻结数据（包括图表数据集）可以沿用。
function geometryDraft(document: ScreenDocument): ScreenDocument {
    function clone(component: ScreenComponent): ScreenComponent {
        const draft = { ...component, attr: { ...component.attr } };
        if (component.groupList) draft.groupList = component.groupList.map(clone);
        if (component.childrenList) draft.childrenList = component.childrenList.map(clone);
        return draft;
    }
    return { ...document, componentList: document.componentList.map(clone) };
}

export function createScreenSession(options: ScreenSessionOptions) {
    const listeners = new Set<() => void>();
    const transitionGuards = new Set<ScreenTransitionGuard>();
    const history: HistoryEntry[] = [];
    const lifetime = new AbortController();
    let cursor = 0;
    let disposed = false;
    let agentLocks = 0;
    let pageOperation: object | null = null;
    let savedDocument = freezeDocument(readSaved(options.content, options.canvasDefaults));
    let pendingSave: Promise<SaveReceipt | undefined> | undefined;
    let snapshot: ScreenSnapshot = {
        document: savedDocument, selection: [], version: 0, draftRevision: options.draftRevision,
        dirty: false, canUndo: false, canRedo: false, saveState: 'saved', committing: false, agentExecuting: false, error: null
    };

    function readSaved(content: ScreenSessionOptions['content'], canvasDefaults: ScreenSessionOptions['canvasDefaults']) {
        const document = readDocument(content, canvasDefaults);
        document.editCanvasConfig.projectId = options.projectId;
        document.editCanvasConfig.pageUid = options.pageUid;
        return document;
    }

    function publish(patch: Partial<ScreenSnapshot>) {
        if (disposed) return;
        snapshot = Object.freeze({ ...snapshot, ...patch });
        listeners.forEach(listener => listener());
    }

    function applyDocument(document: ScreenDocument, selection = snapshot.selection, patch: Partial<ScreenSnapshot> = {}) {
        const ids = new Set([...walkComponents(document.componentList)].map(component => component.id));
        const dirty = document !== savedDocument;
        publish({
            document, dirty, version: snapshot.version + 1,
            selection: selection.filter(id => ids.has(id)),
            canUndo: cursor > 0, canRedo: cursor < history.length,
            saveState: snapshot.error instanceof PageLockConflictError ? 'conflict' : pendingSave ? 'saving' : dirty ? 'dirty' : 'saved',
            error: snapshot.error instanceof PageLockConflictError ? snapshot.error : null, ...patch
        });
    }

    function describeTargets(before: ScreenDocument, after: ScreenDocument, ids: readonly string[]) {
        return [...new Set(ids)].map(id => {
            const component = findComponentById(after, id) ?? findComponentById(before, id);
            const title = component?.chartConfig?.title;
            return typeof title === 'string' && title ? title : component?.key || id;
        });
    }

    function finishChange(before: ScreenDocument, draft: ScreenDocument, info: CommandInfo) {
        const after = shareUnchanged(before, draft);
        return freezeDocument(after === before ? after : options.reconcileChange?.(before, after, info) ?? after);
    }

    function assertPageOperationAccess(owner?: object) {
        if (pageOperation && pageOperation !== owner) throw new Error('页面操作处理中，请稍后编辑');
    }

    function assertTransition(document: ScreenDocument, selection: readonly string[], kind: ScreenTransitionKind) {
        for (const guard of [...transitionGuards]) guard(document, selection, kind);
    }

    function execute(info: CommandInfo, update: (document: ScreenDocument) => void | readonly string[], targetIds: readonly string[] = []) {
        return executeCommand(info, update, targetIds);
    }

    function executeCommand(info: CommandInfo, update: (document: ScreenDocument) => void | readonly string[], targetIds: readonly string[],
        owner?: object, createDraft: (document: ScreenDocument) => ScreenDocument = structuredClone) {
        if (disposed) throw new Error('文档会话已释放');
        assertPageOperationAccess(owner);
        if (snapshot.committing) throw new Error('正在保存 Agent 修改，请稍后编辑');
        if (agentLocks && info.origin !== 'agent') throw new Error('Agent 正在核对写入回执，请稍后编辑');
        const before = snapshot.document;
        const draft = createDraft(before);
        const nextSelection = update(draft);
        const after = finishChange(before, draft, info);
        if (after === before) return false;
        const selectionAfter = nextSelection || snapshot.selection;
        assertTransition(after, selectionAfter, 'execute');
        history.splice(cursor);
        const subjects = describeTargets(before, after, targetIds.length ? targetIds : nextSelection || []);
        history.push({ ...info, origin: info.origin ?? 'user', before, after, selectionBefore: snapshot.selection, selectionAfter, subjects });
        const limit = options.historyLimit ?? 100;
        if (history.length > limit) history.splice(0, history.length - limit);
        cursor = history.length;
        applyDocument(after, selectionAfter);
        return true;
    }

    async function commit(info: CommandInfo, expectedRevision: number, update: (document: ScreenDocument) => void) {
        if (disposed) throw new Error('文档会话已释放');
        assertPageOperationAccess();
        if (pendingSave || snapshot.committing) throw new Error('页面正在保存，请稍后执行');
        if (!options.persist) throw new Error('当前文档只读');
        if (snapshot.draftRevision !== expectedRevision) throw new RevisionConflictError(expectedRevision, snapshot.draftRevision);
        const before = snapshot.document, selectionBefore = snapshot.selection;
        const draft = structuredClone(before);
        let after: ScreenDocument;
        try {
            update(draft);
            after = finishChange(before, draft, info);
            if (after !== before) assertTransition(after, selectionBefore, 'commit');
        } catch (error) {
            throw Object.assign(error instanceof Error ? error : new Error(String(error)), { beforeCommit: true });
        }
        publish({ committing: true, saveState: 'saving', error: null });
        try {
            const receipt = await options.persist({ projectId: options.projectId, pageUid: options.pageUid,
                contentJson: serializeDocument(after), expectedRevision, signal: lifetime.signal });
            if (disposed) throw new Error('文档会话已释放，写入结果需重新读取');
            if (after !== before) {
                history.splice(cursor);
                history.push({ ...info, before, after, selectionBefore, selectionAfter: snapshot.selection, subjects: [] });
                const limit = options.historyLimit ?? 100;
                if (history.length > limit) history.splice(0, history.length - limit);
                cursor = history.length;
            }
            savedDocument = after;
            applyDocument(after, snapshot.selection, { committing: false, draftRevision: receipt.draftRevision });
            return receipt;
        } catch (reason) {
            const error = reason instanceof Error ? reason : new Error(String(reason));
            publish({ committing: false, saveState: error instanceof RevisionConflictError || error instanceof PageLockConflictError ? 'conflict' : 'failed', error });
            throw error;
        }
    }

    function updateComponent(id: string, update: (component: ScreenComponent) => void,
        info: CommandInfo = { label: '修改组件' }) {
        return execute(info, document => {
            const target = findComponentById(document, id);
            if (!target) throw new Error('组件不存在：' + id);
            update(target);
        }, [id]);
    }

    function addComponent(component: ScreenComponent, info: CommandInfo = { label: '添加组件' }, parentId?: string, viewports?: ReadonlyMap<string, ContainerViewport>) {
        return execute(info, document => operations.insertComponent(document, component, parentId, viewports), [component.id]);
    }

    function removeComponents(ids: readonly string[], info: CommandInfo = { label: '删除组件' }) {
        return execute(info, document => operations.removeComponentTrees(document, ids), ids);
    }

    async function persist() {
        if (!options.persist) throw new Error('当前文档只读');
        const savingDocument = snapshot.document;
        const expectedRevision = snapshot.draftRevision;
        publish({ saveState: 'saving', error: null });
        try {
            const receipt = await options.persist({
                projectId: options.projectId, pageUid: options.pageUid,
                contentJson: serializeDocument(savingDocument), expectedRevision, signal: lifetime.signal
            });
            if (receipt.contentJson) {
                const remote = freezeDocument(shareUnchanged(savingDocument, readSaved(receipt.contentJson, options.canvasDefaults)));
                const current = snapshot.document;
                const next = current === savingDocument ? remote : freezeDocument(shareUnchanged(remote, mergeScreenDraft(savingDocument, current, remote)));
                savedDocument = remote;
                if (remote !== savingDocument) { history.length = 0; cursor = 0; }
                applyDocument(next, snapshot.selection, { draftRevision: receipt.draftRevision, saveState: next === remote ? 'saved' : 'dirty' });
                return receipt;
            }
            savedDocument = savingDocument;
            publish({
                draftRevision: Math.max(snapshot.draftRevision, receipt.draftRevision),
                dirty: snapshot.document !== savedDocument,
                saveState: snapshot.document === savedDocument ? 'saved' : 'dirty', error: null
            });
            return receipt;
        } catch (reason) {
            const error = reason instanceof Error ? reason : new Error(String(reason));
            publish({ saveState: error instanceof RevisionConflictError || error instanceof PageLockConflictError ? 'conflict' : 'failed', error });
            throw error;
        } finally {
            pendingSave = undefined;
        }
    }

    function save(owner?: object): Promise<SaveReceipt | undefined> {
        if (disposed) return Promise.reject(new Error('文档会话已释放'));
        try { assertPageOperationAccess(owner); } catch (reason) { return Promise.reject(reason); }
        if (snapshot.committing || agentLocks) return Promise.reject(new Error('Agent 正在保存或核对回执，请稍后保存'));
        if (pendingSave) return pendingSave;
        if (!snapshot.dirty) return Promise.resolve(undefined);
        if (!options.persist) return Promise.reject(new Error('当前文档只读'));
        pendingSave = Promise.resolve().then(persist);
        return pendingSave;
    }

    return {
        getSnapshot: () => snapshot,
        subscribe(listener: () => void) {
            if (disposed) throw new Error('文档会话已释放');
            listeners.add(listener);
            return () => { listeners.delete(listener); };
        },
        registerTransitionGuard(guard: ScreenTransitionGuard) {
            if (disposed) throw new Error('文档会话已释放');
            transitionGuards.add(guard);
            return () => { transitionGuards.delete(guard); };
        },
        execute, commit, updateComponent, addComponent, removeComponents,
        previewChange(info: CommandInfo, update: (document: ScreenDocument) => void) {
            if (disposed) throw new Error('文档会话已释放');
            const before = snapshot.document, draft = structuredClone(before);
            update(draft);
            return finishChange(before, draft, info);
        },
        lockForAgent() {
            if (disposed) throw new Error('文档会话已释放');
            assertPageOperationAccess();
            agentLocks++; publish({ agentExecuting: true });
            let released = false;
            return () => { if (!released) { released = true; agentLocks--; publish({ agentExecuting: agentLocks > 0 }); } };
        },
        lockForPageOperation() {
            if (disposed) throw new Error('文档会话已释放');
            if (pageOperation) throw new Error('页面操作处理中，请稍后编辑');
            if (snapshot.committing || agentLocks) throw new Error('Agent 正在保存或核对回执，请稍后操作页面');
            const owner = {}; pageOperation = owner;
            const assertOwner = () => { if (disposed || pageOperation !== owner) throw new Error('页面操作已结束'); };
            return {
                execute(info: CommandInfo, update: (document: ScreenDocument) => void | readonly string[], targetIds: readonly string[] = []) {
                    assertOwner(); return executeCommand(info, update, targetIds, owner);
                },
                save() { assertOwner(); return save(owner); },
                waitForSave() { assertOwner(); return pendingSave ?? Promise.resolve(undefined); },
                release() { if (pageOperation === owner) pageOperation = null; }
            };
        },
        updateComponents(ids: readonly string[], update: (component: ScreenComponent) => void, info: CommandInfo = { label: '批量修改组件' }) {
            return execute(info, document => { for (const { component } of editableSelection(document, ids)) update(component); }, ids);
        },
        setRects(rects: Readonly<Record<string, Rect>>, info: CommandInfo = { label: '调整组件位置和大小' }, parentId?: string | null, viewports?: ReadonlyMap<string, ContainerViewport>) {
            const ids = Object.keys(rects);
            if (parentId === undefined) return executeCommand(info, document =>
                withNavigationGeometry(document, viewports, () => operations.setComponentRects(document, rects)), ids, undefined, geometryDraft);
            return execute(info, document => {
                operations.setComponentRects(document, rects);
                operations.reparentComponents(document, ids, parentId, viewports);
            }, ids);
        },
        move(ids: readonly string[], x: number, y: number, info: CommandInfo = { label: '移动组件' }, viewports?: ReadonlyMap<string, ContainerViewport>) {
            return executeCommand(info, document => withNavigationGeometry(document, viewports, () =>
                operations.moveComponents(document, ids, x, y, viewports)), ids, undefined, geometryDraft);
        },
        align(ids: readonly string[], alignment: operations.Alignment, toCanvas = false, viewports?: ReadonlyMap<string, ContainerViewport>) {
            return execute({ label: '对齐组件' }, document => operations.alignComponents(document, ids, alignment, toCanvas, viewports), ids);
        },
        distribute(ids: readonly string[], axis: 'x' | 'y', viewports?: ReadonlyMap<string, ContainerViewport>) {
            return execute({ label: '等距分布组件' }, document => operations.distributeComponents(document, ids, axis, viewports), ids);
        },
        setStatus(ids: readonly string[], patch: Record<string, unknown>) {
            return execute({ label: '修改图层状态' }, document => operations.setComponentsStatus(document, ids, patch), ids);
        },
        reorder(ids: readonly string[], order: operations.LayerOrder) {
            return execute({ label: '调整图层顺序' }, document => operations.reorderComponents(document, ids, order), ids);
        },
        group(ids: readonly string[], groupId: string, container: operations.GroupContainer = false) {
            return execute({ label: container ? '创建容器' : '组合组件' }, document => operations.groupComponents(document, ids, groupId, container), ids);
        },
        ungroup(ids: readonly string[], viewports?: ReadonlyMap<string, ContainerViewport>) {
            return execute({ label: '解除组合' }, document => operations.ungroupComponents(document, ids, viewports), ids);
        },
        reparent(ids: readonly string[], parentId: string | null) {
            return execute({ label: parentId ? '移入容器' : '移出容器' }, document => operations.reparentComponents(document, ids, parentId), ids);
        },
        place(ids: readonly string[], targetId: string, position: 'before' | 'after', viewports?: ReadonlyMap<string, ContainerViewport>) {
            return execute({ label: '移动图层' }, document => operations.placeComponents(document, ids, targetId, position, viewports), ids);
        },
        placeLayout(ids: readonly string[], placement: operations.LayoutPlacement, info: CommandInfo = { label: '移动布局组件' }) {
            return execute(info, document => operations.placeLayoutItems(document, ids, placement), ids);
        },
        copy(ids = snapshot.selection, viewports?: ReadonlyMap<string, ContainerViewport>) { return copyComponents(snapshot.document, ids, viewports); },
        paste(clipboard: ScreenClipboard, createId: () => string, target?: PasteOptions, viewports?: ReadonlyMap<string, ContainerViewport>) {
            return execute({ label: '粘贴组件' }, document => pasteComponents(document, clipboard, createId, target, viewports));
        },
        select(ids: readonly string[]) {
            const existing = new Set([...walkComponents(snapshot.document.componentList)].map(component => component.id));
            const selection = [...new Set(ids)].filter(id => existing.has(id));
            assertTransition(snapshot.document, selection, 'select');
            publish({ selection });
        },
        undo() {
            assertPageOperationAccess();
            if (snapshot.committing || agentLocks) throw new Error('Agent 正在保存或核对回执，请稍后撤销');
            if (cursor === 0) return false;
            const entry = history[cursor - 1];
            assertTransition(entry.before, entry.selectionBefore, 'undo');
            cursor--;
            applyDocument(entry.before, entry.selectionBefore);
            return true;
        },
        redo() {
            assertPageOperationAccess();
            if (snapshot.committing || agentLocks) throw new Error('Agent 正在保存或核对回执，请稍后重做');
            if (cursor === history.length) return false;
            const entry = history[cursor];
            assertTransition(entry.after, entry.selectionAfter, 'redo');
            cursor++;
            applyDocument(entry.after, entry.selectionAfter);
            return true;
        },
        discardChanges() {
            if (!snapshot.dirty) return;
            assertPageOperationAccess();
            history.length = 0;
            cursor = 0;
            applyDocument(savedDocument, []);
        },
        history: () => history.map(({ label, origin, turnId }) => ({ label, origin, turnId })),
        historyState: () => ({
            limit: options.historyLimit ?? 100,
            applied: history.slice(0, cursor).map(({ label, origin, turnId, subjects }) => ({ label, origin, turnId, subjects: [...subjects] }))
        }),
        adoptRevision(revision: number) { publish({ draftRevision: Math.max(snapshot.draftRevision, revision) }); },
        prepareCliDraft(content: string, expectedRevision: number) {
            assertPageOperationAccess();
            if (disposed || pendingSave || snapshot.committing || agentLocks || !options.persist) throw new Error('画布当前无法接收修改');
            if (snapshot.draftRevision !== expectedRevision) throw new RevisionConflictError(expectedRevision, snapshot.draftRevision);
            const before = snapshot.document, selection = snapshot.selection;
            const remote = freezeDocument(shareUnchanged(savedDocument, readSaved(content, options.canvasDefaults)));
            const merged = mergeScreenDraft(savedDocument, before, remote);
            const next = merged === remote ? remote : freezeDocument(shareUnchanged(remote, merged));
            assertTransition(next, selection, 'commit');
            const owner = {};
            pageOperation = owner;
            publish({ committing: true });
            return {
                applied(revision: number) {
                    if (disposed || pageOperation !== owner || snapshot.draftRevision !== expectedRevision) throw new Error('画布会话已变化');
                    if (!equalDraftValue(next, before)) {
                        history.splice(cursor);
                        history.push({ label: 'CLI 更新画布', origin: 'agent', before, after: next, selectionBefore: selection, selectionAfter: selection, subjects: [] });
                        if (history.length > (options.historyLimit ?? 100)) history.shift();
                        cursor = history.length;
                    }
                    savedDocument = remote;
                    applyDocument(next, selection, { draftRevision: revision });
                },
                release() {
                    if (pageOperation === owner) { pageOperation = null; publish({ committing: false }); }
                }
            };
        },
        refreshSaved(content: ScreenSessionOptions['content'], revision: number, canvasDefaults?: ScreenSessionOptions['canvasDefaults']) {
            if (disposed || snapshot.dirty || snapshot.committing || pendingSave || pageOperation || agentLocks || revision <= snapshot.draftRevision) return false;
            const next = shareUnchanged(savedDocument, readSaved(content, canvasDefaults ?? options.canvasDefaults));
            if (next === savedDocument) {
                publish({ draftRevision: revision });
            } else {
                savedDocument = freezeDocument(next);
                history.length = 0;
                cursor = 0;
                applyDocument(savedDocument, snapshot.selection, { draftRevision: revision });
            }
            return true;
        },
        serialize: () => serializeDocument(snapshot.document),
        serializeSaved: () => serializeDocument(savedDocument),
        matchesSaved: (content: string) => shareUnchanged(savedDocument, readSaved(content, options.canvasDefaults)) === savedDocument,
        save: () => save(),
        dispose() { disposed = true; lifetime.abort(); listeners.clear(); transitionGuards.clear(); history.length = 0; cursor = 0; }
    };
}

export type ScreenSession = ReturnType<typeof createScreenSession>;
