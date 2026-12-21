import type { DataRecord, ScreenComponent as CreateComponentType } from '@w3d/screen-core';
import type { BusinessObject, WorkspaceBinding, WorkspaceDependencies, WorkspaceRole, WorkspaceState } from './model';
import { visibleOperations } from './model';
import { dashboardDialogBindings, dashboardPatch } from './dashboard';
import type { StatusRule } from '../../monitor/status';
const accepted: Partial<Record<WorkspaceRole, string[]>> = {
    entities: ['EntityTree'], status: ['StatusMatrix'], events: ['EventFeed'], summary: ['ScreenMetricValue', 'IndicatorCard'], metrics: ['PivotTable', 'DataCardList'], trend: ['LineCommon'],
    records: ['PivotTable'], ledger: ['PivotTable'], tasks: ['TaskWorkbench'], alarms: ['BusinessActionPanel', 'EventFeed'], observations: ['BusinessActionPanel', 'EventFeed'],
    monitor: ['CameraBrowser'], production: ['ProductionFlowController'], ledgerSummary: ['PivotTable'], nearbyPeople: ['EntityTree']
};
const dashboardSides = new Set(['left', 'right']);
function operationStatus(entity: BusinessObject) {
    if (entity.offline)
        return 'offline';
    if (entity.issue || entity.health === '异常')
        return 'alarm';
    return entity.health === '正常' && entity.quality === 'good' ? 'normal' : 'unknown';
}
export class WorkspaceBindings {
    private runtime: ReturnType<WorkspaceDependencies['overlays']['createOwner']>;
    private visibility = new Map<string, Map<string, boolean>>();
    private panels = new Map<string, {
        workspace: string;
        role: string;
        components: CreateComponentType[];
        overlayIds: Set<string>;
        exposedIds: Set<string>;
    }>();
    constructor(private deps: WorkspaceDependencies) { this.runtime = deps.overlays.createOwner(); }
    entries(state: WorkspaceState, role?: string) {
        return (this.deps.option().workspaceBindings || []).filter(binding => (binding.workspace === state.workspace || binding.workspace === 'monitor' && role === 'monitor') && (!binding.process || binding.process === state.process) && (!role || binding.role === role));
    }
    target(binding: WorkspaceBinding) {
        const matches = this.deps.components().filter(component => component.id === binding.componentId);
        if (matches.length !== 1)
            throw new Error('工作台绑定组件不存在或引用不唯一');
        const component = matches[0], allowed = accepted[binding.role];
        if (allowed && !allowed.includes(component.key || component.chartConfig?.key || ''))
            throw new Error(`组件 ${component.chartConfig?.title} 不支持 ${binding.role} 展示`);
        return component;
    }
    require(state: WorkspaceState, role: string) {
        const bindings = this.entries(state, role);
        if (!bindings.length)
            throw new Error(`当前工作台未绑定 ${role} 原生组件`);
        return bindings.map(binding => this.nativeTarget(binding));
    }
    private nativeTarget(binding: WorkspaceBinding) {
        const component = this.target(binding), ancestors: Array<{
            component: CreateComponentType;
            child: CreateComponentType;
        }> = [];
        const seen = new Set([component]);
        let child = component;
        while (true) {
            const parents = this.deps.components().flatMap(parent => [...parent.childrenList || [], ...parent.groupList || []].filter(item => item.id === child.id).map(() => parent));
            if (parents.length > 1)
                throw new Error('工作台组件存在多个容器父级');
            const parent = parents[0];
            const containerId = parent?.childrenList?.some(item => item.id === child.id) ? parent.id : parent?.parentId;
            if (child.parentId && child.parentId !== containerId)
                throw new Error('工作台组件的容器父子关系不一致');
            if (!parent)
                break;
            if (seen.has(parent))
                throw new Error('工作台容器存在循环引用');
            seen.add(parent);
            ancestors.push({ component: parent, child });
            child = parent;
        }
        if (binding.overlayId && !ancestors.some(item => item.component.id === binding.overlayId && item.component.key === 'OverlayContainer'))
            throw new Error('绑定浮层不是组件的真实祖先');
        if (!!binding.containerId !== !!binding.tabKey)
            throw new Error('页签绑定需要同时指定容器和真实页签');
        if (binding.containerId && !ancestors.some(item => item.component.id === binding.containerId && item.component.key === 'TabsContainer'))
            throw new Error('绑定页签容器不是组件的真实祖先');
        for (const item of ancestors.filter(item => item.component.key === 'TabsContainer')) {
            const key = item.child.containerSlot;
            if (!key || ((item.component.option.tabs || []) as Array<{ key: string }>).filter((tab: any) => tab.key === key).length !== 1 || binding.containerId === item.component.id && binding.tabKey !== key)
                throw new Error('工作台页签与真实容器槽位不一致');
        }
        return { binding, component, ancestors };
    }
    private show(id: string, reason: string, hidden: boolean | null) {
        let reasons = this.visibility.get(id);
        if (!reasons && hidden === null)
            return;
        if (!reasons) {
            reasons = new Map();
            this.visibility.set(id, reasons);
        }
        if (hidden === null)
            reasons.delete(reason);
        else
            reasons.set(reason, hidden);
        if (!reasons.size) {
            this.runtime.release(id, 'status', 'hide');
            this.visibility.delete(id);
            return;
        }
        this.runtime.set(id, 'status', 'hide', [...reasons.values()].some(Boolean));
    }
    private releaseVisibility(reason: string) { for (const id of [...this.visibility.keys()])
        this.show(id, reason, null); }
    private activePanels(state: WorkspaceState) {
        return [...this.panels.values()].filter(panel => panel.workspace === state.workspace && state.activePanels[panel.role]);
    }
    patch(component: CreateComponentType, values: Record<string, unknown>) {
        for (const [key, value] of Object.entries(values)) {
            if (key === '$hidden') {
                this.show(component.id, 'patch', Boolean(value));
                continue;
            }
            this.runtime.set(component.id, 'option', key, value);
        }
    }
    panel(state: WorkspaceState, role: string, opened: boolean) {
        const sidePanel = state.workspace === 'dashboard' && dashboardSides.has(role);
        const bindingRole = role === 'task' && !this.entries(state, 'task').length ? 'tasks' : role;
        const targets = state.workspace === 'dashboard' && role === 'trend'
            ? this.dashboardTrend(state, state.dashboardMetricRef) : this.require(state, bindingRole);
        const resolved = targets.map(({ binding }) => this.nativeTarget(binding));
        const overlaysFor = (target: (typeof resolved)[number]) => [target.component, ...target.ancestors.map(item => item.component)].filter(component => component.key === 'OverlayContainer');
        const overlays = new Set(resolved.flatMap(overlaysFor));
        const otherPanels = opened ? [] : this.activePanels(state).filter(panel => panel.role !== role);
        const keptOverlayIds = new Set(otherPanels.flatMap(panel => [...panel.overlayIds]));
        const protectedIds = new Set(otherPanels.flatMap(panel => [...panel.exposedIds]));
        if (opened && overlays.size > 1 && resolved.some(target => [...overlays].some(overlay => !overlaysFor(target).includes(overlay))))
            throw new Error('工作台动作绑定了互不包含的多个浮层');
        if (opened) {
            if (state.sceneOnly)
                this.sceneOnly(state, false);
            if (!sidePanel)
                this.closePanels(state, true);
            for (const target of resolved) {
                for (const item of target.ancestors) {
                    this.show(item.component.id, `panel:${state.workspace}:${role}`, false);
                    if (item.component.key === 'TabsContainer')
                        this.patch(item.component, { activeTab: item.child.containerSlot });
                    if (item.component.key === 'OverlayContainer')
                        this.patch(item.component, { open: true });
                }
                if (target.component.key === 'OverlayContainer')
                    this.patch(target.component, { open: true });
            }
        }
        else
            for (const overlay of overlays)
                if (!keptOverlayIds.has(overlay.id))
                    this.patch(overlay, { open: false });
        const key = `panel:${state.workspace}:${role}`;
        if (!opened)
            this.releaseVisibility(key);
        else
            for (const [otherKey, panel] of this.panels)
                if (panel.workspace === state.workspace && otherKey !== key && !state.activePanels[panel.role])
                    for (const target of resolved)
                        for (const component of [target.component, ...target.ancestors.map(item => item.component)]) this.show(component.id, otherKey, null);
        for (const target of resolved) {
            const retained = overlaysFor(target).some(overlay => keptOverlayIds.has(overlay.id));
            this.show(target.component.id, key, overlays.size ? opened ? false : retained && !protectedIds.has(target.component.id) ? true : null : !opened);
        }
        this.panels.set(key, { workspace: state.workspace, role, components: resolved.map(item => item.component), overlayIds: new Set([...overlays].map(item => item.id)), exposedIds: new Set(resolved.flatMap(item => [item.component.id, ...item.ancestors.map(ancestor => ancestor.component.id)])) });
        state.activePanels[role] = opened;
        if (state.workspace === 'dashboard' && role === 'trend')
            state.activePanels.details = opened;
        const dialog = role === 'trend' ? 'metric' : role;
        if (!sidePanel && (opened || state.dialog === dialog))
            state.dialog = opened ? dialog : '';
        return targets.map(({ component }) => component.id);
    }
    handlesClosedOverlay(state: WorkspaceState, event: { componentId: string; trigger: string; data: DataRecord }) {
        if (event.data.value !== false || event.trigger !== 'overlayVisibility' && (event.trigger !== 'dataChange' || event.data.type !== 'overlayVisibility')) return false;
        const role = state.dialog === 'metric' ? 'trend' : state.dialog;
        const panel = this.panels.get(`panel:${state.workspace}:${role}`);
        return Boolean(panel && state.activePanels[role] && panel.overlayIds.has(event.componentId));
    }
    closePanels(state: WorkspaceState, preserveSidePanels = false) {
        const keepSides = preserveSidePanels && state.workspace === 'dashboard';
        const keptPanels = keepSides ? this.activePanels(state).filter(panel => dashboardSides.has(panel.role)) : [];
        const keptOverlayIds = new Set(keptPanels.flatMap(panel => [...panel.overlayIds]));
        const protectedIds = new Set(keptPanels.flatMap(panel => [...panel.exposedIds]));
        const all = (this.deps.option().workspaceBindings || []).filter(binding => binding.workspace === state.workspace || binding.workspace === 'monitor' && binding.role === 'monitor');
        const overlays = new Set(all.flatMap(binding => {
            const target = this.nativeTarget(binding);
            return [target.component, ...target.ancestors.map(item => item.component)].filter(component => component.key === 'OverlayContainer');
        }));
        for (const overlay of overlays)
            if (!keptOverlayIds.has(overlay.id))
                this.patch(overlay, { open: false });
        for (const [key, panel] of this.panels) {
            if (panel.workspace !== state.workspace)
                continue;
            if (keepSides && dashboardSides.has(panel.role))
                continue;
            this.releaseVisibility(key);
            if ([...panel.overlayIds].some(id => keptOverlayIds.has(id))) {
                for (const component of panel.components)
                    if (!protectedIds.has(component.id)) this.show(component.id, key, true);
            }
            else this.panels.delete(key);
        }
        state.activePanels = keepSides ? Object.fromEntries(Object.entries(state.activePanels).filter(([role]) => dashboardSides.has(role))) : {};
        state.dialog = '';
    }
    dashboardTrend(state: WorkspaceState, ref: string) {
        if (!state.data?.dashboard?.ready)
            throw new Error('等待看板来源目录');
        if (!ref || !state.data.dashboard.groups.some(group => group.metrics.some(metric => metric.ref === ref && metric.interactive)))
            throw new Error('请先选择可点击的看板指标');
        const bindings = dashboardDialogBindings(this.entries(state), state.data.dashboard, ref);
        if (bindings.length !== 1)
            throw new Error('请绑定唯一的看板趋势弹窗 LineCommon（不设置 seriesRef）');
        return bindings.map(binding => ({ binding, component: this.target(binding) }));
    }
    sceneOnly(state: WorkspaceState, enabled: boolean) {
        const targets = this.entries(state).flatMap(binding => { const target = this.nativeTarget(binding); return [target.component, ...target.ancestors.map(item => item.component)]; });
        if (!targets.length)
            throw new Error('当前工作台没有可隐藏的原生组件绑定');
        this.releaseVisibility('scene');
        if (enabled)
            targets.forEach(component => this.show(component.id, 'scene', true));
        state.sceneOnly = enabled;
    }
    private monitorRows(component: CreateComponentType, entities: BusinessObject[], operations: boolean) {
        const rules = component.option.statusRules as StatusRule[];
        const rule: StatusRule = operations ? { value: 'normal', label: '正常', tone: 'normal' } : { value: 'stopped', label: '停机', tone: 'normal' };
        this.patch(component, {
            fields: { ...(component.option.fields as DataRecord), status: 'workspaceStatus' },
            ...(component.option.filterFields ? { filterFields: { ...(component.option.filterFields as DataRecord), status: 'workspaceStatus' } } : {}),
            ...(!rules.some(item => item.value === rule.value) ? { statusRules: [...rules, rule] } : {})
        });
        return entities.map(entity => ({ ...entity, entity: entity.id, parent: null,
            workspaceStatus: operations ? operationStatus(entity) : entity.issue ? 'alarm' : entity.state || null }));
    }
    apply(state: WorkspaceState) { this.runtime.batch(() => this.applyState(state)); }
    private applyState(state: WorkspaceState) {
        const scoped = (this.deps.option().workspaceBindings || []).filter(binding => binding.process);
        for (const id of new Set(scoped.map(binding => binding.componentId))) {
            const matches = scoped.filter(binding => binding.componentId === id), component = this.target(matches[0]);
            this.show(component.id, 'process', matches.some(binding => binding.workspace === state.workspace && binding.process === state.process) ? null : true);
        }
        const data = state.data, pending = state.pending || !data?.ready;
        const entities: BusinessObject[] = state.workspace === 'operations' ? visibleOperations(state) : data?.entities || [];
        const selected = state.details?.entity || state.details?.selected || data?.selected;
        const common = { sceneRef: this.deps.sceneId(), interactionScope: this.deps.option().interactionScope, dataMode: pending ? 'pending' : 'bound' };
        for (const binding of this.entries(state)) {
            const component = this.target(binding);
            if (state.workspace === 'dashboard' && ['metrics', 'summary', 'trend'].includes(binding.role)) {
                const patch = dashboardPatch(state, binding);
                if (patch)
                    this.patch(component, { ...common, ...patch });
                continue;
            }
            const factsPending = pending || !data?.factsReady;
            if (['tasks', 'alarms', 'observations', 'monitor', 'production'].includes(binding.role) && !['EventFeed'].includes(component.key || component.chartConfig?.key || '')) {
                this.patch(component, { ...common, ...(binding.role === 'monitor' ? { tourIntervalSeconds: 4 } : {}), ...(binding.role === 'tasks' || binding.role === 'alarms' || binding.role === 'observations' ? { origin: state.workspace === 'operations' ? 'operations' : 'business' } : {}) });
                continue;
            }
            let rows: Record<string, any>[] | null = null;
            if (binding.role === 'metrics')
                rows = selected?.metrics?.map((metric: any) => ({ ...metric, entity: selected.id })) || null;
            if (binding.role === 'entities' || binding.role === 'status')
                rows = this.monitorRows(component, entities, state.workspace === 'operations');
            if (binding.role === 'events' || binding.role === 'alarms')
                rows = factsPending ? null : (data?.alarms || []).every(row => Number.isFinite(row.occurredAtMs)) ? (data?.alarms || []).map(row => ({ ...row, entity: row.entityId, eventId: row.id, name: row.name || row.message, message: row.message, time: row.occurredAtMs, status: row.signalState === 'active' ? 'alarm' : row.handlingState })) : null;
            if (binding.role === 'observations')
                rows = factsPending ? null : (data?.inspections || []).map(row => ({ ...row, entity: row.entityId, eventId: row.id, name: row.result, message: row.note }));
            if (binding.role === 'records')
                rows = state.workspace === 'operations' ? state.details?.inspections || null : state.details?.records || data?.records || null;
            if (binding.role === 'ledger')
                rows = (state.details?.ledger || data?.ledger)?.records || null;
            if (binding.role === 'ledgerSummary') {
                const ledger = state.details?.ledger || data?.ledger;
                rows = ledger ? Object.entries({ opening: '期初', incoming: '收入', outgoing: '发出', closing: '期末' }).map(([key, name]) => ({ key, name, value: ledger[key] ?? null, unit: ledger.unit ?? null })) : null;
            }
            if (binding.role === 'nearbyPeople')
                rows = state.details?.nearbyPeople ? this.monitorRows(component, state.details.nearbyPeople, true) : null;
            if (binding.role === 'trend') {
                const trend = state.details?.trend || data?.trend;
                if (trend?.domain === 'operations' && trend.axisType === 'category') {
                    const source = trend.points.map((row: any) => ({ ...row, time: row.label, entity: selected?.id || null }));
                    this.patch(component, { ...common, comparisonMode: 'legacy', heading: trend.name, unit: trend.unit, xAxis: { ...(component.option.xAxis as DataRecord), type: 'category', name: '运行时间' }, yAxis: { ...(component.option.yAxis as DataRecord), type: 'value', name: trend.unit }, series: [{ ...((component.option.series as DataRecord[] | undefined)?.[0] || {}), type: 'line', name: trend.name, encode: { x: 'time', y: 'value' }, connectNulls: false }], dataset: pending ? null : { dimensions: ['time', 'value'], source } });
                    continue;
                }
                rows = trend?.points?.every((row: any) => Number.isFinite(row.timestamp)) ? trend.points.map((row: any) => ({ ...row, time: row.timestamp, entity: selected?.id || null })) : null;
                this.patch(component, { comparisonMode: 'period', aggregate: 'sum', unit: trend?.unit || '', heading: trend?.name || '指标趋势', timeZone: data?.timeZone || component.option.timeZone, fields: { ...(component.option.fields as DataRecord), entity: 'entity', time: 'time', value: 'value' }, showTarget: false, showYear: false, showPrevious: false });
            }
            if (binding.role === 'summary') {
                const metrics = data?.summary || [];
                const matches = binding.metricRef ? metrics.filter(metric => metric.ref === binding.metricRef || metric.name === binding.metricRef) : metrics.length === 1 ? metrics : [];
                const metric = matches.length === 1 ? matches[0] : null;
                rows = metric ? [{ ...metric, title: metric.name, name: metric.name, value: metric.value, unit: metric.unit, time: data?.date }] : null;
                this.patch(component, { title: metric?.name || '待绑定指标', name: metric?.name || '待绑定指标', value: metric?.value ?? '--', unit: metric?.unit || '', ...(component.key === 'IndicatorCard' ? { comparisonMode: 'period', showTarget: false, showYear: false, showPrevious: false } : {}) });
            }
            const waiting = pending || rows === null;
            if (accepted[binding.role] && !['tasks', 'monitor', 'production'].includes(binding.role))
                this.patch(component, { ...common, dataMode: waiting ? 'pending' : 'bound', dataset: waiting ? null : { source: rows } });
        }
    }
    dispose() { this.restore(); this.runtime.dispose(); }
    restore() {
        this.runtime.restore();
        this.visibility.clear();
        this.panels.clear();
    }
}
