import { useEffect, useMemo, useRef, useState } from 'react';
import { record, type ScreenComponent } from '@w3d/screen-core';
import type { BIQueryRequest } from '@w3d/contracts/schemas';
import { useInsightScope, useInsightValue } from '../charts/analysis/scope';
import { directSelectValuesRequest, resolveQueryFilterSource, type SelectQueryOption } from '../charts/analysis/query/filterOptions';
import type { InsightFilterField } from '../charts/analysis/filters/model';
import { analysisQuery } from '../charts/analysis/query/api';
import { queryError } from '../charts/analysis/query/errors';
import { choiceKey, controlChoices, type ControlChoice } from './options';
import { usePageControlContext } from '../data/provider';

type ChoiceResult = {
    key: string; ownerScope?: object; items: ControlChoice[]; pageItems: ControlChoice[]; page: number; nextPage: number | null;
    loading: boolean; error: string; total: number; asOf: string;
};
const emptyResult: ChoiceResult = { key: '', items: [], pageItems: [], page: 0, nextPage: null, loading: false, error: '', total: 0, asOf: '' };

export function useChoices(component: ScreenComponent, open: boolean, search: string, page: number, refresh: number, dataset = component.option.dataset, resetSelection?: () => void) {
    const scope = useInsightScope(), pageContext = usePageControlContext(), option = component.option, group = String(option.filterScope || ''), sample = option.dataMode === 'sample';
    const filters = useInsightValue(scope.filters(group, sample)), selections = useInsightValue(scope.querySelections(group)), sources = useInsightValue(scope.querySources(group)), localSources = useInsightValue(scope.filterSources(group, sample)), time = useInsightValue(scope.timeChannel(String(option.timeScope || '')));
    const direct = !option.filterOptionsFromPage && record(option.biQuery).enabled === true, remote = !pageContext?.savedDataMode && (direct || Boolean(option.filterOptionsFromPage && !sample && (Object.keys(sources).length || option.filterQuerySourceId || option.filterValueSelected === true)));
    const target = resolveQueryFilterSource(sources, String(option.filterQuerySourceId || '') || undefined, option.filterField as InsightFilterField);
    let request: Extract<BIQueryRequest, { kind: 'values' }> | null = null, error = '';
    try {
        if (remote && option.enabled !== false && option.disabled !== true) {
            if (pageContext?.requestError) throw Error(pageContext.requestError);
            if (sample || option.dataMode === 'pending') throw new Error(sample ? '示例模式不查询远程候选' : '待接入候选数据');
            if (!direct && (target.error || !target.source)) throw new Error(target.error || '等待目标分析来源就绪');
            const input = { search, page, pageSize: Math.max(1, Number(option.pageSize || 20)), excludeId: component.id };
            request = direct ? directSelectValuesRequest(option as SelectQueryOption, filters, selections, time, input) : target.source!.valuesRequest(option.filterField as InsightFilterField, input);
        }
    } catch (reason) { error = queryError(reason); }
    const domain = request ? JSON.stringify([request.accessCode, Object.entries(request.params || {}).sort(([a], [b]) => a.localeCompare(b)), request.timeZone, request.field, request.labelField]) : '';
    const sourceId = direct ? component.id : target.id, identity = pageContext?.identity;
    const contextKey = JSON.stringify([remote, request && { ...request, page: 1 }, target.source?.refresh, error, refresh, sourceId, identity?.shareCode, identity?.shareToken, identity?.pageUid, identity?.contextKey]), requestKey = JSON.stringify([contextKey, page]);
    const labels = useRef(new Map<string, ControlChoice>()), previousDomain = useRef(''), previousRemote = useRef(remote), reset = useRef(resetSelection);
    reset.current = resetSelection;
    const [result, setResult] = useState(emptyResult);
    useEffect(() => { labels.current.clear(); }, [pageContext?.scope]);
    useEffect(() => { if (!domain) return; if (previousDomain.current && previousDomain.current !== domain) { labels.current.clear(); reset.current?.(); } previousDomain.current = domain; }, [domain]);
    useEffect(() => { if (previousRemote.current && !remote) reset.current?.(); previousRemote.current = remote; }, [remote]);
    useEffect(() => {
        if (!open || !remote || !request || error) return;
        const controller = new AbortController(), current = request;
        const ownerScope = pageContext?.scope;
        setResult(previous => {
            const same = previous.key === contextKey && previous.ownerScope === ownerScope;
            return { ...emptyResult, key: contextKey, ownerScope, page: current.page, loading: true,
                items: same && current.page > 1 ? previous.items : [], total: same ? previous.total : 0, asOf: same ? previous.asOf : '' };
        });
        const timer = setTimeout(() => {
            void analysisQuery(current, controller.signal, { identity, componentId: sourceId, ownerToken: ownerScope?.actor }).then(response => {
                if (controller.signal.aborted) return;
                if (response.kind !== 'values' || response.accessCode !== current.accessCode || response.column.name !== current.field ||
                    response.page !== current.page || response.pageSize !== current.pageSize) throw new Error('候选查询返回的来源、字段或页码不一致');
                const items = response.items.map(item => ({ value: item.value, label: String(item.label) }));
                items.forEach(item => labels.current.set(choiceKey(item.value), item));
                const nextPage = items.length > 0 && response.page * response.pageSize < response.total ? response.page + 1 : null;
                setResult(previous => ({
                    key: contextKey, ownerScope, page: response.page, nextPage, pageItems: items,
                    items: [...new Map([...(response.page > 1 && previous.key === contextKey && previous.ownerScope === ownerScope ? previous.items : []), ...items].map(item => [choiceKey(item.value), item])).values()],
                    loading: false, error: '', total: response.total, asOf: response.asOf,
                }));
            }).catch(reason => { if (!controller.signal.aborted) setResult(previous => ({ ...previous, key: contextKey, ownerScope, loading: false, error: queryError(reason) })); });
        }, search ? 200 : 0);
        return () => { clearTimeout(timer); controller.abort(); };
    }, [open, remote, requestKey, pageContext?.scope]);
    const local = useMemo(() => {
        try {
            const items = option.filterOptionsFromPage ? Object.values(localSources).flatMap(source => {
                const field = source.fields[option.filterField as InsightFilterField]; if (!field) return [];
                return source.rows.flatMap(row => {
                    const value = row[field];
                    if (value === undefined || value === '' || typeof value === 'number' && !Number.isFinite(value) || value !== null && !['string', 'number', 'boolean'].includes(typeof value)) return [];
                    return [{ value, label: option.filterField === 'entity' && source.fields.label ? row[source.fields.label] : value }];
                });
            }) : undefined;
            const choices = controlChoices(items || dataset);
            if (!option.filterOptionsFromPage) return { items: choices, error: '' };
            const unique = new Map<string, ControlChoice>();
            for (const item of choices) if (!unique.has(choiceKey(item.value))) unique.set(choiceKey(item.value), item);
            return { items: [...unique.values()], error: '' };
        } catch (reason) { return { items: [], error: queryError(reason) }; }
    }, [dataset, option.filterOptionsFromPage, option.filterField, localSources]);
    const filtered = option.remote && !remote && !pageContext?.savedDataMode ? local.items : local.items.filter(item => !search || item.label.toLocaleLowerCase().includes(search.toLocaleLowerCase()));
    const current = result.key === contextKey && result.ownerScope === pageContext?.scope ? result : emptyResult;
    const pageReady = current.page === page && !current.loading && !current.error;
    return { remote, items: remote ? current.items : filtered,
        pageItems: remote ? (pageReady ? current.pageItems : []) : filtered,
        nextPage: remote && pageReady ? current.nextPage : null,
        ready: !remote || pageReady,
        total: remote ? current.total : filtered.length, loading: remote && open && (current.loading || Boolean(request && current.page !== page)),
        error: error || (remote ? current.error : local.error), asOf: current.asOf, labels: labels.current, contextKey };
}
