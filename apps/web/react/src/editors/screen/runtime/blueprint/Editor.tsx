import { useCallback, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
    locateComponents,
    record,
    walkComponents,
    type DataRecord,
    type ScreenComponent,
    type ScreenSession
} from '@w3d/screen-core';
import {
    compileBlueprintToEvents,
    migrateLegacyEventsToBlueprint,
    synchronizeRawEvents,
    validateBlueprint,
    type ComponentEventBlueprint
} from '@w3d/screen-core/blueprint';
import { Button, Dialog, DialogContent, Select } from '@w3d/ui';
import { FlowSurface, type FlowMenuTarget } from '../../../../shared/flow/Surface';
import { commitBlueprint } from './commit';
import { blueprintBranches } from './branches';
import { BlueprintInspector } from './Inspector';
import { BlueprintPalette } from './Palette';
import { BlueprintMenu } from './Menu';
import { ParameterOptionsProvider } from './parameters/Context';
import { useStagedDraftRegistration } from '../../plan/points/navigation';
import { EventScriptEditor, type EventGroup } from '../scripts/Editor';
import {
    addNode,
    arrange,
    blueprintMime,
    blueprintTriggers,
    connect,
    connectionProblem,
    duplicateNode,
    flowNodes,
    removeElements,
    type PaletteItem
} from './model';
import './style.css';

type History = { past: ComponentEventBlueprint[]; graph: ComponentEventBlueprint; future: ComponentEventBlueprint[] };

