import type { ScreenComponent } from './types.js';
import { record } from './tree.js';
import { datasetRows } from './rows.js';
import { modelFieldName } from './model-fields.js';

const inputValueKeys: Record<string, string> = {
    InputsButton: 'label', InputsInput: 'dataset', InputsSelect: 'selectValue', InputsTreeSelect: 'selectValue',
    InputsRadioGroup: 'currentValue', InputsTab: 'tabLabel', InputsPagination: 'pageValue', InputsDate: 'dataset',
    InputsTimeline: 'currentValue', InputsNavigation: 'activeComponentId', IndicatorCard: 'currentValue', ProcessDiagram: 'currentNode', FloorPlanView: 'activeFloor', GeofencePanel: 'currentFence'
};
export function inputValueKey(component?: ScreenComponent): string | undefined {
    if (!component) return undefined;
    const key = String(component.key || component.chartConfig?.key || '');
    if ((key === 'CustomComponentRenderer' || /^CustomComponent_/.test(key)) && Object.hasOwn(component.option, 'currentValue')) return 'currentValue';
    return inputValueKeys[key];
}
export function readInputValue(component: ScreenComponent): unknown {
    const key = inputValueKey(component); if (!key) return undefined;
    if ((component.key || component.chartConfig?.key) === 'InputsRadioGroup' && !Object.hasOwn(component.option, key)) return component.option.defaultValue;
    return component.option[key];
}

export function readComponentValue(component: ScreenComponent, channel = 'text'): unknown {
    const data = component.option.dataset;
    const rows = Array.isArray(data) ? data : record(data).source;
    if (!Array.isArray(rows)) return data;
    if (!rows.length) return '';
    const config = record(record(component.request).dataModelConfig), mapping = record(config.encodeMapping);
    const field = Array.isArray(mapping[channel]) ? mapping[channel][0] : mapping[channel];
    const mappedValue = (values: Record<string, unknown>, name: string) => {
        const alias = record(config.fieldAliasMap)[name], key = modelFieldName(data, name, typeof alias === 'string' ? alias : name, candidate => values[candidate] !== null && values[candidate] !== undefined);
        return values[key] ?? values[name];
    };
    let row = rows[0];
    if (Array.isArray(row)) {
        const projected = datasetRows(data, true), index = projected.sourceIndices[0];
        if (index === undefined) return '';
        row = rows[index];
        if (typeof field === 'string') {
            return mappedValue(projected.rows[0], field);
        }
    }
    if (typeof field === 'string') {
        return mappedValue(record(row), field);
    }
    return Array.isArray(row) ? row[0] : row && typeof row === 'object' ? Object.values(row)[0] : row;
}
export function componentText(component: ScreenComponent, channel = 'text'): string {
    const value = readComponentValue(component, channel);
    return value === null || value === undefined ? '' : String(value);
}
