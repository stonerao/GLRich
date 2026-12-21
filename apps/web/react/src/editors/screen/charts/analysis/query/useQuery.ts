import { useEffect, useMemo, useRef, useState } from 'react';
import { biChartKindSchema, biChartQueryFields, biFilterSchema, biQueryRequestSchema, type BIQueryRequest, type BIQueryResult, type BIFilter } from '@w3d/contracts/schemas';
import type { ScreenComponent } from '@w3d/screen-core';
import { useComponentEvent, usePageControlContext } from '../../../data/provider';
import type { AssetIdentity } from '../../../../../api/assets/access';
import type { AnalysisRow } from '../types';
import { useInsightScope, useInsightValue } from '../scope';
import type { InsightFilterField } from '../filters/model';
import { analysisQuery } from './api';
import { queryError } from './errors';
import { queryIdentity, queryRecordFields, queryScopeFilters, type BIQueryOption, type BIQuerySelection, type BIRecordsResult, type InsightQuerySource } from './model';

interface RequestState { request: BIQueryRequest | null; error: string }
interface QuerySelectionState {
    basis: string; value: BIQuerySelection | null; componentId?: string; scope?: ReturnType<typeof useInsightScope>; ownerScope?: object;
    record?: { key: unknown; requestKey: string; contextKey: string; observedResult: BIRecordsResult | null };
}
function useQueryResult(input: RequestState, revision: string, componentId: string, identity?: AssetIdentity, ownerToken?: string | null, ownerScope?: object) {
    const key = JSON.stringify([input, revision, componentId, identity?.shareCode, identity?.shareToken, identity?.pageUid, identity?.contextKey]), currentInput = useRef(input); currentInput.current = input;
    const [state, setState] = useState<{ key: string; ownerScope?: object; data: BIQueryResult | null; loading: boolean; error: string }>({ key: '', data: null, loading: false, error: '' });
    useEffect(() => {
        const { request, error } = currentInput.current, controller = new AbortController();
        setState({ key, ownerScope, data: null, loading: Boolean(request), error });
        if (request) void analysisQuery(request, controller.signal, { identity, componentId, ownerToken }).then(result => {
            if (controller.signal.aborted) return;
            if (result.kind !== request.kind || result.accessCode !== request.accessCode) throw Error('分析响应与查询来源不一致');
            setState({ key, ownerScope, data: result, loading: false, error: '' });
        }).catch(reason => { if (!controller.signal.aborted) setState({ key, ownerScope, data: null, loading: false, error: queryError(reason) }); });
        return () => controller.abort();
    }, [key, ownerScope, ownerToken]);
    // 请求签名一变就隐藏旧结果；不能等 Effect 才清掉上一来源的统计或明细。
    return state.key === key && state.ownerScope === ownerScope ? state : { key, data: null, loading: Boolean(input.request), error: input.error };
}

