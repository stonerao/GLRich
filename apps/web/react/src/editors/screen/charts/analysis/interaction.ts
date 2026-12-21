import { useEffect, useState } from 'react';
import { record, recordIdentities, type AnalysisSelection, type ScreenComponent } from '@w3d/screen-core';
import { useComponentEvent } from '../../data/provider';
import { useInsightRows, useInsightScope } from './scope';
import type { ScreenRendererProps } from '../../types';

export function useAnalysisInteraction(component: ScreenComponent, interactive: boolean, emitEvents: boolean,
    { excludeOwnFilter = false, publishRecordFilter = true, dataState, preserveSelectionSource }: { excludeOwnFilter?: boolean; publishRecordFilter?: boolean; dataState?: ScreenRendererProps['dataState']; preserveSelectionSource?: string } = {}) {
    const scope = useInsightScope(), data = useInsightRows(component, scope, excludeOwnFilter, dataState), events = useComponentEvent(component), option = component.option;
    const [selectionError, setSelectionError] = useState('');
    const group = String(option.filterScope || ''), interaction = String(option.interactionScope || ''), sample = option.dataMode === 'sample';
    function release() {
        scope.setFilter(group, component.id, null, sample);
        const channel = scope.channel(interaction, sample);
        if ((channel.value?.ownerId || channel.value?.sourceId) === component.id) channel.value = null;
    }
    function emitSelection(selection: AnalysisSelection | null) {
        if (emitEvents) void events.emit('dataChange', { type: 'analysisSelection', componentId: component.id, data: selection,
            value: selection?.value ?? null, rows: selection?.rows || [], name: selection?.label || '', timestamp: Date.now() });
    }
    function updateSelection(selection: AnalysisSelection | null, notify: boolean, passive: boolean) {
        if (!selection) { setSelectionError(''); release(); if (interactive && notify) emitSelection(null); return true; }
        if (!interactive && !passive) return false;
        setSelectionError('');
        if (selection && option.selectionMode === 'records') {
            const identities = recordIdentities(data.source, String(option.rowKey || ''));
            if (identities.error) { setSelectionError(identities.error); return false; }
        }
        const value = record(selection.value);
        const resolved = value.type === 'relationship' && value.relationship && typeof value.relationship === 'object' && !Array.isArray(value.relationship)
            ? { ...selection, value: { ...value, relationship: data.originalRow(record(value.relationship)) } } : selection;
        const entity = String(record(option.fields).entity || '');
        const entities = selection?.rows.map(row => row[entity]).filter(value => value !== null && value !== undefined);
        const normalized = selection ? { ...resolved, rows: selection.rows.map(data.publicRow), ...(entities?.length || !selection.rows.length ? { entityValues: entities } : {}),
            ...(option.selectionMode === 'records' ? { recordValues: selection.rows.map(row => row[String(option.rowKey)]), ...(publishRecordFilter ? { filterScope: group } : {}) } : {}) } : null;
        scope.setFilter(group, component.id, publishRecordFilter && normalized?.recordValues ? { field: 'record', values: normalized.recordValues } : null, sample);
        scope.publish(interaction, { sourceId: component.id, selection: normalized, sample });
        if (notify) emitSelection({ ...resolved, rows: selection.rows.map(data.originalRow) });
        return true;
    }
    const selectionSource = dataState?.remote ? preserveSelectionSource || null : null;
    const selectionDataset = selectionSource ? null : option.dataset;
    useEffect(() => { setSelectionError(''); return release; }, [scope, group, interaction, sample, component.id, option.rowKey, option.selectionMode, option.analysisMode, selectionDataset, selectionSource, record(option.fields).entity, publishRecordFilter]);
    useEffect(() => { setSelectionError(''); }, [data.source]);
    return { ...data, select: (selection: AnalysisSelection | null, notify = true) => updateSelection(selection, notify, false), synchronizeSelection: (selection: AnalysisSelection | null) => updateSelection(selection, false, true), releaseSelection: release, status: selectionError && data.status === 'ok' ? 'error' as const : data.status, message: data.message || selectionError, scope };
}
