import type { WorkspaceBinding, WorkspaceState } from './model';
export interface DashboardPoint {
    date: string;
    time: number;
    label: string;
    value: number | null;
    formatted: string;
}
export interface DashboardMetric extends DashboardPoint {
    ref: string;
    key: string;
    code: string;
    name: string;
    unit: string;
    interactive: boolean;
    quality: 'demo';
}
export interface DashboardSeries {
    name: string;
    source: 'local-demo' | 'configured-demo-noise';
    points: DashboardPoint[];
}
export interface DashboardGroup {
    id: string;
    name: string;
    metrics: DashboardMetric[];
    data: Record<string, any> | any[];
    rows: Record<string, any>[];
    seriesGroups: Array<{
        name: string;
        series: DashboardSeries[];
    }>;
}
export interface DashboardSnapshot {
    ready: boolean;
    source: 'local-demo';
    today: string;
    date: string;
    timeZone: string;
    groups: DashboardGroup[];
    metric: DashboardMetric | null;
    trend: {
        metricRef: string;
        name: string;
        unit: string;
        days: 7 | 30;
        points: DashboardPoint[];
    } | null;
}
export function resolveDashboardMetric(data: DashboardSnapshot | null | undefined, ref: string) {
    if (!data?.ready)
        throw new Error('等待六组看板来源数据');
    const exact = data.groups.flatMap(group => group.metrics).filter(metric => metric.ref === ref);
    if (exact.length && !exact[0].interactive)
        throw new Error('该来源字段不提供趋势弹窗');
    const matches = exact.length ? exact : data.groups.flatMap(group => group.metrics).filter(metric => metric.interactive && metric.name === ref);
    if (matches.length !== 1)
        throw new Error(matches.length ? '看板指标名称不唯一，请指定指标引用' : '看板没有该可打开指标');
    return matches[0];
}
export function dashboardGroup(data: DashboardSnapshot, ref?: string) {
    const matches = data.groups.filter(group => group.id === ref);
    if (matches.length !== 1)
        throw new Error('请绑定六组看板中的确切 groupRef');
    return matches[0];
}
export function dashboardRows(group: DashboardGroup) {
    return group.rows.map(row => {
        const matches = group.metrics.filter(metric => metric.interactive && metric.key === row.key);
        const display = Object.fromEntries(Object.entries(row).filter(([, value]) => value === null || typeof value === 'string' || typeof value === 'number').map(([key, value]) => [`display_${key}`, value === null ? '--' : String(value)]));
        return { ...row, ...display, metricRef: matches.length === 1 ? matches[0].ref : null, interactive: matches.length === 1, source: 'local-demo' };
    });
}
export function dashboardDialogBindings(bindings: WorkspaceBinding[], data: DashboardSnapshot, ref: string) {
    const group = data.groups.find(item => item.metrics.some(metric => metric.ref === ref));
    return bindings.filter(binding => binding.role === 'trend' && !binding.seriesRef && (!binding.groupRef || binding.groupRef === group?.id));
}
export function dashboardRowMetric(data: DashboardSnapshot | null | undefined, binding: WorkspaceBinding, row?: Record<string, any>) {
    if (!data?.ready)
        return null;
    const ref = binding.role === 'summary' ? binding.metricRef : row?.interactive === true ? row.metricRef : null;
    if (typeof ref !== 'string')
        return null;
    const group = data.groups.find(item => item.id === binding.groupRef);
    return group?.metrics.find(metric => metric.ref === ref && metric.interactive)?.ref || null;
}
function period(points: DashboardPoint[], name: string, unit: string, timeZone: string) {
    return { dataMode: 'bound', comparisonMode: 'period', aggregate: 'sum', heading: `${name} · 本地演示`, unit, timeZone,
        fields: { entity: 'entity', time: 'time', value: 'value', target: '', year: '', previous: '' },
        showTarget: false, showYear: false, showPrevious: false, timeFilter: 'none', filterScope: '',
        dataset: { source: points.map(point => ({ ...point, entity: null })) } };
}
/** 仅转换展示形状，日期、数值、精度、空值与趋势均保留 SDK 回执。 */
export function dashboardPatch(state: WorkspaceState, binding: WorkspaceBinding) {
    const data = state.data?.dashboard;
    if (state.pending || !data?.ready)
        return { dataMode: 'pending', dataset: null };
    if (binding.role === 'trend') {
        if (binding.seriesRef) {
            const group = dashboardGroup(data, binding.groupRef), section = group.seriesGroups.find(item => item.name === binding.seriesGroupRef);
            const matches = section?.series.filter(item => item.name === binding.seriesRef) || [];
            if (matches.length !== 1)
                throw new Error('主趋势必须绑定确切的来源 tab 和系列');
            const active = state.dashboardSeries[group.id] || group.seriesGroups[0]?.name;
            return { ...period(matches[0].points, `${section!.name} · ${matches[0].name}`, '', data.timeZone), $hidden: state.sceneOnly || active !== section!.name };
        }
        const selected = data.metric, trend = data.trend;
        const matches = selected && dashboardDialogBindings([binding], data, selected.ref).length === 1;
        return matches && trend && state.dialog === 'metric'
            ? { ...period(trend.points, trend.name, trend.unit, data.timeZone), $hidden: state.sceneOnly }
            : { dataMode: 'pending', dataset: null, $hidden: true };
    }
    const group = dashboardGroup(data, binding.groupRef);
    if (binding.role === 'metrics')
        return { heading: `${group.name} · 本地演示`, dataMode: 'bound', dataset: { source: dashboardRows(group) } };
    if (binding.role === 'summary') {
        const matches = group.metrics.filter(metric => metric.ref === binding.metricRef);
        if (matches.length !== 1)
            throw new Error('单指标卡必须绑定该组中的确切 metricRef');
        const metric = matches[0];
        return { dataMode: 'bound', title: `${metric.name} · 本地演示`, name: metric.name, heading: `${metric.name} · 本地演示`, value: metric.value ?? '--', unit: metric.unit,
            comparisonMode: 'period', aggregate: 'sum', showTarget: false, showYear: false, showPrevious: false,
            fields: { entity: 'entity', time: 'time', value: 'value', target: '', year: '', previous: '' },
            dataset: { source: [{ ...metric, metricRef: metric.ref, title: metric.name, entity: null }] } };
    }
    return null;
}
