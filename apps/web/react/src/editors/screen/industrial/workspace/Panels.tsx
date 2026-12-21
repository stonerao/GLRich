import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Button, Checkbox, Input, OverlayAppearance, Select } from '@w3d/ui';
import { record, type DataRecord } from '@w3d/screen-core';
import { usePageControlContext } from '../../data/provider';
import { useVideoScene } from '../../monitor/video/scene';
import type { ScreenRendererProps } from '../../types';
import type { BusinessObject, WorkspaceOption } from './model';
import type { IndustrialWorkbench } from './registry';
import { workspaceAppearance } from './theme';
import './style.css';

const categories = [{ value: 'all', label: '综合态势' }, { value: 'vehicle', label: '车辆运输' }, { value: 'person', label: '人员定位' }, { value: 'device', label: '设备状态' }, { value: 'inspection', label: '智能巡视' }];
const types: Record<string, string> = { vehicle: '车辆', person: '人员', device: '设备 / 装置组', drone: '无人机', robot: '道路机器人' };
type PanelAction = (action: string, params?: DataRecord) => Promise<boolean>;

function objectTail(item: BusinessObject) {
    if (item.type === 'drone' || item.type === 'robot') return [typeof item.progress === 'number' ? `${Math.round(item.progress * 100)}%` : '', typeof item.battery === 'number' ? `${item.battery}% 电量` : ''].filter(Boolean).join(' · ');
    if (item.type === 'vehicle' && typeof item.speed === 'number') return `${Math.round(item.speed * 3.6)} km/h`;
    return item.offline ? '数据陈旧' : item.type === 'person' ? String(item.role || '') : item.type === 'device' ? '代表测点' : '';
}

function ObjectDirectory({ objects, rows, selectedId, ui, operations, disabled, search, setSearch, act }: { objects: BusinessObject[]; rows: BusinessObject[]; selectedId?: string; ui: DataRecord; operations: boolean; disabled: boolean; search: string; setSearch(value: string): void; act: PanelAction }) {
    const inspection = operations && ui.category === 'inspection', clock = record(ui.clock);
    const summary = inspection ? [['无人机', objects.filter(item => item.type === 'drone').length], ['道路机器人', objects.filter(item => item.type === 'robot').length], ['执行中', objects.filter(item => ['drone', 'robot'].includes(item.type) && !item.complete && item.status !== '待命').length]] : [['运输车辆', objects.filter(item => item.type === 'vehicle').length], ['在册人员', objects.filter(item => item.type === 'person').length], ['设备 / 装置组', objects.filter(item => item.type === 'device').length]];
    return <>
        <p className="industrial-workspace-note">{clock.replay ? '演示回放 · 只读' : '运行对象'} · 位置待现场校准</p>
        <div className="industrial-panel-summary">{summary.map(([label, value]) => <div key={label}><strong>{value}</strong><span>{label}</span></div>)}</div>
        <form className="industrial-workspace-search" onSubmit={event => { event.preventDefault(); void act('set_filters', { keyword: search, clearSearch: !search }); }}><Input type="search" aria-label="详情面板 搜索对象" placeholder="名称、区域或设备编号" value={search} onChange={event => setSearch(event.currentTarget.value)} disabled={disabled} /><Button size="sm" type="submit" disabled={disabled}>搜索</Button></form>
        {operations && <Select label="详情面板 运行分类" value={String(ui.category || 'all')} options={categories} disabled={disabled} onValueChange={category => { void act('set_filters', { category }); }} />}
        {inspection && <Select label="详情面板 巡视对象类型" value={String(ui.inspectionKind || 'all')} options={[{ value: 'all', label: '全部巡视对象' }, { value: 'drone', label: '无人机' }, { value: 'robot', label: '道路机器人' }]} disabled={disabled} onValueChange={inspectionKind => { void act('set_filters', { inspectionKind }); }} />}
        <label className="industrial-panel-filter"><Checkbox checked={Boolean(ui.onlyIssues)} disabled={disabled} onCheckedChange={onlyIssues => { void act('set_filters', { onlyIssues: onlyIssues === true }); }} />仅异常与离线对象</label>
        <div className="industrial-workspace-objects" role="group" aria-label="详情面板 对象列表">{rows.map(item => <Button key={item.id} size="sm" variant={selectedId === item.id ? 'secondary' : 'ghost'} aria-pressed={selectedId === item.id} disabled={disabled} onClick={() => { void act('select_object', { id: item.id }); }}><span>{item.name}<small>{item.issue || item.area || ''}</small></span><span>{item.status || item.state || '—'}<small>{objectTail(item)}</small></span></Button>)}{!rows.length && <p className="industrial-workspace-note">没有匹配对象，请调整搜索或筛选。</p>}</div>
        <p className="industrial-workspace-note">{ui.mode === 'sandbox' ? '本地演示' : '当前运行会话'} · {clock.playing === true ? '运行中' : clock.playing === false ? '已暂停' : '等待运行时钟'}</p>
    </>;
}

