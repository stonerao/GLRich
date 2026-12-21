import { useEffect, useMemo } from 'react';
import { record, type ScreenComponent } from '@w3d/screen-core';
import { timestamp, numeric } from '../charts/analysis/data';
import { filterInsightRows } from '../charts/analysis/filters/model';
import { calculateFilterMetric } from '../charts/analysis/filters/metrics';
import { useInsightScope, useInsightValue } from '../charts/analysis/scope';
import { option as defaults } from '../components/Basics/Layout/ScreenMetricValue/defaults';
import { sourceMode } from '../data/request';
import { metricModelFields } from './metric-model';
import { metricOptions } from './metric-options';
import { metricDatasetRows } from './metric-data';
import type { ScreenRendererProps } from '../types';
export { recordCell } from '../charts/analysis/records/model';
export { insightStyle } from '../charts/analysis/themes';
export type { InsightTheme } from '../charts/analysis/theme-types';

export function useMetricView(component: ScreenComponent, dataState?: ScreenRendererProps['dataState']) {
    const original = useMemo(() => metricOptions(component.option) as unknown as typeof defaults, [component.option]), scope = useInsightScope();
    const modelSource = sourceMode(component.request) === 3 && original.dataMode !== 'sample';
    const sourceRows = useMemo(() => original.dataMode === 'pending' || dataState?.error ? [] : metricDatasetRows(original.dataset, modelSource).rows, [original.dataset, original.dataMode, dataState?.error, modelSource]);
    const mapped = useMemo(() => metricModelFields({ ...component, option: original }, dataState?.response, sourceRows), [original, component.request, dataState?.response, sourceRows]);
    const current = mapped.option as unknown as typeof defaults, sample = current.dataMode === 'sample';
    const active = useInsightValue(scope.filters(current.filterScope, sample));
    const message = useInsightValue(scope.channel(current.filterScope, sample));
    const rows = useMemo(() => mapped.error ? [] : sourceRows, [mapped.error, sourceRows]);
    const updatedAt = dataState?.remote ? dataState.updatedAt || '' : String(current.updatedAt || ''), live = dataState?.remote ?? sourceMode(component.request) !== 0;
    const missingModel = Boolean(dataState?.error && sourceMode(component.request) === 3 && !record(record(component.request).dataModelConfig).modelId);
    const status = missingModel ? 'missingModelId' : dataState?.error || mapped.error ? 'error' : dataState?.loading ? 'loading' : rows.length ? 'ok' : 'empty';
    useEffect(() => {
        scope.setFilterSource(current.filterScope, component.id, { rows, fields: { ...current.filterFields, time: current.dataTimeField }, diagnostics: {
            title: String(component.chartConfig?.title || current.title || '未命名来源'), mode: current.dataMode || 'bound', status,
            message: dataState?.error || mapped.error, updatedAt, live, requiredFields: current.qualityFields, timeField: current.dataTimeField || current.filterFields.time || ''
        } }, sample);
        return () => scope.setFilterSource(current.filterScope, component.id, null, sample);
    }, [scope, current.filterScope, component.id, component.chartConfig?.title, current.title, rows, current.dataMode, current.filterFields, current.qualityFields, current.dataTimeField, sample, status, dataState?.error, mapped.error, updatedAt, live]);
    let filtered: { value: string; error: string } | null = null;
    if (current.filterAggregate) {
        if (current.dataMode === 'pending') filtered = { value: '--', error: '' };
        else {
            const result = filterInsightRows(rows, current.filterFields, active), selected = message?.selection?.entityValues;
            const entities = selected ? new Set(selected) : null, entityField = current.filterFields.entity;
            filtered = entities && !entityField ? { value: '--', error: '实体选择尚未映射实体字段' } : result.error ? { value: '--', error: result.error } :
                calculateFilterMetric(entities && entityField ? result.rows.filter(row => entities.has(row[entityField])) : result.rows,
                    current.filterAggregate, current.filterMeasureField || 'value', current.filterFields, current.filterRunningStates, current.filterKnownStates, current.metricContract);
        }
    }
    const first = rows[0] || null;
    const missing = (value: unknown) => value === undefined || value === null || value === '';
    const rawTitle = first?.[current.titleField || 'title'], rawValue = first?.[current.valueField || 'value'], rawUnit = first?.[current.unitField || 'unit'];
    let value: string;
    if (current.dataMode === 'pending' || dataState?.error || mapped.error || dataState?.remote && !first) value = '--';
    else if (filtered) {
        const number = numeric(filtered.value);
        value = number !== null && current.valuePrecision >= 0 ? number.toFixed(current.valuePrecision) : filtered.value;
    } else if (!first) value = String(current.value ?? '0');
    else if (missing(rawValue)) value = dataState?.remote ? '--' : '0';
    else value = String(rawValue);
    const metricState = {
        title: filtered || !first || missing(rawTitle) ? String(current.title ?? '') : String(rawTitle),
        value,
        unit: filtered || !first || missing(rawUnit) ? String(current.unit ?? '') : String(rawUnit)
    };
    let latest: number | null = null;
    for (const row of rows) { const at = timestamp(row[current.dataTimeField]); if (at !== null) latest = latest === null ? at : Math.max(latest, at); }
    return { option: () => current, metricState, filterError: () => missingModel ? '请先配置数据源' : dataState?.error ? '指标数据加载失败' : mapped.error || filtered?.error || '', sourceTime: () => latest };
}
