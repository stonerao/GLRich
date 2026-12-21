import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Button, Dialog, DialogContent, EmptyState } from '@w3d/ui';
import { asRecord, type W3DComponent, type W3DSession } from '../../core/index.js';
import type { W3DRuntime } from '../../runtime/scene.js';
import { compileEventGraph, eventNodeLabel, isDetachedEventEntry, readEventGraph, restoreDetachedEventEntry } from './graph.js';
import { EventNodeFields } from './Fields.js';
import { addPickedEventTarget } from './targetTree.js';
import type { PickEventTarget } from './Method.js';
import { EventGraphCanvas } from './Canvas.js';
import { removeEventNode } from './graphEditing.js';
import { changeTriggerType, eventChoices } from './eventChoices.js';

function BlueprintEditor({ component, session, runtime, close, onSaved }: { component: W3DComponent; session: W3DSession; runtime: W3DRuntime | null; close(): void; onSaved(): void }) {
    const snapshot = useSyncExternalStore(session.subscribe, session.getSnapshot);
    const variables = session.availableVariables();
    const [expectedEvents] = useState(() => component.events);
    const [draft, setDraft] = useState(() => readEventGraph(component));
    const [selection, select] = useState<{ kind: 'node' | 'edge'; id: string } | null>({ kind: 'node', id: 'component_root' });
    const [error, setError] = useState('');
    const [picking, setPicking] = useState<string | null>(null);
    const cancelPicking = useRef<(() => void) | null>(null);
    useEffect(() => {
        setPicking(null);
        cancelPicking.current = null;
        return () => { cancelPicking.current?.(); };
    }, [runtime]);
    const node = selection?.kind === 'node' ? draft.nodes.find(item => item.id === selection.id) : undefined;
    const selectedEdge = selection?.kind === 'edge' ? draft.edges.find(item => item.id === selection.id) : undefined;
    const clearAll = !draft.nodes.some(item => item.type === 'trigger' && !isDetachedEventEntry(draft, item.id)) && Array.isArray(expectedEvents) && expectedEvents.length > 0;
    const pickTarget: PickEventTarget = (targetId = component.id, onPick) => {
        if (!runtime || !node) return;
        try {
            const nodeId = node.id;
            cancelPicking.current = runtime.pickModelTarget(targetId, target => {
                if (onPick) onPick(target);
                else setDraft(graph => ({ ...graph, nodes: graph.nodes.map(item => item.id === nodeId ? { ...item, data: { ...item.data, targetFilter: addPickedEventTarget(item.data.targetFilter, target) } } : item) }));
                cancelPicking.current = null; setPicking(null);
            });
            setPicking(snapshot.document.components.find(item => item.id === targetId)?.name || targetId);
        } catch (reason) { setError(reason instanceof Error ? reason.message : '模型拾取失败'); }
    };
    const current = snapshot.document.components.find(item => item.id === component.id);
    const save = () => {
        try {
            if (!current) throw new Error('组件已移除');
            const instance = runtime?.getScene()?.componentManager.getAll().find(item => item.config.id === component.id) as { getMeshCount?: () => number; getAllMeshes?: () => unknown[] } | undefined;
            const events = clearAll ? [] : compileEventGraph(current, draft, instance?.getMeshCount?.() ?? instance?.getAllMeshes?.().length ?? 0);
            session.execute({ type: 'update_component_events', id: component.id, events, expectedEvents });
            onSaved();
            close();
        } catch (reason) { setError(reason instanceof Error ? reason.message : '保存事件失败'); }
    };
    return <>{picking && <aside className="w3dr-event-picking" role="status"><span>点击“{picking}”，选择事件命中目标</span><Button onClick={() => { cancelPicking.current?.(); cancelPicking.current = null; setPicking(null); }}>取消拾取</Button></aside>}<Dialog open={!picking} onOpenChange={open => { if (!open) close(); }}><DialogContent title="事件蓝图编辑器" description={component.name} className="w3dr-event-dialog" onPointerDownOutside={event => event.preventDefault()} onKeyDown={event => event.stopPropagation()} onKeyUp={event => event.stopPropagation()} onEscapeKeyDown={event => {
        const target = event.target;
        if (target instanceof Element && target.closest('[role="dialog"]')?.querySelector('.w3dr-event-edge-preview')) event.preventDefault();
    }}>
        {error && <p role="alert" className="w3dr-error">{error}</p>}
        {clearAll && <p role="status">保存后将清除全部事件；画布中剩余节点不会被保存。此操作可撤销。</p>}
        <div className="w3dr-event-workspace">
            <EventGraphCanvas graph={draft} setGraph={setDraft} component={component} project={snapshot.document} variables={variables} runtime={runtime} selection={selection} onSelect={select} />
            <aside className="w3dr-event-inspector">{node && <>
                {isDetachedEventEntry(draft, node.id) && <><p role="status">此事件入口已移除，节点仍作为流程节点保留。</p><Button size="sm" onClick={() => setDraft(graph => restoreDetachedEventEntry(graph, node.id))}>恢复为事件入口</Button></>}
                <EventNodeFields node={node} component={component} project={snapshot.document} variables={variables} runtime={runtime} pickTarget={pickTarget} update={patch => setDraft(graph => ({ ...graph, nodes: graph.nodes.map(item => {
                    if (item.id !== node.id) return item;
                    const data = { ...item.data, ...patch };
                    return { ...item, data: item.type === 'trigger' && 'eventType' in patch ? changeTriggerType(data, String(patch.eventType), component.type) : data };
                }) }))} />
                {node.type !== 'root' && <Button onClick={() => { setDraft(graph => removeEventNode(graph, node.id)); select(null); }}>删除节点</Button>}
                {draft.edges.filter(edge => edge.source === node.id || edge.target === node.id).map(edge => <Button key={edge.id} size="sm" onClick={() => setDraft(graph => ({ ...graph, edges: graph.edges.filter(item => item.id !== edge.id) }))}>{'断开 ' + eventNodeLabel(draft.nodes.find(item => item.id === (edge.source === node.id ? edge.target : edge.source)) || node)}</Button>)}
            </>}{selectedEdge && <><p>已选择连线</p><Button onClick={() => { setDraft(graph => ({ ...graph, edges: graph.edges.filter(edge => edge.id !== selectedEdge.id) })); select(null); }}>删除连线</Button></>}{!node && !selectedEdge && <p>选择节点或连线进行编辑</p>}</aside>
        </div>
        <div className="w3dr-dialog-actions"><Button onClick={close}>取消</Button><Button variant="primary" disabled={!current || current.locked} onClick={save}>{clearAll ? '清除全部事件' : '保存事件蓝图'}</Button></div>
    </DialogContent></Dialog></>;
}

