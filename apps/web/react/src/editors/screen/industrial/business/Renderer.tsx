import { useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { Badge, Button, Input, Select, Textarea, type SelectOption } from '@w3d/ui';
import type { IndustrialActionRef, IndustrialAlarmRow } from '../../../../api/industrial';
import { AnalysisFrame } from '../../charts/analysis/Frame';
import type { ScreenRendererProps } from '../../types';
import { actionLabels, advanceLabel, originLabels, taskStatusLabels } from './model';
import { useIndustrialWorkbench } from './useWorkbench';
import './style.css';

type Model = ReturnType<typeof useIndustrialWorkbench>;
const displayDate = (value: string) => value.replace('T', ' ').replace(/\.\d{3}Z$/, ' UTC');
const origins: SelectOption[] = [{ value: 'operations', label: '运行来源' }, { value: 'business', label: '工序来源' }];
function ReferenceSelect({ label, value, items, empty, disabled, onChange }: { label: string; value: string; items: { id: string; name: string }[]; empty: string; disabled?: boolean; onChange: (value: string) => void }) {
    return <Select label={label} value={value ? JSON.stringify(value) : 'none'} options={[{ value: 'none', label: empty }, ...items.map(item => ({ value: JSON.stringify(item.id), label: item.name }))]} disabled={disabled} onValueChange={value => onChange(value === 'none' ? '' : JSON.parse(value))} />;
}
function SessionHistory({ model }: { model: Model }) {
    const { controller, active } = model, state = controller.history;
    return <details className="business-panel-history" onToggle={event => { if (event.currentTarget.open) void controller.loadSessions(); }}>
        <summary>项目其他会话记录</summary><div className="business-panel-toolbar">
            <ReferenceSelect label="来源会话" value={state.selected} empty="当前运行会话" disabled={state.busy || state.loading || !active} items={state.sessions.map(session => ({ id: session.id, name: `${session.isOwn ? '本人' : '其他用户'} · ${session.businessDate} · ${session.operationsScenario}/${session.businessScenario} · ${session.id}${session.id === state.active ? '（当前）' : ''}` }))} onChange={id => { void controller.selectHistory(id); }} />
            <Button size="sm" disabled={state.busy || state.loading || !active} onClick={() => { void controller.loadSessions(); }}>{state.loading ? '加载会话…' : '刷新会话列表'}</Button>
            {state.selected && <Button size="sm" disabled={state.busy || !state.canResume} onClick={() => { void controller.resumeHistory(); }}>恢复本人来源会话与固定配置</Button>}
        </div><p>默认仅显示当前会话。查看其他会话只读取已保存记录；显式恢复后使用该会话保留的场景、资源版本和情景。</p>
        {state.selected && <p>配置指纹：{state.configVersion}<br />{state.reason || '本人合法会话可显式恢复；不可用的固定资源或版本将拒绝恢复。'}</p>}
    </details>;
}
function Messages({ model }: { model: Model }) {
    const { controller, state } = model;
    return <div className="business-panel-messages">{controller.readonlyMessage && <p role="status">{controller.readonlyMessage}</p>}
        {state.error && <p role="alert" className="business-panel-error">{state.error}</p>}{state.notice && <p role="status">{state.notice}</p>}
        {state.pending && <p role="status">上一条操作结果尚未确认。<Button size="sm" disabled={state.busy || !controller.writable} onClick={() => { void controller.submit(); }}>重试上次操作</Button></p>}
    </div>;
}
function EntityChoice({ model, label = '对象', disabled }: { model: Model; label?: string; disabled: boolean }) {
    return <label>{label}<ReferenceSelect label={model.option.heading + ' ' + label} value={model.state.entityRef} empty="请选择当前来源对象" disabled={disabled} items={model.controller.entities.map(entity => ({ id: entity.ref, name: `${entity.name} · ${entity.ref}` }))} onChange={ref => model.controller.chooseEntity(ref)} /></label>;
}
function TaskContent({ model }: { model: Model }) {
    const { option, state, controller, active } = model, selected = controller.selectedTask, filtered = controller.filteredTasks;
    const [draft, setDraft] = useState({ title: '', owner: '', dueAt: '', note: '' }), [transitionNote, setTransitionNote] = useState(''), [scrollTick, setScrollTick] = useState(0);
    const pane = useRef<HTMLDivElement>(null), anchor = useRef<{ pane: HTMLDivElement; task: string; top: number; height: number; ready: boolean } | null>(null);
    const disabled = !controller.writable || state.busy || state.pending || state.loading, records = state.records;
    useLayoutEffect(() => { setTransitionNote(''); anchor.current = null; }, [selected?.id]);
    useLayoutEffect(() => {
        const saved = anchor.current;
        if (saved?.ready) { if (saved.pane === pane.current && selected?.id === saved.task) saved.pane.scrollTop = saved.top + saved.pane.scrollHeight - saved.height; anchor.current = null; }
    }, [records.items, records.error, selected?.id, scrollTick]);
    const loadRecords = async (load: () => Promise<boolean>) => {
        if (pane.current && selected && records.items.length) anchor.current = { pane: pane.current, task: selected.id, top: pane.current.scrollTop, height: pane.current.scrollHeight, ready: false };
        await load(); if (anchor.current) anchor.current.ready = true; setScrollTick(value => value + 1);
    };
    const create = async (event: FormEvent) => {
        event.preventDefault(); const entity = controller.entity, values = { ...draft }, inspector = state.inspectorRef, record = state.inspectionRecordRef, camera = state.requestedCameraRef;
        if (!entity || !controller.allows('task.create', entity.availableActions) || !values.title.trim() || !values.owner.trim() || !values.dueAt || !values.note.trim()) return;
        if (await controller.submit(meta => ({ actionRef: 'task.create', input: { ...meta, origin: entity.origin, entityRef: entity.ref, draft: values, ...(inspector ? { inspectorRef: inspector } : {}), ...(record ? { inspectionRecordRef: record } : {}), ...(camera ? { cameraRef: camera } : {}) } }))) setDraft({ title: '', owner: '', dueAt: '', note: '' });
    };
    const canTransition = (action: 'advance' | 'return') => controller.allows(`task.${action}`, selected?.availableActions.map(value => `task.${value}`) || []);
    const transition = async (action: 'advance' | 'return') => {
        const note = transitionNote.trim(); if (!selected || !note || !canTransition(action)) return;
        if (await controller.submit(meta => ({ actionRef: `task.${action}`, taskId: selected.id, input: { ...meta, note } }))) setTransitionNote('');
    };
    return <div className="business-panel-tasks"><div className="business-panel-toolbar">
        <Select label="任务来源" value={option.origin} options={origins} disabled={!active || state.busy || state.pending} onValueChange={origin => controller.setOrigin(origin as typeof option.origin)} />
        <Input type="search" aria-label="搜索任务" placeholder="标题、负责人、对象" value={state.search} disabled={!active || state.busy || state.pending} onChange={event => controller.setFilters({ search: event.target.value })} />
        <Select label="任务状态" value={state.status} options={[{ value: 'all', label: '全部状态' }, ...Object.entries(taskStatusLabels).map(([value, label]) => ({ value, label }))]} disabled={!active || state.busy || state.pending} onValueChange={status => controller.setFilters({ status: status as typeof state.status })} />
    </div><p className="business-panel-meta">{filtered.length} / {state.pages.page?.total ?? '—'} 个任务 · {controller.businessDate || '业务日期待接入'}</p>
        <div className="business-panel-split"><div className="business-panel-task-list" aria-label="任务列表">
            {filtered.map(task => <button type="button" key={task.id} className="business-panel-task" aria-pressed={task.id === state.taskRef} disabled={!active || state.busy || state.pending} onClick={() => controller.selectTask(task.id)}><strong>{task.title}</strong><Badge tone={task.status === 'completed' ? 'success' : task.status === 'review' ? 'warning' : 'neutral'}>{taskStatusLabels[task.status]}</Badge><span>{task.owner} · {task.entityName || task.entityId}</span><small>期限 {displayDate(task.dueAt)}</small></button>)}
            {state.pages.loading && <p role="status">正在加载任务…</p>}{state.pages.error && <p role="alert" className="business-panel-error">{state.pages.error}<Button size="sm" disabled={!active || state.pages.loading} onClick={() => { void (state.pages.conflict ? controller.refresh() : controller.pages.retry()); }}>{state.pages.conflict ? '刷新任务列表' : '重试任务列表'}</Button></p>}
            {state.pages.page?.nextAfter && <Button size="sm" disabled={!active || state.pages.loading || state.pages.conflict} onClick={() => { void controller.pages.loadMore(); }}>加载更多任务</Button>}
            {!filtered.length && !state.loading && !state.pages.loading && !state.pages.error && <p>{state.data.tasks.length ? '没有匹配的任务' : controller.readonlyMessage || '当前会话尚无任务'}</p>}
        </div><div className="business-panel-detail" ref={pane} aria-label="任务详情与表单">
            <details open={!selected}><summary>创建任务</summary><form onSubmit={event => { void create(event); }}><fieldset disabled={disabled} className="business-panel-form">
                <EntityChoice model={model} disabled={disabled} />
                {state.inspectorRef && <p>关联巡视对象：{state.inspectorRef}。需要固定观察事实时，请选择已保存的巡视记录。</p>}
                <label>关联已保存巡视记录<ReferenceSelect label="任务关联巡视记录" value={state.inspectionRecordRef} empty="不关联已保存记录" disabled={disabled} items={controller.inspectionRecords.map(record => ({ id: record.id, name: `${record.time} · ${record.result} · ${record.id}` }))} onChange={id => controller.setInspectionRecord(id)} /></label>
                {state.inspectionRecordRef && <p>所选记录：{state.inspectionRecordRef}</p>}{state.requestedCameraRef && <p>关联摄像头：{state.requestedCameraRef}</p>}
                <label>任务标题<Input required maxLength={60} value={draft.title} onChange={event => setDraft({ ...draft, title: event.target.value })} /></label>
                <label>负责人<Input required maxLength={30} value={draft.owner} onChange={event => setDraft({ ...draft, owner: event.target.value })} /></label>
                <label>期限（项目业务时区）<Input required type="datetime-local" value={draft.dueAt} onChange={event => setDraft({ ...draft, dueAt: event.target.value })} /></label>
                <label>任务说明<Textarea required maxLength={500} rows={3} value={draft.note} onChange={event => setDraft({ ...draft, note: event.target.value })} /></label>
                {controller.entity?.actionReasons['task.create'] && <p>{controller.entity.actionReasons['task.create']}</p>}
                <Button type="submit" size="sm" disabled={!controller.allows('task.create', controller.entity?.availableActions || [])}>创建任务</Button>
            </fieldset></form></details>
            {selected ? <section className="business-panel-form" aria-label="任务详情"><h4>{selected.title}</h4><p>{originLabels[selected.origin]} · {selected.entityId} · {selected.scenario} · {taskStatusLabels[selected.status]}</p><p>负责人：{selected.owner}<br />期限：{displayDate(selected.dueAt)}</p><p className="business-panel-note">{selected.note}</p>
                {selected.inspectionContext && <details><summary>派单时的巡视事实</summary>{selected.inspectionRecordId && <p>关联记录：{selected.inspectionRecordId}</p>}<p>{selected.inspectionContext.operator || selected.inspectionContext.inspectorId || '人工观察'} · {selected.inspectionContext.time}</p>{selected.inspectionContext.routeId && <p>路线：{selected.inspectionContext.routeName || selected.inspectionContext.routeId}{selected.inspectionContext.missionTime !== undefined && ` · 任务时刻 ${selected.inspectionContext.missionTime.toFixed(1)} 秒`}</p>}{selected.inspectionContext.waypoint && <p>巡视目标：{selected.inspectionContext.waypoint}</p>}{selected.inspectionContext.cameraContext && <p>摄像头：{selected.inspectionContext.cameraContext.name} · {selected.inspectionContext.cameraContext.id}</p>}{selected.inspectionContext.result && <p>{selected.inspectionContext.result} · {selected.inspectionContext.note}</p>}</details>}
                {selected.readonlyReason && <p role="status">{selected.readonlyReason}</p>}{state.historySessionId && <Button size="sm" disabled={state.busy || state.pending || !controller.history.canResume} onClick={() => { void controller.resumeHistory(selected.id); }}>恢复此任务的来源会话与情景</Button>}
                {selected.status !== 'completed' && <><label>处理 / 复核 / 退回说明<Textarea maxLength={500} rows={3} disabled={disabled} placeholder="填写本次处理事实与结论" value={transitionNote} onChange={event => setTransitionNote(event.target.value)} /></label><div className="business-panel-toolbar"><Button size="sm" disabled={!canTransition('advance') || !transitionNote.trim()} onClick={() => { void transition('advance'); }}>{advanceLabel(selected.status)}</Button>{selected.status === 'review' && <Button size="sm" disabled={!canTransition('return') || !transitionNote.trim()} onClick={() => { void transition('return'); }}>退回处理</Button>}</div></>}
                <h4>处理记录 <small>{records.items.length} / {records.total}</small></h4>{records.loading && <p role="status">正在加载记录…</p>}{records.error && <p role="alert" className="business-panel-error">{records.error}<Button size="sm" disabled={!active || records.loading} onClick={() => { if (records.conflict) void controller.refresh(); else void loadRecords(controller.records.retry); }}>{records.conflict ? '刷新任务' : '重试记录'}</Button></p>}{records.before && <Button size="sm" disabled={!active || records.loading || records.conflict} onClick={() => { void loadRecords(controller.records.loadOlder); }}>加载更早记录</Button>}
                <ol className="business-panel-records">{records.items.map(record => <li key={record.id}><strong>{taskStatusLabels[record.status] || record.action}</strong><time>{displayDate(record.time)}</time><p>{record.note}</p><small>{record.userId}</small></li>)}</ol>
            </section> : <p>选择任务查看处理记录，或填写表单创建任务。</p>}
        </div></div></div>;
}
const alarmActions = ['alarm.acknowledge', 'alarm.process', 'alarm.recover', 'alarm.complete'] as const;
const handlingLabels = { pending: '待确认', acknowledged: '已确认', processing: '处理中', completed: '已完成' };
function ActionContent({ model }: { model: Model }) {
    const { option, state, controller, active } = model, [result, setResult] = useState<'' | '正常' | '发现问题' | '待人工确认'>(''), [note, setNote] = useState('');
    const disabled = !controller.writable || state.busy || state.pending || state.loading;
    const act = async (alarm: IndustrialAlarmRow, actionRef: typeof alarmActions[number]) => { if (controller.allows(actionRef, alarm.availableActions)) await controller.submit(meta => ({ actionRef, input: { ...meta, entityRef: alarm.entityId } })); };
    const observe = async (event: FormEvent) => {
        event.preventDefault(); const entity = controller.entity, text = note.trim(), camera = state.requestedCameraRef, inspector = state.inspectorRef;
        if (!entity || !result || !text || !controller.allows('observation.create', entity.availableActions)) return;
        if (await controller.submit(meta => ({ actionRef: 'observation.create', input: { ...meta, origin: entity.origin, entityRef: entity.ref, result, note: text, ...(camera ? { cameraRef: camera } : {}), ...(inspector ? { inspectorRef: inspector } : {}) } }))) { setNote(''); setResult(''); }
    };
    return <div className="business-panel-action-body"><section aria-label="工序异常"><h4>工序异常 <small>{controller.businessDate}</small></h4>{state.data.alarms.map(alarm => <article key={alarm.id} className="business-panel-alarm"><div className="business-panel-toolbar"><strong>{alarm.message || alarm.title || alarm.name || alarm.entityId}</strong><Badge tone={alarm.signalState === 'active' ? 'warning' : 'success'}>{alarm.signalState === 'active' ? '信号激活' : '信号已恢复'}</Badge></div><p>{alarm.entityId} · {handlingLabels[alarm.handlingState]}</p><div className="business-panel-toolbar">{alarmActions.map(action => <Button size="sm" key={action} disabled={!controller.allows(action, alarm.availableActions)} title={alarm.actionReasons[action] || ''} onClick={() => { void act(alarm, action); }}>{actionLabels[action]}</Button>)}</div>{alarm.actionReasons['alarm.complete'] && <p>{alarm.actionReasons['alarm.complete']}</p>}<p>模拟恢复仅改变当前业务会话信号，不控制现场设备。</p>{Boolean(alarm.records?.length) && <details><summary>异常处理记录</summary><ol className="business-panel-records">{alarm.records?.map((record, index) => <li key={index}><strong>{actionLabels[`alarm.${record.action}` as IndustrialActionRef] || record.action}</strong><time>{record.time}</time><small>{record.userId}</small></li>)}</ol></details>}</article>)}{!state.data.alarms.length && !state.loading && <p>{controller.readonlyMessage || '当前业务日期无异常记录'}</p>}</section>
        <section aria-label="巡视记录"><h4>人工巡视与摄像头记录</h4><form onSubmit={event => { void observe(event); }}><fieldset disabled={disabled} className="business-panel-form"><label>来源<Select label="巡视来源" value={option.origin} options={origins} disabled={disabled} onValueChange={origin => controller.setOrigin(origin as typeof option.origin)} /></label><EntityChoice model={model} disabled={disabled} />
            {state.inspectorRef && <p>关联巡视对象：{state.inspectorRef}</p>}
            <label>摄像头上下文<ReferenceSelect label="巡视摄像头上下文" value={state.requestedCameraRef} empty="不关联摄像头" items={state.data.cameras.map(camera => ({ id: camera.id, name: `${camera.name} · ${camera.id}` }))} disabled={disabled} onChange={ref => controller.setCamera(ref)} /></label>
            <label>巡视结果<Select label="巡视结果" value={result || 'none'} options={[{ value: 'none', label: '请选择巡视结果' }, ...['正常', '发现问题', '待人工确认'].map(value => ({ value, label: value }))]} disabled={disabled} onValueChange={value => setResult(value === 'none' ? '' : value as typeof result)} /></label>
            <label>巡视说明<Textarea required rows={3} maxLength={500} value={note} onChange={event => setNote(event.target.value)} placeholder="填写实际观察结果与需要跟进的事项" /></label>{controller.entity?.actionReasons['observation.create'] && <p>{controller.entity.actionReasons['observation.create']}</p>}<Button size="sm" type="submit" disabled={!result || !note.trim() || !controller.allows('observation.create', controller.entity?.availableActions || [])}>保存巡视记录</Button>
        </fieldset></form><h4>已保存记录</h4><ol className="business-panel-records">{state.data.observations.map(record => <li key={record.id}><strong>{record.result} · {originLabels[record.origin]}</strong><time>{record.time}</time><p>{record.note}</p><small>{record.entityId}{record.cameraRef && ` · 摄像头 ${record.cameraRef}`}</small>{record.inspectorId && <small>巡视对象 {record.operator || record.inspectorId} · 路线 {record.routeId || '—'}{record.missionTime !== undefined && ` · ${record.missionTime.toFixed(1)} 秒`}</small>}<Button size="sm" disabled={!active || !controller.canCreateTaskFromRecord(record)} onClick={() => controller.createTaskFromRecord(record.id)}>从此记录创建任务</Button></li>)}</ol>{!state.data.observations.length && !state.loading && <p>当前会话尚无已保存的巡视记录</p>}</section>
    </div>;
}
function IndustrialPanel({ kind, ...props }: ScreenRendererProps & { kind: 'TaskWorkbench' | 'BusinessActionPanel' }) {
    const model = useIndustrialWorkbench(props, kind), { option, controller, state } = model;
    const identity = JSON.stringify([model.identity, state.context?.sessionId, state.historySessionId]);
    return <div className="screen-business-panel" data-runtime-control><AnalysisFrame option={option} subtitle={<Button size="sm" disabled={!model.active || state.loading || state.busy} onClick={() => { void controller.refresh(); }}>{state.loading ? '加载中…' : '刷新'}</Button>} toolbar={option.dataMode === 'bound' ? <SessionHistory model={model} /> : undefined}><div className="business-panel-body"><Messages model={model} />{option.dataMode !== 'pending' && (kind === 'TaskWorkbench' ? <TaskContent key={identity} model={model} /> : <ActionContent key={identity} model={model} />)}</div></AnalysisFrame></div>;
}
export function TaskWorkbenchRenderer(props: ScreenRendererProps) { return <IndustrialPanel {...props} kind="TaskWorkbench" />; }
export function BusinessActionPanelRenderer(props: ScreenRendererProps) { return <IndustrialPanel {...props} kind="BusinessActionPanel" />; }