function ObjectAttention({ objects, selected, attention, disabled, ui, showAttention, showSelected, act }: { objects: BusinessObject[]; selected: BusinessObject | undefined; attention: boolean; disabled: boolean; ui: DataRecord; showAttention(): void; showSelected(): void; act: PanelAction }) {
    const concerns = objects.filter(item => item.issue || item.offline), clock = record(ui.clock), scenario = typeof ui.scenario === 'string' ? ui.scenario : 'waiting';
    const pick = async (id: string) => { if (await act('set_filters', { category: 'all', clearSearch: true, clearArea: true, onlyIssues: false })) { showSelected(); await act('select_object', { id }); } };
    if (selected && !attention) {
        const facts = [['作业状态', selected.status || selected.state], ['所属区域', selected.area], ['设备 / 人员工号', selected.code], ['负责人 / 班组', selected.owner], ['通信', selected.offline ? '离线 / 数据陈旧' : selected.offline === false ? '在线' : undefined]].filter(([, value]) => value !== undefined && value !== null && value !== '');
        return <>
            <div className="industrial-panel-heading"><h4>{selected.name}</h4><Button size="sm" variant="ghost" onClick={showAttention}>查看运行关注</Button></div>
            <p className="industrial-workspace-note">{types[selected.type] || '运行对象'}{selected.area ? ` · ${selected.area}` : ''}</p>
            {(selected.issue || selected.offline) && <p className="industrial-panel-warning">{selected.issue || '数据离线 / 陈旧'}</p>}
            <dl className="industrial-panel-facts">{facts.map(([label, value]) => <div key={String(label)}><dt>{label}</dt><dd>{String(value)}</dd></div>)}</dl>
            <div className="industrial-workspace-actions">{[['对象详情 / 记录', 'open_process_detail', undefined], ['附近监控', 'open_monitor', undefined], ['定位 / 跟随 / 巡视', 'set_panel', { panel: 'right', opened: true }], ['检查任务', 'set_panel', { panel: 'task', opened: true }], ['异常处置', 'set_panel', { panel: 'alarms', opened: true }], ['巡视记录', 'set_panel', { panel: 'observations', opened: true }]].map(([label, action, params]) => <Button key={String(label)} size="sm" disabled={disabled} onClick={() => { void act(String(action), params as DataRecord | undefined); }}>{label as string}</Button>)}</div>
            {selected.metrics?.map(metric => <Button key={metric.id} size="sm" variant="ghost" disabled={disabled} onClick={() => { void act('open_entity_metric', { metricRef: metric.id }); }}>{metric.name} · {metric.value ?? '—'} {metric.unit}</Button>)}
        </>;
    }
    return <>
        <div className="industrial-panel-heading"><h4>运行关注</h4><span>{concerns.length} 项待关注</span></div>
        {selected && <Button size="sm" variant="ghost" onClick={showSelected}>返回 {selected.name} 详情</Button>}
        <p className="industrial-workspace-note">选择对象可查看位置、作业过程和关联任务。</p>
        <div className="industrial-panel-summary"><div><strong>{objects.filter(item => item.issue).length}</strong><span>激活异常</span></div><div><strong>{objects.filter(item => item.offline).length}</strong><span>离线对象</span></div></div>
        <strong>异常与离线</strong>{concerns.length ? concerns.map(item => <Button key={item.id} size="sm" variant="ghost" disabled={disabled} onClick={() => { void pick(item.id); }}>{item.name} · {item.issue || '数据离线 / 陈旧'}</Button>) : <p className="industrial-workspace-note">当前没有异常与离线对象。</p>}
        <Select label="详情面板 演示情景" value={scenario} disabled={disabled || Boolean(clock.replay) || scenario === 'waiting'} options={[{ value: 'waiting', label: '等待运行时情景', disabled: true }, { value: 'normal', label: '日常运行' }, { value: 'incident', label: '异常演示' }]} onValueChange={value => { void act('ui_operations_scenario', { scenario: value }); }} />
        <p className="industrial-workspace-note">异常可关联附近巡视人员，登记检查任务并完成处理。</p>
    </>;
}

