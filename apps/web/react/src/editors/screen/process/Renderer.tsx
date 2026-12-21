import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { findComponentById, record } from '@w3d/screen-core';
import { Button } from '@w3d/ui';
import { readToken } from '../../../api/client';
import { useComponentEvent, usePageControlContext } from '../data/provider';
import { useMonitor } from '../monitor/useMonitor';
import { monitorFields } from '../monitor/samples';
import { defaultStatusRules } from '../monitor/status';
import type { MonitorFields, MonitorOption } from '../monitor/types';
import { insightStyle } from '../charts/analysis/themes';
import { useSceneControl } from '../w3d/controls/ui/useSceneControl';
import { useRenderStatus } from '../runtime/health';
import type { ScreenRendererProps } from '../types';
import { option as defaults } from '../components/Informations/Mores/ProcessDiagram/defaults';
import { parseProcessGraph, processKey, type ProcessRef } from './model';
import { commitProcessGraph } from './commit';
import { ProcessWorkspace } from './Workspace';

export function ProcessDiagramRenderer(input: ScreenRendererProps) {
    const props: ScreenRendererProps = { ...input, component: { ...input.component, option: { ...defaults, ...input.component.option, fields: { ...monitorFields, ...record(input.component.option.fields) } } } };
    const { component, previewing } = props, option = component.option, context = usePageControlContext(), events = useComponentEvent(component), monitor = useMonitor(props), scene = useSceneControl({ ...props, component: { ...component, option: { ...option, dataMode: previewing ? 'pending' : option.dataMode } } }, false, JSON.stringify([option.currentNode, option.graph]));
    const interactive = monitor.interactive && events.enabled && !previewing, editable = Boolean(interactive && props.editing && context?.session);
    const identity = useMemo(() => ({}), [context?.scope, component.id]), actor = useRef(''), [error, setError] = useState(''), [completion, setCompletion] = useState<{ graph: string; nodes: number; edges: number; actor: string } | null>(null);
    const locationKey = JSON.stringify([component.id, option.currentNode, option.graph, option.dataMode, option.sceneRef]), currentActor = readToken(), location = useRef({ scope: context?.scope, key: locationKey, actor: currentActor, active: true });
    useLayoutEffect(() => { location.current = { scope: context?.scope, key: locationKey, actor: currentActor, active: true }; return () => { location.current.active = false; }; }, [context?.scope, locationKey, currentActor]);
    const telemetry = useMemo(() => ({ rows: monitor.rows, fields: monitor.option.fields as MonitorFields, rules: Array.isArray(option.statusRules) ? option.statusRules as unknown as MonitorOption['statusRules'] : defaultStatusRules }), [monitor.rows, JSON.stringify(monitor.option.fields), option.statusRules]);
    const selectNode = (id: ProcessRef) => {
        if (!interactive || !context) return;
        try { context.scope.events.updateOption(component.id, { currentNode: id, currentEdge: null }); const node = parseProcessGraph(option.graph).nodes.find(item => processKey(item.id) === processKey(id)); if (node && node.entity !== null) monitor.select([{ [telemetry.fields.entity]: node.entity, [telemetry.fields.name]: node.name }], node.name, node.entity); setError(''); }
        catch (reason) { setError(reason instanceof Error ? reason.message : '节点选择失败'); }
    };
    const selectEdge = (id: ProcessRef) => { if (interactive && context) { context.scope.events.updateOption(component.id, { currentNode: null, currentEdge: id }); void events.emit('edgeChange', { value: id, componentId: component.id }); setError(''); } };
    useEffect(() => {
        if (!completion || !context || !events.enabled || readToken() !== completion.actor || JSON.stringify(findComponentById(context.document, component.id)?.option.graph) !== completion.graph) return;
        let live = true;
        queueMicrotask(() => { if (!live) return; setCompletion(null); void events.emit('structureChange', { componentId: component.id, nodeCount: completion.nodes, edgeCount: completion.edges }); });
        return () => { live = false; };
    }, [completion, context?.scope, context?.document, component.id, events.enabled]);
    const locate = async () => {
        if (!interactive || option.dataMode !== 'bound') return;
        const lease = location.current, current = () => location.current.active && location.current.scope === lease.scope && location.current.key === lease.key && readToken() === lease.actor;
        try {
            const graph = parseProcessGraph(option.graph), node = graph.nodes.find(item => processKey(item.id) === processKey(option.currentNode as ProcessRef));
            const sources = scene.snapshot?.entitySources || [], matches = node?.sceneFeature ? sources.filter(item => [item.ref, item.name].includes(node.sceneFeature)) : sources;
            if (!node?.sceneEntity || matches.length !== 1) throw Error('节点需要唯一的场景实体映射');
            const success = await scene.execute({ type: 'entity', ref: matches[0].ref, entityRef: node.sceneEntity, focus: true }); if (!current()) return; if (!success) throw Error(scene.message || '场景定位失败'); setError('');
        } catch (reason) { if (current()) setError(reason instanceof Error ? reason.message : '场景定位失败'); }
    };
    useRenderStatus(props.dataState?.error, props.dataState?.loading);
    return <ProcessWorkspace identity={identity} graph={option.graph} heading={String(option.heading || '工艺流程')} meta={option.dataMode === 'sample' ? '示例工艺' : monitor.stale ? '状态数据已过期' : '工艺示意'} style={insightStyle(monitor.option.themePreset, monitor.option.density) as CSSProperties} message={monitor.message} error={error} interactive={interactive} editable={editable} showPortLabels={option.showPortLabels !== false} telemetry={telemetry} currentNode={option.currentNode} currentEdge={option.currentEdge} selectedEntities={monitor.selectedKeys} selectNode={selectNode} selectEdge={selectEdge} begin={() => { actor.current = readToken(); }}
        commit={(graph, base) => { if (!editable || !context?.session) throw Error('当前工艺结构只读'); if (commitProcessGraph(context.session, component.id, graph, base, actor.current)) setCompletion({ graph: JSON.stringify(graph), nodes: graph.nodes.length, edges: graph.edges.length, actor: actor.current }); }}
        extraControls={<Button size="sm" disabled={!interactive || option.dataMode !== 'bound' || option.currentNode === null || option.currentNode === undefined || scene.busy} onClick={() => { void locate(); }}>定位实体</Button>} />;
}
