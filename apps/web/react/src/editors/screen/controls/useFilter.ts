import { useEffect, useRef } from 'react';
import { readInputValue, type ScreenComponent } from '@w3d/screen-core';
import { useInsightScope, useInsightValue } from '../charts/analysis/scope';
import type { InsightFilter, InsightFilterField } from '../charts/analysis/filters/model';

export function useControlFilter(component: ScreenComponent, update: (patch: Record<string, unknown>) => void, editing?: boolean) {
    const scope = useInsightScope(), option = component.option, group = String(option.filterScope || ''), sample = option.dataMode === 'sample', field = String(option.filterField || 'entity') as InsightFilterField;
    const reset = useInsightValue(scope.filterReset(group, sample)), resetKey = JSON.stringify([group, sample, reset]), previousReset = useRef(resetKey);
    const value = readInputValue(component), valueKey = JSON.stringify([value, option.filterValueSelected, option.timeZone, option.comparisonRange]);
    useEffect(() => {
        if (editing || !group) return;
        let filter: InsightFilter | null = null;
        if (field === 'time') {
            if (Array.isArray(value) && value.length === 2 && value.every(item => typeof item === 'number' && Number.isFinite(item)) && value[0] <= value[1]) {
                filter = { field, range: [value[0], value[1]], timeZone: String(option.timeZone || 'Asia/Shanghai'), ...(Array.isArray(option.comparisonRange) && ['previousPeriod', 'previousYear'].includes(String(option.rangeComparison)) ? { comparison: { kind: option.rangeComparison as 'previousPeriod' | 'previousYear', range: option.comparisonRange as [number, number] } } : {}) };
            }
        } else if (option.filterValueSelected === true || value !== '' && value !== null && value !== undefined) {
            const values = Array.isArray(value) ? value : [value];
            if (values.length) filter = { field, values };
        }
        scope.setFilter(group, component.id, filter, sample);
        return () => scope.setFilter(group, component.id, null, sample);
    }, [scope, group, sample, field, component.id, valueKey, editing]);
    useEffect(() => {
        if (previousReset.current !== resetKey) {
            previousReset.current = resetKey;
            if (!editing) {
                const date = (component.key || component.chartConfig?.key) === 'InputsDate';
                update({ ...(date ? { dataset: null, ...(option.rangeMode === 'calendar' ? { rangePreset: 'custom' } : {}) } : { selectValue: option.multiple ? [] : option.showAll ? '' : null }), filterValueSelected: false, selectedLabel: '' });
            }
        }
    }, [resetKey, editing]);
    return scope;
}