export function BlueprintEditor({
    component,
    session,
    disabled,
    initial,
    close
}: {
    component: ScreenComponent;
    session: ScreenSession;
    disabled?: boolean;
    initial?: { graph: ComponentEventBlueprint; events: Record<string, unknown>; nodeId?: string };
    close: () => void;
}) {
    const [base] = useState(() => initial?.events || record(component.events));
    const triggers = useMemo(() => blueprintTriggers(component), [component]);
    const [history, setHistory] = useState<History>(() => ({
        past: [],
        graph: initial?.graph || migrateLegacyEventsToBlueprint(component, triggers),
        future: []
    }));
    const graph = history.graph,
        graphRef = useRef(graph);
    const dialogRef = useRef<HTMLDivElement>(null);
    const initialGraph = useRef(JSON.stringify(graph));
    graphRef.current = graph;
    const [selection, setSelection] = useState<string[]>(() => initial?.nodeId ? [initial.nodeId] : []),
        [edgeId, setEdgeId] = useState<string | null>(null);
    const [error, setError] = useState(''),
        [menu, setMenu] = useState<FlowMenuTarget | null>(null),
        [script, setScript] = useState<EventGroup | null>(null),
        [pending, setPending] = useState<string[]>([]);
    const onPending = useCallback(
        (id: string, dirty: boolean) =>
            setPending((before) =>
                dirty
                    ? before.includes(id)
                        ? before
                        : [...before, id]
                    : before.includes(id)
                      ? before.filter((value) => value !== id)
                      : before
            ),
        []
    );
    const snapshot = useSyncExternalStore(session.subscribe, session.getSnapshot);
    const location = locateComponents(snapshot.document).find((item) => item.component.id === component.id);
    const blocked = Boolean(
        disabled ||
        !location ||
        snapshot.committing ||
        snapshot.agentExecuting ||
        snapshot.saveState === 'saving'
    );
    const staged = pending.length > 0;
    const openMenu = (target: FlowMenuTarget) => {
        const dialog = dialogRef.current;
        if (blocked || staged || !dialog) return;
        const bounds = dialog.getBoundingClientRect();
        setMenu({
            ...target,
            x: target.x - bounds.left - dialog.clientLeft,
            y: target.y - bounds.top - dialog.clientTop
        });
    };
    const markDraftInput = useStagedDraftRegistration(staged || JSON.stringify(graph) !== initialGraph.current, close);
    const nodes = useMemo(() => flowNodes(graph), [graph]);
    const branches = useMemo(() => blueprintBranches(graph), [graph]);
    const availableComponentIds = useMemo(
        () => new Set([...walkComponents(snapshot.document.componentList)].map((item) => item.id)),
        [snapshot.document]
    );
    const validation = useMemo(
        () => validateBlueprint(graph, { availableComponentIds }),
        [graph, availableComponentIds]
    );
    const updateGraph = (previous: ComponentEventBlueprint, next: ComponentEventBlueprint) => {
        if (JSON.stringify(previous) === JSON.stringify(next)) return;
        graphRef.current = next;
        setHistory((before) => ({ past: [...before.past, previous], graph: next, future: [] }));
        setError('');
    };
    const edit = (update: (draft: ComponentEventBlueprint) => void) => {
        if (blocked) return;
        try {
            const previous = graphRef.current, draft = structuredClone(previous);
            update(draft);
            updateGraph(previous, draft);
        } catch (reason) {
            setError(reason instanceof Error ? reason.message : '修改蓝图失败');
        }
    };
    const travel = (back: boolean) => {
        if (blocked || staged) return;
        setHistory((before) => {
            const from = back ? before.past : before.future,
                next = from.at(-1);
            if (!next) return before;
            graphRef.current = next;
            return back
                ? { past: from.slice(0, -1), graph: next, future: [...before.future, before.graph] }
                : { past: [...before.past, before.graph], graph: next, future: from.slice(0, -1) };
        });
        setError('');
    };
    const add = (
        item: PaletteItem,
        position?: { x: number; y: number },
        source: FlowMenuTarget['source'] | null = selection[0] ? { source: selection[0], sourceHandle: null } : null,
        input?: FlowMenuTarget['input'],
        outputIndex?: number
    ) => {
        if (staged) return;
        const selected = graph.nodes.find((node) => node.id === selection[0]);
        let id = '';
        edit((draft) => {
            id = addNode(
                draft,
                item,
                position || {
                    x: (selected?.position.x || 0) + 320,
                    y: selected?.position.y || draft.flows.length * 220 + 70
                },
                source?.source,
                source?.sourceHandle,
                input,
                outputIndex
            );
        });
        if (id) {
            setSelection([id]);
            setEdgeId(null);
        }
    };
    const remove = (ids = selection, edges = edgeId ? [edgeId] : []) => {
        if (staged) return;
        edit((draft) => removeElements(draft, ids, edges));
        setSelection([]);
        setEdgeId(null);
    };
    const apply = () => {
        try {
            if (staged) throw Error('请先更新或还原节点中的代码配置');
            commitBlueprint({ componentId: component.id, session, base, graph: graphRef.current, disabled });
            close();
        } catch (reason) {
            setError(reason instanceof Error ? reason.message : '应用蓝图失败');
        }
    };
    const scripts = script ? compileBlueprintToEvents(graph, record(base.baseEvent), record(base.advancedEvents)) : null;
    const applyScripts = (draft: DataRecord) => {
        if (!script || !scripts) return;
        const previous = graphRef.current;
        const next = synchronizeRawEvents({ ...component, events: { ...scripts, blueprint: previous } }, script, draft).blueprint;
        updateGraph(previous, next as ComponentEventBlueprint);
    };
    return (
        <Dialog
            open
            onOpenChange={(open) => {
                if (!open) close();
            }}
        >
            <DialogContent
                ref={dialogRef}
                title="组件事件蓝图"
                description="选择事件入口，连接条件与动作。确认后统一生成脚本并写入画布历史。"
                className="screen-blueprint-dialog"
                onInputCapture={markDraftInput}
                onInteractOutside={(event) => event.preventDefault()}
                onKeyDown={(event) => {
                    if (script) return;
                    const text =
                        event.target instanceof HTMLElement &&
                        Boolean(event.target.closest('input,textarea,select,[contenteditable="true"],.monaco-editor'));
                    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
                        event.preventDefault();
                        event.stopPropagation();
                        apply();
                    } else if (!text && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
                        event.preventDefault();
                        event.stopPropagation();
                        travel(!event.shiftKey);
                    } else if (!text && event.key === 'Delete') {
                        event.preventDefault();
                        event.stopPropagation();
                        remove();
                    } else if (text || event.key !== 'Escape') event.stopPropagation();
                }}
            >
                <div className="blueprint-script-actions" aria-label="事件代码">
                    <Button size="sm" variant="secondary" disabled={blocked || staged} onClick={() => setScript('baseEvent')}>基础事件</Button>
                    <Button size="sm" variant="secondary" disabled={blocked || staged} onClick={() => setScript('advancedEvents')}>高级生命周期</Button>
                </div>
                <div className="blueprint-toolbar">
                    <strong>{component.chartConfig?.title || component.key}</strong>
                    <span className="muted">
                        {graph.flows.length} 个入口 · {graph.nodes.length} 个节点
                    </span>
                    {branches.length > 0 && (
                        <Select label="切换事件入口"
                            value={branches.find((branch) => branch.eventNodeId === selection[0])?.eventNodeId || ''}
                            placeholder="选择事件入口"
                            options={branches.map((branch) => ({ value: branch.eventNodeId, label: branch.label + ' · ' + (branch.actionNames.join('、') || '尚未配置动作') }))}
                            disabled={blocked || staged}
                            onValueChange={(value) => { setSelection([value]); setEdgeId(null); }} />
                    )}
                    <Button
                        size="sm"
                        variant="secondary"
                        disabled={blocked || staged || !history.past.length}
                        onClick={() => travel(true)}
                    >
                        撤销蓝图
                    </Button>
                    <Button
                        size="sm"
                        variant="secondary"
                        disabled={blocked || staged || !history.future.length}
                        onClick={() => travel(false)}
                    >
                        重做蓝图
                    </Button>
                    <Button size="sm" variant="secondary" disabled={blocked || staged} onClick={() => edit(arrange)}>
                        整理布局
                    </Button>
                    <Button
                        size="sm"
                        variant="ghost"
                        disabled={blocked || staged || (!selection.length && !edgeId)}
                        onClick={() => remove()}
                    >
                        删除所选
                    </Button>
                </div>
                <div className="blueprint-layout">
                    <BlueprintPalette triggers={triggers} disabled={blocked || staged} add={add} />
                    <FlowSurface
                        label="事件蓝图画布"
                        nodes={nodes}
                        edges={graph.edges}
                        selected={selection}
                        disabled={blocked || staged}
                        onSelection={(ids) => {
                            if (!staged) setSelection(ids);
                        }}
                        onEdgeSelection={(id) => {
                            if (!staged) setEdgeId(id);
                        }}
                        onViewport={() => {}}
                        onPositions={(positions) =>
                            edit((draft) => {
                                for (const node of draft.nodes)
                                    if (positions[node.id]) node.position = positions[node.id];
                            })
                        }
                        onConnect={(connection) => edit((draft) => connect(draft, connection))}
                        canConnect={(connection, replacing) => !connectionProblem(graph, connection, replacing?.id)}
                        onReconnect={(edge, connection) => edit((draft) => connect(draft, connection, edge.id))}
                        onDeleteElements={remove}
                        onDropNode={(event, position) => {
                            try {
                                add(JSON.parse(event.dataTransfer.getData(blueprintMime)) as PaletteItem, position);
                            } catch {
                                setError('请选择节点库中的节点');
                            }
                        }}
                        onMenu={openMenu}
                        onQuickAdd={openMenu}
                    />
                    <ParameterOptionsProvider document={snapshot.document} graph={graph} nodeId={selection[0]}>
                        <BlueprintInspector
                            key={selection[0] || 'none'}
                            graph={graph}
                            node={graph.nodes.find((node) => node.id === selection[0])}
                            document={snapshot.document}
                            triggers={triggers}
                            disabled={blocked}
                            staged={staged}
                            edit={edit}
                            remove={() => remove()}
                            pending={onPending}
                        />
                    </ParameterOptionsProvider>
                </div>
                <div className="blueprint-feedback" aria-live="polite">
                    {error ? (
                        <p role="alert" className="form-error">
                            {error}
                        </p>
                    ) : validation.errors.length ? (
                        <p className="muted">{validation.errors[0]}</p>
                    ) : (
                        <p className="muted">{validation.warnings[0] || '结构校验通过。连接后续节点可配置联动。'}</p>
                    )}
                    {staged && <p role="status">节点代码尚未更新，更新或还原后可切换节点和应用蓝图。</p>}
                    {blocked && <p role="status">当前组件不可编辑，草稿已保留。</p>}
                </div>
                <footer className="blueprint-actions">
                    <span className="muted">预览中执行 · 确认后可在画布撤销</span>
                    <Button variant="secondary" onClick={close}>
                        取消
                    </Button>
                    <Button disabled={blocked || staged} onClick={apply}>
                        确认应用蓝图
                    </Button>
                </footer>
                <BlueprintMenu
                    target={menu}
                    graph={graph}
                    triggers={triggers}
                    close={() => setMenu(null)}
                    add={(item, outputIndex) => {
                        if (menu) add(item, menu.position, menu.source || null, menu.input, outputIndex);
                    }}
                    link={connection => edit(draft => connect(draft, connection))}
                    duplicate={id => {
                        if (staged) return;
                        let created = '';
                        edit(draft => { created = duplicateNode(draft, id); });
                        if (created) {
                            setSelection([created]);
                            setEdgeId(null);
                        }
                    }}
                    disconnect={id => {
                        if (!staged) edit(draft => {
                            draft.edges = draft.edges.filter(edge => edge.source !== id && edge.target !== id);
                        });
                    }}
                    remove={remove}
                    arrange={() => {
                        if (!staged) edit(arrange);
                    }}
                />
                {script && scripts && <EventScriptEditor key={script} component={component} group={script}
                    scripts={scripts[script]} applyDraft={applyScripts} disabled={blocked}
                    initialTrigger={graph.flows.find(flow => flow.eventNodeId === selection[0])?.trigger ||
                        (script === 'advancedEvents' ? 'vnodeBeforeMount' : 'click')} close={() => setScript(null)} />}
            </DialogContent>
        </Dialog>
    );
}
