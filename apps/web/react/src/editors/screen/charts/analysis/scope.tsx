import { createContext, useContext, useEffect, useMemo, useSyncExternalStore, type ReactNode } from 'react';
import { analysisDataTimeField, createInsightScope, datasetRows, filterInsightRows, filterSelectedRows, filterTimeRows, isCanonicalModelDataset, record,
    type InsightFilterFields, type ScreenComponent, type ValueSignal } from '@w3d/screen-core';
import type { BIQuerySelection, InsightQuerySource } from './query/model';
import { sourceMode } from '../../data/request';
import { analysisModelRows } from './model-rows';
import type { ScreenRendererProps } from '../../types';
import type { ChartDataStatus } from '../../runtime/ChartEmptyOverlay';
export type { InsightTimeMessage } from '@w3d/screen-core';

export type PageInsightScope = ReturnType<typeof createPageScope>;
export function createPageScope() {
    return createInsightScope<BIQuerySelection, InsightQuerySource>();
}

const ScopeContext = createContext<PageInsightScope | null>(null);
type InsightOwner = { scope: PageInsightScope; leases: number };
const insightOwners = new WeakMap<object, InsightOwner>();
function useInsightOwner(identity?: unknown) {
    const owner = useMemo(() => {
        if (identity && typeof identity === 'object') {
            let shared = insightOwners.get(identity);
            if (!shared) { shared = { scope: createPageScope(), leases: 0 }; insightOwners.set(identity, shared); }
            return shared;
        }
        return { scope: createPageScope(), leases: 0 };
    }, [identity]);
    useEffect(() => {
        owner.leases++;
        return () => {
            owner.leases--;
            // StrictMode 的清理后会立即重新订阅；仅在页面确实释放后重置筛选。
            queueMicrotask(() => { if (owner.leases === 0) owner.scope.reset(); });
        };
    }, [owner]);
    return owner;
}
export function PageInsightProvider({ identity, children }: { identity?: unknown; children: ReactNode }) {
    const owner = useInsightOwner(identity);
    return <ScopeContext value={owner.scope}>{children}</ScopeContext>;
}
export function useSessionInsightScope(identity: object) {
    return useInsightOwner(identity).scope;
}
export function useInsightScope() {
    const shared = useContext(ScopeContext), fallback = useMemo(createPageScope, []);
    return shared || fallback;
}
export function useInsightValue<T>(signal: ValueSignal<T>) {
    return useSyncExternalStore(signal.subscribe, signal.getSnapshot, signal.getSnapshot);
}

export function useInsightRows(component: ScreenComponent, scope: PageInsightScope, excludeOwnFilter = false, dataState?: ScreenRendererProps['dataState']) {
    const option = component.option, sample = option.dataMode === 'sample', group = String(option.filterScope || '');
    const active = useInsightValue(scope.filters(group, sample)), time = useInsightValue(scope.timeChannel(String(option.timeScope || '')));
    const message = useInsightValue(scope.channel(String(option.interactionScope || ''), sample));
    const reset = useInsightValue(scope.filterReset(group, sample));
    const fields = useMemo(() => record(option.fields), [option.fields]), filterFields = useMemo(() => record(option.filterFields) as InsightFilterFields, [option.filterFields]);
    const modelSource = sourceMode(component.request) === 3, aliases = record(record(record(component.request).dataModelConfig).fieldAliasMap), aliasKey = JSON.stringify(aliases), canonical = isCanonicalModelDataset(option.dataset);
    const projection = useMemo(() => analysisModelRows(option.dataset, option.dataMode === 'pending' || dataState?.error ? [] : datasetRows(option.dataset, modelSource && !sample).rows, aliases, modelSource && !sample), [option.dataMode, option.dataset, dataState?.error, modelSource, sample, aliasKey, canonical]);
    const source = projection.source, filterSourceRows = useMemo(() => source.map(projection.publicRow), [source, projection]);
    const missingModel = Boolean(dataState?.error && sourceMode(component.request) === 3 && !record(record(component.request).dataModelConfig).modelId);
    const status: ChartDataStatus = missingModel ? 'missingModelId' : dataState?.error ? 'error' : dataState?.loading ? 'loading' : source.length ? 'ok' : 'empty';
    const updatedAt = dataState?.remote ? dataState.updatedAt || '' : String(option.updatedAt || '');
    const qualityFields = useMemo(() => Array.isArray(option.qualityFields) ? option.qualityFields.filter((field): field is string => typeof field === 'string') : [], [option.qualityFields]);
    const timeField = analysisDataTimeField(String(component.key || component.chartConfig?.key || ''), { time: String(fields.time || ''), end: String(fields.end || '') }, filterFields) || filterFields.time || '';
    const result = useMemo(() => {
        const intervals = ['StateTimeline', 'GanttChart'].includes(String(component.key)) || option.intervalRows === true;
        const timed = filterTimeRows(source, { time: String(fields.time || ''), start: String(fields.start || ''), end: String(fields.end || '') }, time?.sample && !sample ? null : time, String(option.timeFilter || 'none'), intervals);
        const filters = excludeOwnFilter || option.selectionMode === 'records' ? Object.fromEntries(Object.entries(active).filter(([id]) => id !== component.id)) : active;
        const filtered = filterInsightRows(timed.rows, { ...filterFields, record: String(option.rowKey || filterFields.record || '') }, filters, intervals);
        const recordFilter = message?.selection?.recordValues !== undefined && message.selection.filterScope === group && active[message.sourceId]?.field === 'record';
        const selection = (message?.ownerId || message?.sourceId) === component.id || recordFilter ? null : message?.selection;
        const selected = filterSelectedRows(filtered.rows, String(fields.entity || ''), String(option.rowKey || ''), selection, option.selectionMode === 'records' ? 'records' : 'entities');
        return { rows: selected.rows, error: timed.error || filtered.error || selected.error };
    }, [source, fields, filterFields, time, sample, option.timeFilter, option.intervalRows, active, excludeOwnFilter, component.id, component.key, option.rowKey, option.selectionMode, group, message]);
    useEffect(() => {
        scope.setFilterSource(group, component.id, option.filterFields ? { rows: filterSourceRows, fields: filterFields, diagnostics: {
            title: String(component.chartConfig?.title || option.heading || '未命名来源'), mode: String(option.dataMode || 'bound'), status,
            message: dataState?.error || '', updatedAt, live: dataState?.remote ?? sourceMode(component.request) !== 0,
            requiredFields: qualityFields, timeField
        } } : null, sample);
        return () => scope.setFilterSource(group, component.id, null, sample);
    }, [scope, group, component.id, component.chartConfig?.title, component.request, option.heading, option.dataMode, option.filterFields, filterSourceRows, filterFields, sample, status, dataState?.error, dataState?.remote, updatedAt, qualityFields, timeField]);
    return { ...result, source, links: projection.links, originalRow: projection.originalRow, publicRow: projection.publicRow, status, updatedAt, selectionReset: JSON.stringify([group, option.dataMode, reset]),
        message: option.dataMode === 'pending' ? '待接入数据' : missingModel ? '请先配置数据源' : dataState?.error || result.error || (dataState?.loading && !result.rows.length ? '正在加载数据…' : result.rows.length ? '' : '当前条件下暂无数据') };
}
