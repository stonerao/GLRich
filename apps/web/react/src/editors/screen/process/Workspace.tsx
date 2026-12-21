import { useCallback, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react';
import { Button } from '@w3d/ui';
import type { AnalysisRow } from '@w3d/screen-core';
import type { MonitorFields } from '../monitor/types';
import type { StatusRule } from '../monitor/status';
import { createProcessDraft, type ProcessDraft } from './draft';
import { emptyProcessGraph, parseProcessGraph, processIssues, processKey, processStates, type ProcessGraph, type ProcessRef } from './model';
import { ProcessSurface, type ProcessFlowInstance } from './graph/Surface';
import { ProcessProperties } from './graph/Properties';
import './style.css';

export interface ProcessWorkspaceProps {
    identity: unknown; graph: unknown; heading: string; meta?: string; style?: CSSProperties; message?: string; error?: string;
    interactive: boolean; editable: boolean; showPortLabels: boolean; currentNode?: unknown; currentEdge?: unknown; selectedEntities?: Set<string>;
    telemetry: { rows: AnalysisRow[]; fields: MonitorFields; rules: StatusRule[] };
    selectNode?: (id: ProcessRef) => void; selectEdge?: (id: ProcessRef) => void; begin?: () => void;
    commit?: (graph: ProcessGraph, base: string) => void | boolean; extraControls?: ReactNode; draft?: ProcessDraft;
}
export function ProcessWorkspace(props: ProcessWorkspaceProps) {
    const ownedDraft = useMemo(createProcessDraft, [props.identity]), draft = props.draft || ownedDraft, state = useSyncExternalStore(draft.subscribe, draft.getSnapshot), [details, setDetails] = useState(false), flow = useRef<ProcessFlowInstance | null>(null);
    const source = JSON.stringify(props.graph), parsed = useMemo(() => { try { return { graph: parseProcessGraph(props.graph), error: '' }; } catch (reason) { return { graph: emptyProcessGraph(), error: reason instanceof Error ? reason.message : '工艺结构无效' }; } }, [source]);
    const graph = state.graph || parsed.graph, editing = Boolean(state.graph && props.editable && props.interactive), nodeRef = state.graph ? state.node : props.currentNode, edgeRef = state.graph ? state.edge : props.currentEdge;
    const node = nodeRef === null || nodeRef === undefined ? null : graph.nodes.find(item => processKey(item.id) === processKey(nodeRef as ProcessRef)) || null;
    const edge = edgeRef === null || edgeRef === undefined ? null : graph.edges.find(item => processKey(item.id) === processKey(edgeRef as ProcessRef)) || null;
    const validation = useMemo(() => { try { return processIssues(parseProcessGraph(graph)); } catch (reason) { return [reason instanceof Error ? reason.message : '结构无效']; } }, [graph]);
    const result = useMemo(() => { try { return { states: processStates(graph, props.message ? [] : props.telemetry.rows, props.telemetry.fields, props.telemetry.rules), error: '' }; } catch (reason) { return { states: processStates(graph, [], props.telemetry.fields, props.telemetry.rules), error: reason instanceof Error ? reason.message : '状态数据无效' }; } }, [graph, props.telemetry, props.message]);
    const chooseNode = (id: ProcessRef) => { if (!props.interactive) return; if (state.graph) draft.selectNode(id); else props.selectNode?.(id); };
    const chooseEdge = (id: ProcessRef) => { if (!props.interactive) return; if (state.graph) draft.selectEdge(id); else props.selectEdge?.(id); setDetails(true); };
    const ready = useCallback((instance: ProcessFlowInstance | null) => { flow.current = instance; }, []);
    const apply = () => {
        if (!editing) return;
        try { if (source !== state.base) throw Error('工艺结构已被其它操作修改，请取消后重新读取'); const graph = draft.validated(); if (props.commit?.(graph, state.base) !== false) draft.cancel(); }
        catch (reason) { draft.error(reason instanceof Error ? reason.message : '工艺结构应用失败'); }
    };
    const message = parsed.error || result.error || props.message;
    return <section className="screen-process-diagram" style={props.style} aria-label={props.heading} data-runtime-control={props.interactive || undefined}>
        <header className="process-header"><h3>{props.heading}</h3><span>{props.meta || '工艺示意'} · {graph.nodes.length} 节点／{graph.edges.length} 连接</span></header>
        <div className="process-toolbar" onPointerDown={event => event.stopPropagation()}>
            <Button size="sm" disabled={!props.interactive} onClick={() => { void flow.current?.fitView({ padding: .18 }); }}>适应画布</Button>
            <Button size="sm" aria-label="放大工艺图" disabled={!props.interactive} onClick={() => { void flow.current?.zoomIn(); }}>＋</Button><Button size="sm" aria-label="缩小工艺图" disabled={!props.interactive} onClick={() => { void flow.current?.zoomOut(); }}>－</Button>
            <Button size="sm" aria-pressed={details} disabled={!props.interactive} onClick={() => setDetails(!details)}>{details ? '收起详情' : '查看详情'}</Button>
            {props.editable && !state.graph && <Button size="sm" disabled={!props.interactive || Boolean(parsed.error)} onClick={() => { props.begin?.(); draft.begin(props.graph); setDetails(true); }}>编辑流程</Button>}
            {state.graph ? <><Button size="sm" disabled={!editing} onClick={() => draft.addNode()}>添加节点</Button><Button size="sm" disabled={!editing} onClick={() => draft.arrange()}>自动排列</Button><Button size="sm" disabled={!editing || !state.undo.length} onClick={() => draft.step(true)}>撤销编辑</Button><Button size="sm" disabled={!editing || !state.redo.length} onClick={() => draft.step(false)}>重做编辑</Button><Button size="sm" disabled={!editing || !node && !edge} onClick={() => draft.removeSelection()}>删除选中及关联连线</Button><Button size="sm" disabled={!editing} onClick={apply}>校验并应用</Button><Button size="sm" onClick={() => draft.cancel()}>取消编辑</Button></> : props.extraControls}
        </div>
        {message && <p className="process-message" role="status">{message}</p>}
        <div className="process-body" data-details={details || undefined}>
            <ProcessSurface graph={graph} states={result.states} selectedNode={node?.id ?? null} selectedEdge={edge?.id ?? null} selectedEntities={props.selectedEntities} editing={editing} interactive={props.interactive} showPortLabels={props.showPortLabels} fitKey={String(details)} ready={ready}
                selectNode={chooseNode} selectEdge={chooseEdge} move={nodes => { if (editing) draft.move(nodes); }} connect={connection => { if (editing) draft.connect(connection); }} validConnection={connection => editing && !draft.connectionIssue(connection)} />
            {details && <ProcessProperties graph={graph} node={node} edge={edge} draft={draft} editing={editing} interactive={props.interactive} selectEdge={chooseEdge} />}
        </div>
        <footer className="process-footer" role="status">{state.error || props.error || (validation.length ? '待完善：' + validation[0] + (validation.length > 1 ? `（共${validation.length}项）` : '') : state.graph ? '本地编辑草稿；校验并应用后才更新结构' : '箭头表示设计流向；“受影响”由规则推导，设备原始状态保持不变')}</footer>
    </section>;
}
