import { useEffect, useMemo, useRef, useState } from 'react';
import { analysisTimestamp, datasetRows, filterInsightRows, filterTimeRows, record, recordIdentities, type AnalysisRow, type AnalysisSelection, type InsightFilterFields } from '@w3d/screen-core';
import type { ScreenRendererProps } from '../types';
import { useComponentEvent } from '../data/provider';
import { useInsightScope, useInsightValue } from '../charts/analysis/scope';
import { useControlClock, usePageVisibility } from '../controls/clock';
import { sourceMode } from '../data/request';
import { buildEntityTree, entityKey, reconcileEntitySelection, reconcileTreeSelection } from './data';
import { monitorModelFields } from './model-fields';
import type { EntityNode, MonitorOption } from './types';

export function useMonitor(props: ScreenRendererProps, config: { filterRows?: boolean; eventData?: 'row'; syncEntitySelection?: boolean; selectionHierarchy?: boolean } = {}) {
    const { component, editing, interacting, dataState } = props, raw = component.option as unknown as MonitorOption;
    const modelSource = sourceMode(record(component.request)) === 3 && raw.dataMode !== 'sample';
    const inputRows = useMemo(() => raw.dataMode === 'pending' || dataState?.error ? [] : datasetRows(raw.dataset, modelSource).rows, [raw.dataset, raw.dataMode, dataState?.error, modelSource]);
    const projected = useMemo(() => monitorModelFields(component, dataState?.response, inputRows), [component, dataState?.response, inputRows]);
    const option = projected.option as unknown as MonitorOption, sourceRows = useMemo(() => projected.error ? [] : inputRows, [projected.error, inputRows]);
    const scope = useInsightScope(), sample = option.dataMode === 'sample', group = String(option.interactionScope || ''), filterGroup = String(option.filterScope || '');
    const message = useInsightValue(scope.channel(group, sample)), filters = useInsightValue(scope.filters(filterGroup, sample)), time = useInsightValue(scope.timeChannel(option.timeScope || ''));
    const [localSelection, setLocalSelection] = useState<AnalysisSelection | null>(null), localOrigin = useRef(''), selectionSource = useRef(''), [selectionError, setSelectionError] = useState(''), [now, setNow] = useState(Date.now), events = useComponentEvent(component), visible = usePageVisibility();
    const updatedAt = dataState?.remote ? dataState.updatedAt || '' : option.updatedAt || '', live = dataState?.remote ?? (sourceMode(record(component.request)) !== 0);
    const fieldsKey = JSON.stringify(option.fields), filterKey = JSON.stringify(option.filterFields), qualityKey = JSON.stringify(option.qualityFields);
    const entityTree = useMemo(() => {
        if (!config.selectionHierarchy) return null;
        try { return { ...buildEntityTree(sourceRows, option.fields), error: '' }; }
        catch (reason) { return { roots: [] as EntityNode[], nodes: new Map<string, EntityNode>(), error: reason instanceof Error ? reason.message : '实体层级无效' }; }
    }, [config.selectionHierarchy, sourceRows, fieldsKey]);
    const result = useMemo(() => {
        if (!config.filterRows) return { rows: sourceRows, error: '' };
        const timed = filterTimeRows(sourceRows, { time: option.fields.time, start: '', end: '' }, time?.sample && !sample ? null : time, option.timeFilter || 'none');
        return timed.error ? timed : filterInsightRows(timed.rows, option.filterFields || {}, filters, Boolean(option.filterFields?.start && option.filterFields?.end));
    }, [sourceRows, config.filterRows, fieldsKey, filterKey, filters, time, sample, option.timeFilter]);
    useEffect(() => {
        scope.setFilterSource(filterGroup, component.id, option.filterFields ? { rows: sourceRows, fields: option.filterFields as InsightFilterFields, diagnostics: { title: String(component.chartConfig?.title || option.heading), mode: option.dataMode, status: dataState?.loading ? 'loading' : dataState?.error || projected.error ? 'error' : sourceRows.length ? 'ok' : 'empty', message: dataState?.error || projected.error, updatedAt, live, requiredFields: option.qualityFields || [], timeField: option.fields.time || option.filterFields.time || '' } } : null, sample);
        return () => scope.setFilterSource(filterGroup, component.id, null, sample);
    }, [scope, filterGroup, component.id, component.chartConfig?.title, sourceRows, filterKey, qualityKey, updatedAt, live, option.heading, option.dataMode, dataState?.loading, dataState?.error, projected.error, sample, fieldsKey]);
    useEffect(() => { if (visible && option.dataMode === 'bound' && option.staleAfterSeconds > 0) setNow(Date.now()); }, [visible, option.dataMode, option.staleAfterSeconds, updatedAt]);
    useControlClock(Boolean(visible && option.dataMode === 'bound' && option.staleAfterSeconds > 0), 30000, () => setNow(Date.now()));
    const updated = analysisTimestamp(updatedAt), stale = option.dataMode === 'bound' && updated !== null && option.staleAfterSeconds > 0 && now - updated > option.staleAfterSeconds * 1000;
    const selection = group ? message?.selection ?? null : localSelection, selectionValues = new Set((selection?.entityValues || []).map(entityKey).filter((key): key is string => key !== null));
    const sceneOrigin = group ? message?.sourceId || '' : localOrigin.current, sceneEntityField = option.selectionFields?.entity || option.fields.entity;
    const selectedKeys = sceneOrigin.startsWith('scene:') && sceneEntityField !== option.fields.entity
        ? new Set(sourceRows.filter(row => { const key = entityKey(row[sceneEntityField]); return key !== null && selectionValues.has(key); }).map(row => entityKey(row[option.fields.entity])).filter((key): key is string => key !== null))
        : selectionValues;
    const ownedOrigin = group ? message?.ownerId === component.id ? message.sourceId : '' : localOrigin.current;
    const ownsDirectSelection = Boolean(selection && ownedOrigin === component.id), ownsSceneEntitySelection = Boolean(selection && ownedOrigin.startsWith('scene:'));
    const sourceIdentity = JSON.stringify([dataState?.requestIdentity || JSON.stringify(component.request), option.fields.entity, option.selectionMode === 'records' ? option.fields.eventId : null]);
    const interactive = !projected.error && (!editing || Boolean(interacting));
    const select = (records: AnalysisRow[], label: string, value?: unknown, origin = component.id, emitEvents = true, entityField = option.fields.entity) => {
        if (!interactive) return;
        if (records.length && option.selectionMode === 'records') { const result = recordIdentities(records, option.fields.eventId); if (result.error) { setSelectionError(result.error); return; } }
        setSelectionError('');
        const entityValues = [...new Map(records.map(row => [entityKey(row[entityField]), row[entityField]] as const).filter(([key]) => key !== null)).values()];
        const next: AnalysisSelection | null = records.length ? { kind: 'rows', label, rows: records, value, ...(entityValues.length ? { entityValues } : {}), ...(option.selectionMode === 'records' ? { recordValues: records.map(row => row[option.fields.eventId]) } : {}) } : null;
        localOrigin.current = next ? origin : ''; selectionSource.current = next ? sourceIdentity : ''; setLocalSelection(next); scope.publish(group, { sourceId: origin, ownerId: component.id, selection: next, sample });
        if (!editing && emitEvents) void events.emit('dataChange', config.eventData === 'row' ? { value: value ?? null, data: records[0] || null, componentId: component.id } : { type: option.selectionMode === 'records' ? 'eventSelection' : 'entitySelection', value: value ?? null, data: next, rows: records, name: label, componentId: component.id });
    };
    const releaseSceneSelection = (sceneId: string, featureRef?: string) => {
        const source = `scene:${sceneId}:${featureRef || ''}`, matches = (origin: string) => featureRef === undefined ? origin.startsWith(source) : origin === source;
        if (matches(localOrigin.current)) { localOrigin.current = ''; setLocalSelection(null); }
        if (!group) return;
        const channel = scope.channel(group, sample), current = channel.value;
        if (current?.ownerId === component.id && matches(current.sourceId)) channel.value = null;
    };
    const ownsSceneSelection = (sceneId: string, featureRef: string) => {
        const source = `scene:${sceneId}:${featureRef}`;
        if (!group) return localOrigin.current === source && Boolean(localSelection);
        const current = scope.channel(group, sample).value;
        return current?.ownerId === component.id && current.sourceId === source && Boolean(current.selection);
    };
    const reconcileOwnedSelection = (reconcile: (selected: AnalysisSelection) => AnalysisSelection | null) => {
        if (!selection) return;
        const channel = scope.channel(group, sample), current = group ? channel.value : null;
        if (group ? current?.ownerId !== component.id || current.sourceId !== component.id : localOrigin.current !== component.id) return;
        if (dataState?.loading && selectionSource.current === sourceIdentity) return;
        const next = selectionSource.current === sourceIdentity && !dataState?.error && !projected.error && option.dataMode !== 'pending' ? reconcile(selection) : null;
        if (next === selection) return;
        if (!next) { localOrigin.current = ''; selectionSource.current = ''; }
        setLocalSelection(next);
        if (current) channel.value = next ? { ...current, selection: next } : null;
    };
    useEffect(() => {
        localOrigin.current = ''; setLocalSelection(null); setSelectionError('');
        return () => { const channel = scope.channel(group, sample); if ((channel.value?.ownerId || channel.value?.sourceId) === component.id) channel.value = null; };
    }, [scope, group, sample, option.selectionMode, component.id]);
    useEffect(() => {
        if (!dataState?.error && !projected.error && option.dataMode !== 'pending') return;
        localOrigin.current = ''; setLocalSelection(null); setSelectionError('');
        const channel = scope.channel(group, sample);
        if ((channel.value?.ownerId || channel.value?.sourceId) === component.id) channel.value = null;
    }, [scope, group, sample, component.id, option.dataMode, dataState?.error, projected.error]);
    useEffect(() => {
        if (config.syncEntitySelection) reconcileOwnedSelection(selected => entityTree ? reconcileTreeSelection(selected, entityTree, option.fields, option.selectDescendants === true, option.selectionMode === 'records') : reconcileEntitySelection(selected, sourceRows, option.fields, option.selectionMode === 'records'));
    }, [config.syncEntitySelection, selection, scope, group, sample, component.id, sourceIdentity, sourceRows, entityTree, fieldsKey, option.selectDescendants, option.selectionMode, option.dataMode, dataState?.loading, dataState?.error, projected.error]);
    return { option, scope, sourceRows, sourceLoading: Boolean(dataState?.loading), rows: result.rows, entityTree, selection, selectionToken: group ? message : localSelection, selectedKeys, ownsDirectSelection, ownsSceneEntitySelection, select, reconcileOwnedSelection, releaseSceneSelection, ownsSceneSelection, interactive, stale, now, time, filters, sample,
        message: option.dataMode === 'pending' ? '待接入数据' : dataState?.error || projected.error || result.error || selectionError || (dataState?.loading && !result.rows.length ? '正在加载数据…' : ''), eventsEnabled: events.enabled };
}
