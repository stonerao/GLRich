import { useEffect } from 'react';
import { record, type AnalysisRow } from '@w3d/screen-core';
import type { ScreenRendererProps } from '../../types';
import { useInsightScope } from '../../charts/analysis/scope';
import { sourceMode } from '../../data/request';

export function useTableDiagnostics({ component, dataState }: ScreenRendererProps, rows: AnalysisRow[]) {
    const scope = useInsightScope(), option = component.option, sample = option.dataMode === 'sample', group = String(option.filterScope || ''), fields = { ...record(option.filterFields), time: String(record(option.filterFields).time || record(option.fields).time || '') };
    useEffect(() => {
        scope.setFilterSource(group, component.id, { rows, fields, diagnostics: { title: String(component.chartConfig?.title || option.heading || '记录来源'), mode: String(option.dataMode), status: dataState?.error ? 'error' : dataState?.loading ? 'loading' : rows.length ? 'ok' : 'empty', message: dataState?.error || '', updatedAt: String(option.updatedAt || ''), live: sourceMode(component.request) !== 0, requiredFields: (Array.isArray(option.qualityFields) ? option.qualityFields : []).filter((field): field is string => typeof field === 'string'), timeField: fields.time } }, sample);
        return () => scope.setFilterSource(group, component.id, null, sample);
    }, [scope, group, sample, component.id, component.chartConfig?.title, rows, JSON.stringify(fields), JSON.stringify(option.qualityFields), option.dataMode, option.updatedAt, dataState?.error, dataState?.loading]);
}