export function useBIQuery(component: ScreenComponent, kind: string, interactive: boolean, recordsOnly: boolean, emitEvents: boolean) {
    const events = useComponentEvent(component), pageContext = usePageControlContext();
    const scope = useInsightScope(), option = component.option as unknown as BIQueryOption;
    const identity = queryIdentity(option), group = option.filterScope || '', reset = useInsightValue(scope.filterReset(group));
    const base = useInsightValue(scope.filters(group)), queries = useInsightValue(scope.querySelections(group)), time = useInsightValue(scope.timeChannel(option.timeScope || ''));
    const message = useInsightValue(scope.channel(option.interactionScope || ''));
    const [detail, setDetail] = useState(recordsOnly), [refresh, setRefresh] = useState(0);
    const fields = queryRecordFields(option, recordsOnly), fieldsKey = JSON.stringify(fields);
    const [orderState, setOrderState] = useState<{ fields: string; value: Extract<BIQueryRequest, { kind: 'records' }>['orderBy'] }>({ fields: '', value: [] });
    const recordOrder = orderState.fields === fieldsKey ? orderState.value : [];
    const branchKey = kind === 'Pareto' ? [option.fields.category, option.fields.value, option.aggregate, option.paretoThreshold]
        : kind === 'CalendarHeatmap' ? [option.fields.time, option.calendarYear, option.aggregate]
            : kind === 'Histogram' ? [option.fields.value, option.binCount]
                : kind === 'BoxPlot' ? [option.fields.value, option.fields.category]
                    : ['PivotTable', 'Sunburst', 'ContributionTree'].includes(kind) ? [option.dimensions, ...(kind === 'PivotTable' ? [option.fields.column] : [])] : [];
    const selectionBasis = JSON.stringify([identity, group, option.interactionScope, option.dataMode, option.rowKey, option.selectionMode, option.fields.entity, branchKey, reset]);
    const [selected, setSelected] = useState<QuerySelectionState>({ basis: '', value: null });
    const selectionCurrent = useRef(selected); selectionCurrent.current = selected;
    const localSelection = selected.basis === selectionBasis && selected.componentId === component.id && selected.scope === scope && selected.ownerScope === pageContext?.scope ? selected.value : null;
    const owner = message?.ownerId || message?.sourceId, ownsSelection = !option.interactionScope || owner === component.id;
    const selection = (recordsOnly || selected.record) && !ownsSelection ? null : localSelection;
    const active = Boolean(!pageContext?.savedDataMode && option.biQuery?.enabled && option.dataMode === 'bound');
    function release() {
        const query = scope.querySelections(group).value[component.id];
        if (!query?.ownerId || query.ownerId === component.id) scope.setQuerySelection(group, component.id, null);
        scope.setFilter(group, component.id, null);
        const channel = scope.channel(option.interactionScope || '');
        if ((channel.value?.ownerId || channel.value?.sourceId) === component.id) channel.value = null;
    }
    useEffect(() => release, [scope, component.id, selectionBasis, pageContext?.scope]);
    useEffect(() => {
        if ((!recordsOnly && !selected.record) || !localSelection || ownsSelection) return;
        release();
        setSelected(current => current === selected ? { ...current, value: null, record: undefined } : current);
    }, [recordsOnly, localSelection, ownsSelection, selected, scope, component.id, group, option.interactionScope]);
    function resolveFilters(excludeId?: string, includeOwnSelection = false): BIFilter[] {
        const other = Object.fromEntries(Object.entries(base).filter(([id]) => id !== component.id && id !== excludeId));
        const result = queryScopeFilters(option, other, time);
        for (const [id, value] of Object.entries(queries)) if ((includeOwnSelection || id !== component.id) && value.identity === identity) result.push(...value.filters);
        const owner = message?.ownerId || message?.sourceId;
        if (message?.selection && owner !== component.id && (!owner || queries[owner]?.identity !== identity)) {
            const selected = message.selection, records = option.selectionMode === 'records' && selected.recordValues !== undefined;
            const values = records ? selected.recordValues : selected.entityValues;
            if (values !== undefined) {
                const field = records ? option.rowKey : option.fields.entity;
                if (!field) throw Error('实体／记录选择尚未映射查询字段');
                result.push(biFilterSchema.parse({ field, operator: 'values', values }));
            }
        }
        return result;
    }
    let filters: BIFilter[] = [], filterError = '';
    try { filters = resolveFilters(); } catch (reason) { filterError = queryError(reason); }
    const recordContextKey = JSON.stringify([identity, filters, filterError, refresh, reset, fields, option.rowKey]);
    const pageBasis = JSON.stringify([identity, filters, recordsOnly ? null : selection, fields, option.rowKey, option.pageSize, recordOrder]);
    const [pageState, setPageState] = useState({ basis: '', page: 1 }), page = pageState.basis === pageBasis ? pageState.page : 1;
    function requestState(recordsRequest: boolean): RequestState {
        if (!active) return { request: null, error: option.dataMode === 'sample' ? '' : '待接入分析数据' };
        try {
            if (pageContext?.requestError) throw Error(pageContext.requestError);
            if (filterError) throw Error(filterError);
            const query = option.biQuery!;
            if (!query.accessCode) throw Error('请选择分析数据接入');
            if (kind === 'Pareto' && (!option.fields.category || !['sum', 'count'].includes(option.aggregate || ''))) throw Error('请选择帕累托类别，并使用非负数值求和或原始记录计数');
            if (recordsRequest && !option.rowKey) throw Error('请在数据配置中选择真实唯一记录键');
            if (recordsRequest && !fields.length) throw Error('请选择明细展示字段');
            const common = { accessCode: query.accessCode, accessId: query.accessId, params: query.params, timeZone: option.timeZone, filters: [...filters, ...(recordsRequest && !recordsOnly ? selection?.filters || [] : [])] };
            const input = recordsRequest ? { ...common, kind: 'records', fields: recordsOnly && option.fields.entity ? [...new Set([...fields, option.fields.entity])] : fields, orderBy: recordOrder, rowKey: option.rowKey, page, pageSize: option.pageSize } :
                { ...common, ...biChartQueryFields(biChartKindSchema.parse(kind), option) };
            const parsed = biQueryRequestSchema.safeParse(input);
            if (!parsed.success) throw Error('分析配置或筛选条件无效，请检查字段、参数与分页范围');
            return { request: parsed.data, error: '' };
        } catch (reason) { return { request: null, error: queryError(reason) }; }
    }
    const aggregateState = useQueryResult(recordsOnly ? { request: null, error: '' } : requestState(false), JSON.stringify([refresh, reset]), component.id, pageContext?.identity, pageContext?.scope.actor, pageContext?.scope);
    const recordsState = useQueryResult(detail ? requestState(true) : { request: null, error: '' }, JSON.stringify([refresh, reset]), component.id, pageContext?.identity, pageContext?.scope.actor, pageContext?.scope);
    const aggregate = aggregateState.data && ['aggregate', 'histogram', 'boxplot', 'calendar'].includes(aggregateState.data.kind) ? aggregateState.data as Exclude<BIQueryResult, { kind: 'records' | 'values' }> : null;
    const rawRecords = recordsState.data?.kind === 'records' ? recordsState.data as BIRecordsResult : null;
    const lastRecordPage = rawRecords ? Math.max(1, Math.ceil(rawRecords.total / rawRecords.pageSize)) : 1;
    const correctingPage = Boolean(rawRecords && page > lastRecordPage);
    const records = correctingPage ? null : rawRecords, recordsLoading = recordsState.loading || correctingPage;
    useEffect(() => {
        if (!correctingPage) return;
        setPageState(current => current.basis === pageBasis && current.page === page ? { basis: pageBasis, page: lastRecordPage } : current);
    }, [correctingPage, page, pageBasis, lastRecordPage]);
    const selectedRecord = selection ? selected.record : undefined;
    const tableNeedsRecordCheck = Boolean(recordsOnly && selectedRecord && records && selectedRecord.requestKey !== recordsState.key);
    const chartNeedsRecordCheck = Boolean(!recordsOnly && selectedRecord && (detail ? records && selectedRecord.observedResult !== records : selectedRecord.contextKey !== recordContextKey && aggregate && !aggregateState.loading));
    const needsRecordCheck = tableNeedsRecordCheck || chartNeedsRecordCheck;
    const observedRecords = recordsOnly || detail ? records : null;
    const visibleRecord = needsRecordCheck && observedRecords && option.rowKey ? observedRecords.rows.find(row => Object.is(row[option.rowKey!], selectedRecord!.key)) : undefined;
    let recordCheckInput: RequestState = { request: null, error: '' };
    if (needsRecordCheck && !visibleRecord && (!observedRecords || observedRecords.total > 0) && option.rowKey) {
        const source = requestState(true);
        if (source.request?.kind === 'records') {
            const parsed = biQueryRequestSchema.safeParse({ ...source.request, page: 1, pageSize: 1,
                filters: recordsOnly ? [...source.request.filters, { field: option.rowKey, operator: 'values', values: [selectedRecord!.key] }] : source.request.filters });
            recordCheckInput = parsed.success ? { request: parsed.data, error: '' } : { request: null, error: '当前筛选条件无法核对所选记录' };
        } else recordCheckInput = source;
    }
    const recordCheck = useQueryResult(recordCheckInput, needsRecordCheck ? recordsOnly ? recordsState.key : recordContextKey : '', component.id, pageContext?.identity, pageContext?.scope.actor, pageContext?.scope);
    const checked = recordCheck.data?.kind === 'records' ? recordCheck.data as BIRecordsResult : null;
    const checkedRow = checked?.total === 1 && checked.rows.length === 1 && option.rowKey && Object.is(checked.rows[0][option.rowKey], selectedRecord?.key) ? checked.rows[0] : undefined;
    const missingRecord = Boolean(needsRecordCheck && !visibleRecord && (observedRecords?.total === 0 || checked?.total === 0));
    const selectionCheckError = needsRecordCheck ? recordCheck.error || (checked && checked.total > 0 && !checkedRow ? '所选记录无法唯一确认' : '') : '';
    const selectionChecking = Boolean(needsRecordCheck && !visibleRecord && !missingRecord && recordCheck.loading);
    useEffect(() => {
        const row = visibleRecord || checkedRow;
        if (!needsRecordCheck || !selectedRecord || !selection || (!row && !missingRecord) || selectionCurrent.current !== selected) return;
        const channel = scope.channel(option.interactionScope || '');
        if (option.interactionScope && (channel.value?.ownerId || channel.value?.sourceId) !== component.id) return;
        const filter = selection.filters.find(item => item.operator === 'values'), value = row && filter ? row[filter.field] : undefined;
        if (!row || !filter || value === null || value === undefined) {
            release();
            setSelected(current => current === selected ? { ...current, value: null, record: undefined } : current);
            return;
        }
        const nextFilter = biFilterSchema.parse({ field: filter.field, operator: 'values', values: [value] });
        const label = `${option.labels?.[filter.field] || filter.field}: ${recordsOnly && value === '' ? '空文本' : String(value)}`;
        const nextSelection = { ...selection, label, filters: [nextFilter] }, entity = row[option.fields.entity], recordValue = row[option.rowKey || ''];
        if (JSON.stringify(nextSelection) !== JSON.stringify(selection)) scope.setQuerySelection(group, component.id, nextSelection);
        const nextMessage = { kind: 'rows' as const, label, rows: [row], ...(entity !== null && entity !== undefined ? { entityValues: [entity] } : {}),
            ...(option.selectionMode === 'records' ? { recordValues: [recordValue], filterScope: group } : {}) };
        if (option.interactionScope && JSON.stringify(channel.value?.selection) !== JSON.stringify(nextMessage)) scope.publish(option.interactionScope, { sourceId: component.id, selection: nextMessage });
        setSelected(current => current === selected ? { ...current, value: nextSelection, record: { ...selectedRecord, requestKey: recordsState.key, contextKey: recordContextKey, observedResult: observedRecords } } : current);
    }, [needsRecordCheck, selectedRecord, selection, selected, visibleRecord, checkedRow, missingRecord, scope, component.id, group, option.interactionScope, option.labels, option.fields.entity, option.rowKey, option.selectionMode, recordsState.key, recordContextKey, recordsOnly, observedRecords]);
    function choose(value: { label: string; filters: BIFilter[] } | null, row?: AnalysisRow) {
        if (!interactive) return;
        release();
        const normalized = value ? { ...value, identity } : null;
        const recordIdentity = row && value && option.rowKey ? { key: row[option.rowKey], requestKey: recordsState.key, contextKey: recordContextKey, observedResult: records } : undefined;
        setSelected({ basis: selectionBasis, value: normalized, record: recordIdentity, scope, ownerScope: pageContext?.scope, componentId: component.id });
        scope.setQuerySelection(group, component.id, normalized);
        if (row && value) {
            const entity = row[option.fields.entity], record = row[option.rowKey || ''];
            if (option.selectionMode === 'records') scope.setFilter(group, component.id, { field: 'record', values: [record] });
            scope.publish(option.interactionScope || '', { sourceId: component.id, selection: { kind: 'rows', label: value.label, rows: [row], ...(entity !== null && entity !== undefined ? { entityValues: [entity] } : {}), ...(option.selectionMode === 'records' ? { recordValues: [record], filterScope: group } : {}) } });
        }
        if (emitEvents) void events.emit('dataChange', { type: 'biQuerySelection', accessCode: option.biQuery?.accessCode,
            filters: value?.filters || [], name: value?.label || '', ...(row ? { rows: [row] } : {}), timestamp: Date.now() });
    }
    function invalidateSelection() {
        if (interactive) { choose(null); return; }
        release(); setSelected({ basis: selectionBasis, value: null, scope, ownerScope: pageContext?.scope, componentId: component.id });
    }
    function valuesRequest(field: InsightFilterField, input: { search: string; page: number; pageSize: number; excludeId: string }): Extract<BIQueryRequest, { kind: 'values' }> {
        if (!active) throw Error('目标分析来源尚未接入真实数据');
        const query = option.biQuery!, name = field === 'record' ? option.rowKey || option.filterFields?.record : option.filterFields?.[field], label = field === 'entity' ? option.filterFields?.label : undefined;
        if (!name) throw Error('目标分析来源尚未映射筛选字段 ' + field);
        return biQueryRequestSchema.parse({ kind: 'values', accessCode: query.accessCode, accessId: query.accessId, params: query.params, timeZone: option.timeZone, filters: resolveFilters(input.excludeId, true), field: name, ...(label ? { labelField: label } : {}), search: input.search, page: input.page, pageSize: input.pageSize }) as Extract<BIQueryRequest, { kind: 'values' }>;
    }
    const valuesRef = useRef(valuesRequest); valuesRef.current = valuesRequest;
    const sourceState = recordsOnly ? { loading: recordsLoading, error: recordsState.error, total: records ? { rows: records.total, valid: null } : null, asOf: records?.asOf || '' } : { loading: aggregateState.loading, error: aggregateState.error, total: aggregate?.total || null, asOf: aggregate?.asOf || '' };
    const sourceKey = JSON.stringify([identity, group, component.id, component.chartConfig?.title, option.dataMode, option.filterFields, option.rowKey, sourceState, option.aggregate, option.fields.value, refresh, reset]);
    const source = useMemo<InsightQuerySource | null>(() => option.dataMode === 'sample' ? null : {
        identity, title: String(component.chartConfig?.title || ''), mode: option.dataMode,
        fields: { ...option.filterFields, record: option.rowKey || option.filterFields?.record }, status: !active ? 'pending' : sourceState.loading ? 'loading' : sourceState.error ? 'error' : sourceState.total ? sourceState.total.rows ? 'ok' : 'empty' : 'pending',
        message: sourceState.error, asOf: sourceState.asOf, total: sourceState.total,
        metric: !recordsOnly && (['Histogram', 'BoxPlot'].includes(kind) || option.aggregate !== 'count') ? option.fields.value || null : null,
        refresh: refresh + reset, valuesRequest: (field, input) => valuesRef.current(field, input)
    }, [sourceKey]);
    useEffect(() => { scope.setQuerySource(group, component.id, source); return () => scope.setQuerySource(group, component.id, null); }, [scope, group, component.id, source]);
    return { option, interactive, selection, choose, invalidateSelection, detail, setDetail, page, setPage: (page: number) => setPageState({ basis: pageBasis, page }), refresh: () => setRefresh(value => value + 1), aggregate, records, interactionReset: reset, selectionChecking, selectionCheckError,
        aggregateError: aggregateState.error, recordsError: recordsState.error, aggregateLoading: aggregateState.loading, recordsLoading,
        requestKey: detail ? recordsState.key : aggregateState.key, selectedRowKey: selection && selected.record?.key,
        recordOrder, setRecordOrder: (value: typeof recordOrder) => { setPageState({ basis: '', page: 1 }); setOrderState({ fields: fieldsKey, value }); } };
}