export function ComponentEvents({ component, session, runtime }: { component?: W3DComponent; session: W3DSession; runtime: W3DRuntime | null }) {
    const [open, setOpen] = useState(false);
    const [saved, setSaved] = useState(false);
    if (!component) return <EmptyState title="选择组件后配置事件" />;
    const events = (Array.isArray(component.events) ? component.events : []).map(asRecord);
    const enabled = events.filter(event => event.enabled !== false).length;
    const options = eventChoices(component.type);
    const showEditor = () => { setSaved(false); setOpen(true); };
    return <div className="w3dr-event-summary" onPointerDown={event => event.stopPropagation()} onClick={event => event.stopPropagation()} onDoubleClick={event => event.stopPropagation()}>
        <strong title={component.name}>{component.name}</strong><span>{component.type}</span>
        <p>{enabled === events.length ? `${events.length} 个事件入口` : `${enabled}/${events.length} 个已启用`}</p>
        <Button variant="primary" disabled={component.locked} onClick={showEditor}>配置事件蓝图</Button>
        {saved && <p role="status">事件配置已更新</p>}
        {events.length ? <ul className="w3dr-event-entry-list" aria-label="事件入口">{events.map((event, index) => {
            const type = String(event.type || '');
            const name = options.find(option => option.value === type)?.label || type || '未知事件';
            return <li key={String(event.id || index)}><Button disabled={component.locked} onClick={showEditor} aria-label={`${name}，${event.enabled === false ? '停用' : '启用'}`}>
                <span>{name}<small>{type}</small></span><span>{event.enabled === false ? '停用' : '启用'}</span>
            </Button></li>;
        })}</ul> : <p>添加点击、悬停或数据更新入口，配置事件触发后的操作。</p>}
        {open && <BlueprintEditor key={component.id} component={component} session={session} runtime={runtime} close={() => setOpen(false)} onSaved={() => setSaved(true)} />}
    </div>;
}
