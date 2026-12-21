import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { FolderPlus, Plus } from 'lucide-react';
import {
    assertPageVariableGroupExists, getDefaultValue, normalizeVariable, pageVariableGroupKey, pageVariableGroupPath, pageVariableLabel, pageVariableName,
    readPageVariableGroups, readVariableDefinitions, removePageVariableGroup, renamePageVariableReferences, savePageVariableGroup, saveVariableDefinition,
    type VariableDefinition,
} from '@w3d/variables';
import type { ScreenDocument, ScreenSession } from '@w3d/screen-core';
import { Button, Dialog, DialogContent } from '@w3d/ui';
import { VariableEditor } from './Editor';
import { VariableGroupDialog, type VariableGroupRequest } from './GroupDialog';
import { VariableTree } from './Tree';
import { usePageVariableContext } from '../data/provider';
import './style.css';

type VariableRequest = {
    session: ScreenSession;
    value: VariableDefinition;
    previousId?: string;
    base?: unknown;
};

export function PageVariablesPanel({ session, disabled: inactive = false }: { session: ScreenSession; disabled?: boolean }) {
    const [editing, setEditing] = useState<VariableRequest | null>(null);
    const [removing, setRemoving] = useState<VariableRequest | null>(null);
    const [groupDialog, setGroupDialog] = useState<(VariableGroupRequest & { session: ScreenSession }) | null>(null);
    const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(() => new Set());
    const [error, setError] = useState('');
    const addButton = useRef<HTMLButtonElement>(null), removalTrigger = useRef<HTMLElement | null>(null);
    const context = usePageVariableContext();
    const snapshot = useSyncExternalStore(session.subscribe, session.getSnapshot);
    const disabled = inactive || snapshot.agentExecuting || snapshot.committing || snapshot.saveState === 'saving';
    useEffect(() => {
        setEditing(null);
        setRemoving(null);
        setGroupDialog(null);
        setCollapsed(new Set());
        setError('');
    }, [session]);
    let variables: VariableDefinition[] = [], loadError = '';
    try {
        variables = readVariableDefinitions(snapshot.document.editCanvasConfig.variables);
    } catch (reason) {
        loadError = reason instanceof Error ? reason.message : '变量无效';
    }
    const groups = readPageVariableGroups(snapshot.document.editCanvasConfig.variableGroups, variables);
    const namesInGroup = (path: readonly string[], excludeId?: string) => {
        const key = pageVariableGroupKey(path);
        return new Set(variables.filter(variable => variable.id !== excludeId && pageVariableGroupKey(pageVariableGroupPath(variable)) === key).map(pageVariableName));
    };
    const reveal = (path: readonly string[]) => setCollapsed(previous => {
        const next = new Set(previous);
        for (let depth = 1; depth <= path.length; depth++) next.delete(pageVariableGroupKey(path.slice(0, depth)));
        return next;
    });
    const add = (path: readonly string[]) => {
        const names = namesInGroup(path);
        let index = 1;
        while (names.has('variable' + index)) index++;
        setEditing({ session, value: normalizeVariable({ id: crypto.randomUUID(), name: 'variable' + index, scope: 'page', type: 'string', groupPath: [...path] }) });
    };
    const request = (value: VariableDefinition, index: number): VariableRequest => {
        const base = (snapshot.document.editCanvasConfig.variables as Record<string, unknown>[])[index];
        return { session, value: base.defaultValue === undefined ? { ...value, defaultValue: undefined } : value, previousId: value.id, base };
    };
    const execute = (owner: ScreenSession, label: string, change: (document: ScreenDocument) => void) => {
        if (owner !== session) throw Error('页面已切换，请重新打开变量面板');
        const current = session.getSnapshot();
        if (inactive || current.agentExecuting || current.committing || current.saveState === 'saving')
            throw Error('页面正在保存或由 Agent 编辑，请稍后修改变量');
        session.execute({ label }, change);
    };
    const commit = (owner: VariableRequest, label: string, change: (document: ScreenDocument, previous: VariableDefinition | undefined, index: number) => void) =>
        execute(owner.session, label, document => {
            const raw = Array.isArray(document.editCanvasConfig.variables) ? document.editCanvasConfig.variables : [];
            const base = JSON.stringify(owner.base);
            const index = owner.previousId === undefined ? -1 : raw.findIndex(value => JSON.stringify(value) === base);
            if (owner.previousId !== undefined && index < 0) throw Error('变量在编辑期间已改变或被移除，请重新打开');
            change(document, index < 0 ? undefined : readVariableDefinitions(raw)[index], index);
        });
    const save = (owner: VariableRequest, values: VariableDefinition[], label: string) => {
        commit(owner, label, (document, previous, index) => {
            const canvas = document.editCanvasConfig;
            const existing = readPageVariableGroups(canvas.variableGroups, readVariableDefinitions(canvas.variables));
            let raw = canvas.variables;
            for (const value of values) {
                assertPageVariableGroupExists(existing, pageVariableGroupPath(value));
                raw = saveVariableDefinition(raw, value, previous?.id);
            }
            if (previous) renamePageVariableReferences(document, previous.ref, readVariableDefinitions(raw)[index].ref);
            if (existing.length) canvas.variableGroups = existing;
            canvas.variables = raw;
        });
        reveal(pageVariableGroupPath(values[0]));
    };
    const run = (action: () => void) => {
        try {
            action();
            setError('');
        } catch (reason) {
            setError(reason instanceof Error ? reason.message : '变量修改失败');
        }
    };
    return (
        <section className="page-variables-panel" aria-label="页面变量">
            <header className="page-variable-tools">
                <h3>页面变量</h3>
                <div className="page-variable-actions">
                    <Button size="sm" disabled={disabled || Boolean(loadError)} onClick={() => setGroupDialog({ session, mode: 'create', path: [] })}>
                        <FolderPlus size={14} aria-hidden="true" />新建分组
                    </Button>
                    <Button ref={addButton} size="sm" disabled={disabled || Boolean(loadError)} onClick={() => add([])}>
                        <Plus size={14} aria-hidden="true" />添加变量
                    </Button>
                </div>
            </header>
            {!loadError && (groups.length || variables.length ? <VariableTree
                groups={groups} variables={variables} collapsed={collapsed} disabled={disabled} runtime={context.runtime}
                removing={removing?.previousId} add={add} openGroup={request => setGroupDialog({ ...request, session })}
                toggle={key => setCollapsed(previous => {
                    const next = new Set(previous);
                    if (!next.delete(key)) next.add(key);
                    return next;
                })}
                actions={{
                    edit: ({ value, index }) => setEditing(request(value, index)),
                    reset: ({ value, index }) => run(() => {
                        commit(request(value, index), '重置变量默认值', (document, previous) => {
                            const next = { ...value, value: value.defaultValue !== undefined ? value.defaultValue : getDefaultValue(value.type) };
                            document.editCanvasConfig.variables = saveVariableDefinition(document.editCanvasConfig.variables, next, previous?.id);
                        });
                    }),
                    remove: ({ value, index }, trigger) => {
                        removalTrigger.current = trigger;
                        setError('');
                        setRemoving(request(value, index));
                    },
                }}
            /> : <p className="muted page-variable-empty">暂无页面变量</p>)}
            {(loadError || context.error || error) && <p role="alert" className="form-error">{loadError || context.error || error}</p>}
            {editing?.session === session && <VariableEditor
                initial={editing.value}
                creating={editing.previousId === undefined}
                groups={groups}
                existingNames={path => namesInGroup(path, editing.previousId)}
                disabled={disabled || Boolean(loadError)}
                close={() => setEditing(null)}
                saveMany={values => save(editing, values, values.length === 1 ? '添加页面变量' : '批量添加页面变量')}
                save={value => save(editing, [value], '保存页面变量')}
            />}
            {groupDialog?.session === session && <VariableGroupDialog request={groupDialog} groups={groups}
                disabled={disabled || Boolean(loadError)} close={() => setGroupDialog(null)} save={(name, parent) => {
                    if (groupDialog.mode === 'delete') {
                        execute(groupDialog.session, '删除变量分组', document => removePageVariableGroup(document.editCanvasConfig, groupDialog.path));
                        reveal(groupDialog.path.slice(0, -1));
                    } else {
                        const previous = groupDialog.mode === 'edit' ? groupDialog.path : undefined;
                        execute(groupDialog.session, previous ? '编辑变量分组' : '新建变量分组', document => {
                            savePageVariableGroup(document.editCanvasConfig, parent, name, previous);
                        });
                        reveal([...parent, name.trim()]);
                    }
                    setError('');
                }} />}
            <Dialog open={removing?.session === session} onOpenChange={open => { if (!open) setRemoving(null); }}>
                <DialogContent title="删除页面变量" description={removing ? `删除「${pageVariableLabel(removing.value)}」后，现有引用将保留。此操作可在页面中撤销。` : undefined}
                    onCloseAutoFocus={event => {
                        const trigger = removalTrigger.current;
                        removalTrigger.current = null;
                        const target = trigger?.isConnected ? trigger : addButton.current;
                        target?.focus({ preventScroll: true });
                        if (target === document.activeElement) event.preventDefault();
                    }}>
                    {error && <p role="alert" className="form-error">{error}</p>}
                    <div className="dialog-actions">
                        <Button variant="secondary" onClick={() => setRemoving(null)}>取消</Button>
                        <Button variant="danger" disabled={disabled} onClick={() => run(() => {
                            if (!removing) return;
                            commit(removing, '删除页面变量', (document, _previous, index) => {
                                const canvas = document.editCanvasConfig, raw = canvas.variables as unknown[];
                                const existing = readPageVariableGroups(canvas.variableGroups, readVariableDefinitions(raw));
                                if (existing.length) canvas.variableGroups = existing;
                                canvas.variables = raw.filter((_, at) => at !== index);
                            });
                            setRemoving(null);
                        })}>确认删除变量</Button>
                    </div>
                </DialogContent>
            </Dialog>
        </section>
    );
}
