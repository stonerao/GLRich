import { record, walkComponents, type DataRecord, type ScreenComponent, type ScreenDocument } from '@w3d/screen-core';
import { klineSourceRequestChanged } from './mode';
import { resolvePondRequest, sourceMode } from './request';
import { httpDefaults } from './http-defaults';

function effectiveRequest(component: ScreenComponent, global: DataRecord) {
    const request = record(component.request);
    try { return resolvePondRequest(request, global); }
    catch { return { requestDataType: 2, requestDataPondId: request.requestDataPondId, unresolved: true }; }
}

function effectiveHttpDefaults(request: DataRecord, global: DataRecord) {
    if (sourceMode(request) !== 1) return null;
    const defaults = httpDefaults(request, global);
    return {
        origin: defaults.origin,
        headers: { ...defaults.headers, ...record(record(request.requestParams).Header) }
    };
}

export function klineSourceChanged(before: ScreenComponent, after: ScreenComponent, previousGlobal: DataRecord, nextGlobal: DataRecord) {
    if (before.request !== after.request && klineSourceRequestChanged(before.request, after.request)) return true;
    if (String(before.filter || '') !== String(after.filter || '')) return true;
    if (sourceMode(before.request) === 0 && sourceMode(after.request) === 0 && before.option.dataset !== after.option.dataset) return true;
    if (previousGlobal === nextGlobal || sourceMode(after.request) === 0) return false;
    const previous = effectiveRequest(before, previousGlobal), next = effectiveRequest(after, nextGlobal);
    return klineSourceRequestChanged(previous, next) || klineSourceRequestChanged(effectiveHttpDefaults(previous, previousGlobal), effectiveHttpDefaults(next, nextGlobal));
}

function resetIntervals(components: ScreenComponent[], ids: Set<string>): ScreenComponent[] {
    let changed = false;
    const next = components.map(component => {
        const groups = component.groupList && resetIntervals(component.groupList, ids);
        const children = component.childrenList && resetIntervals(component.childrenList, ids);
        if (!ids.has(component.id) && groups === component.groupList && children === component.childrenList) return component;
        changed = true;
        return { ...component, ...(groups ? { groupList: groups } : {}), ...(children ? { childrenList: children } : {}),
            ...(ids.has(component.id) ? { option: { ...component.option, period: { ...record(component.option.period), sourceInterval: 'unknown' } } } : {}) };
    });
    return changed ? next : components;
}

export function reconcileKLineSources(before: ScreenDocument, after: ScreenDocument): ScreenDocument {
    if (before.componentList === after.componentList && before.requestGlobalConfig === after.requestGlobalConfig) return after;
    const previous = new Map([...walkComponents(before.componentList)].filter(component => (component.key || component.chartConfig?.key) === 'KLine').map(component => [component.id, component]));
    if (!previous.size) return after;
    const ids = new Set<string>();
    for (const component of walkComponents(after.componentList)) {
        if ((component.key || component.chartConfig?.key) !== 'KLine') continue;
        const original = previous.get(component.id), interval = record(component.option.period).sourceInterval;
        if (!original || !interval || interval === 'unknown' || interval !== record(original.option.period).sourceInterval) continue;
        if (klineSourceChanged(original, component, record(before.requestGlobalConfig), record(after.requestGlobalConfig))) ids.add(component.id);
    }
    return ids.size ? { ...after, componentList: resetIntervals(after.componentList, ids) } : after;
}
