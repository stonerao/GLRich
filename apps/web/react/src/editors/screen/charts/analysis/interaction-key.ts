import { record, type ScreenComponent } from '@w3d/screen-core';

export function analysisInteractionKey(component: ScreenComponent, kind: string, context: { source: 'loaded' | 'query' | 'period'; requestIdentity?: string; view?: unknown; reset?: unknown }) {
    const option = component.option, query = record(option.biQuery);
    return JSON.stringify([
        'analysis', component.id, component.key || component.chartConfig?.key, kind, context.source,
        component.request, context.requestIdentity, query.enabled ? [query.accessCode, query.params] : null,
        option.dataMode, option.fields, option.dimensions, option.metrics, option.aggregate, option.unit,
        option.timeZone, option.binCount, option.calendarYear, option.intervalRows, option.intervalMeaning, option.rowKey, option.selectionMode,
        option.filterScope, option.filterFields, option.timeScope, option.timeFilter, option.labels, option.groupByEntity, option.qualityFields, option.dataDomain,
        option.graphFields, option.graphDirection, option.ganttFields, option.ganttProgressUnit,
        option.ganttShowActual, option.ganttShowDependencies, option.cohortWindowField, option.energyComparisonFields,
        option.secondaryUnit, option.paretoThreshold, context.view, context.reset
    ]);
}