export function WorkspacePanelRenderer({ component, editing, interacting }: ScreenRendererProps) {
    const option = component.option as unknown as WorkspaceOption, context = usePageControlContext(), scene = useVideoScene(option.sceneRef || '');
    const registry = context!.scope.industrialWorkbenches, [, changed] = useState(0), [error, setError] = useState(''), [search, setSearch] = useState('');
    const owner = useMemo(() => registry.createIndustrialWorkbenchUIOwner(component.id), [registry, component.id]);
    const lease = useRef<{ provider: IndustrialWorkbench | null; abort: AbortController; owned: boolean } | null>(null);
    const [attention, setAttention] = useState<{ provider: IndustrialWorkbench | null; selectedId: string } | null>(null);
    const canvas = context!.document.editCanvasConfig; let provider: IndustrialWorkbench | null = null, connectionError = '';
    try { if (scene.target) provider = registry.getIndustrialWorkbench({ businessProjectId: String(canvas.projectId || ''), pageUid: String(canvas.pageUid || ''), sceneRef: scene.target.id }); }
    catch (reason) { connectionError = reason instanceof Error ? reason.message : '工作台引用不唯一'; }
    const state = provider?.getState(), panelMode = option.variant === 'workspace-panel', interactive = Boolean(context?.eventsEnabled && (!editing || interacting === true));
    const connected = option.dataMode === 'bound' && state?.ready === true && state.active === true && state.workspace === (option.defaultWorkspace || 'operations') && (panelMode || state.dialog === 'metric');
    const disabled = !interactive || !connected || state?.ready !== true || state.busy === true || !provider?.executeUI, ui = record(state?.ui), keyword = String(ui.keyword || '');
    useEffect(() => registry.onIndustrialWorkbenchChanged(() => changed(value => value + 1)), [registry]);
    useEffect(() => setSearch(keyword), [provider, keyword]);
    useLayoutEffect(() => {
        const current = { provider, abort: new AbortController(), owned: false }; lease.current = current; setError('');
        return () => { current.abort.abort(); if (current.owned) current.provider?.releaseOwner?.(owner); if (lease.current === current) lease.current = null; };
    }, [registry, provider, owner, interactive]);
    const act: PanelAction = async (action, params = {}) => {
        const current = lease.current;
        if (!provider?.executeUI || disabled || !current || current.provider !== provider || current.abort.signal.aborted) return false;
        setError(''); current.owned = true;
        try { const result = await provider.executeUI(action, params, { owner, signal: current.abort.signal }); return lease.current === current && !current.abort.signal.aborted && result !== false; }
        catch (reason) { if (lease.current === current && !current.abort.signal.aborted) setError(reason instanceof Error ? reason.message : '工作台操作失败'); return false; }
    };
    const appearance = workspaceAppearance(option.themePreset, option.density);
    if (!panelMode) return <OverlayAppearance value={appearance}><section className="industrial-workspace industrial-trend" data-runtime-control={interactive || undefined} data-density={option.density} style={appearance} aria-label={option.heading || '趋势范围'}>
        {connected ? <><strong>{state?.trend?.name || '指标趋势'}</strong>{state?.workspace === 'operations' ? <p>运行趋势 · SDK 相对秒时间轴</p> : <div className="industrial-workspace-actions" role="group" aria-label="趋势范围">{[7, 30].map(days => <Button key={days} size="sm" disabled={disabled} aria-pressed={(state?.workspace === 'dashboard' ? state.dashboardDays : state?.days) === days} onClick={() => { void act('set_trend_days', { days }); }}>{days} 天</Button>)}</div>}{state?.workspace === 'business' && <p>较前日 {typeof state.trend?.dayChange === 'number' ? state.trend.dayChange : '--'} {state.trend?.unit}</p>}</> : <p role="status">{connectionError || scene.message || '等待当前工作台的指标趋势'}</p>}
        {(error || state?.error) && <p role="alert" className="form-error">{error || state?.error}</p>}
    </section></OverlayAppearance>;
    if (state?.sceneOnly || state?.dialog === 'monitor' || state?.cadActive) return null;
    const objects = connected ? (provider?.getObjects?.() || []) as BusinessObject[] : [], selected = Object.keys(record(ui.selected)).length ? record(ui.selected) as BusinessObject : objects.find(item => item.id === state?.selectedId);
    const rows = objects.filter(item => provider?.isObjectVisible?.(item.id) !== false).sort((a, b) => Number(Boolean(b.issue)) - Number(Boolean(a.issue)) || Number(Boolean(b.offline)) - Number(Boolean(a.offline)));
    const attentionOpen = attention?.provider === provider && attention.selectedId === state?.selectedId;
    return <OverlayAppearance value={appearance}><section className="industrial-workspace industrial-workspace-panel" data-w3d-label-occlusion={scene.target?.id} data-runtime-control={interactive || undefined} data-density={option.density} style={appearance} aria-label={option.heading || '工作区详情'} aria-busy={state?.busy === true} onWheel={event => event.stopPropagation()}>
        <header className="industrial-workspace-header"><h3>{option.heading || (option.panelSide === 'right' ? '对象详情' : '运行目录')}</h3></header>
        <div className="industrial-workspace-body">{!connected ? <p role="status">{connectionError || scene.message || '等待当前活动工作台'}</p> : option.panelSide === 'right' ? <ObjectAttention objects={objects} selected={selected} attention={attentionOpen} disabled={disabled} ui={ui} showAttention={() => setAttention({ provider, selectedId: String(state?.selectedId || '') })} showSelected={() => setAttention(null)} act={act} /> : <ObjectDirectory objects={objects} rows={rows} selectedId={state?.selectedId} ui={ui} operations={state?.workspace === 'operations'} disabled={disabled} search={search} setSearch={setSearch} act={act} />}
        {(error || state?.error) && <p role="alert" className="form-error">{error || state?.error}</p>}</div>
    </section></OverlayAppearance>;
}
