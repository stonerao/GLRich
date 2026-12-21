import { inputValueKey, record, type DataRecord, type ScreenComponent } from '@w3d/screen-core';
import { resolveSource, type ResolveContext, type SourceRef } from '@w3d/variables';

export function canvasVariableProjection<T extends DataRecord>(canvas: T, context: ResolveContext): T {
    const bindings = record(canvas.variableBindings), result: DataRecord = {};
    for (const key of ['displayLayer', 'background', 'opacity']) {
        if (!bindings[key]) continue;
        const value = resolveSource(bindings[key] as SourceRef, context); if (value === undefined) continue;
        if (key === 'background') result[key] = String(value);
        else { const number = Number(value); if (Number.isFinite(number)) result[key] = key === 'displayLayer' ? Math.max(0, Math.floor(number)) : Math.min(1, Math.max(0, number)); }
    }
    return { ...canvas, ...result };
}
export function componentVariableProjection(component: ScreenComponent, context: ResolveContext): ScreenComponent {
    const bindings = record(component.variableBindings), query = record(component.option.biQuery), parameterBindings = record(query.parameterBindings);
    if (!Object.keys(bindings).length && !Object.keys(parameterBindings).length) return component;
    const option = { ...component.option }, key = String(component.chartConfig?.chartKey || component.key || '');
    for (const property of ['value', 'dataset', 'selectValue', 'currentValue', 'currentNode', 'currentEdge', 'activeFloor', 'currentFence']) {
        if (!bindings[property]) continue;
        const value = resolveSource(bindings[property] as SourceRef, context); if (value === undefined) continue;
        if (property !== 'value') option[property] = value;
        else if (inputValueKey(component)) option[inputValueKey(component)!] = value;
        else if (key.includes('Text')) option.dataset = value;
        else if (key.includes('Select')) option.selectValue = value;
        else if (Object.hasOwn(option, 'value')) option.value = value;
    }
    if (query.enabled === true && Object.keys(parameterBindings).length) {
        let params = record(query.params), changed = false;
        for (const [name, binding] of Object.entries(parameterBindings)) {
            if (!Object.hasOwn(params, name)) continue;
            const value = resolveSource(binding as SourceRef, context); if (value === undefined) continue;
            params = { ...params, [name]: value }; changed = true;
        }
        if (changed) option.biQuery = { ...query, params };
    }
    return { ...component, option };
}
