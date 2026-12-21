import { findComponentById, locateComponents, record, type DataRecord, type ScreenComponent, type ScreenDocument, type ScreenSession } from '@w3d/screen-core';
import { resolvePondRequest, sourceMode } from '../request';
import { canChangeSourceMode, klineSourceRequestChanged, resetKLineSourceInterval, sourceModePatch } from '../mode';
import { activateExplicitSource, hasExplicitSourceState, sourceStateChanged } from '../source-state';

export function pondItems(config: unknown) {
    const items = record(config).requestDataPond;
    return Array.isArray(items) ? items.map(record) : [];
}

export function pondReferences(document: ScreenDocument, ids: Set<unknown>) {
    return locateComponents(document).filter(({ component }) => {
        const request = record(component.request);
        return sourceMode(request) === 2 && request.requestDataPondId !== undefined && ids.has(request.requestDataPondId);
    });
}

export function parameterText(value: unknown) {
    return typeof value === 'string' ? value || '""' : JSON.stringify(value) ?? String(value);
}

export function pondResultCurrent(document: ScreenDocument, component: ScreenComponent, global: unknown) {
    const current = findComponentById(document, component.id);
    return document.requestGlobalConfig === global && current?.request === component.request && current?.option.dataset === component.option.dataset && current?.filter === component.filter;
}

export function prepareGlobalRequests(session: ScreenSession, base: unknown, config: DataRecord, binding?: { component: ScreenComponent; id: string }) {
    const document = session.getSnapshot().document;
    if (document.requestGlobalConfig !== base) throw Error('全局请求配置已改变，请关闭后重新打开');
    const global = structuredClone(config), previous = new Map(pondItems(base).map(item => [item.dataPondId, item]));
    for (const item of pondItems(global)) if (JSON.stringify(item) !== JSON.stringify(previous.get(item.dataPondId)) && !item.dataPondName) throw Error('公共接口名称不能为空');
    const nextIds = new Set(pondItems(config).map(item => item.dataPondId));
    const removed = new Set(pondItems(base).map(item => item.dataPondId).filter(id => !nextIds.has(id)));
    let request: DataRecord | undefined;
    if (binding) {
        const location = locateComponents(document).find(item => item.component.id === binding.component.id);
        if (!location) throw Error('组件已被移除');
        const current = location.component;
        if (current.request !== binding.component.request || current.option.dataset !== binding.component.option.dataset || (current.key || current.chartConfig?.key) !== (binding.component.key || binding.component.chartConfig?.key)) throw Error('组件数据配置已改变，请重新打开公共接口配置');
        if (hasExplicitSourceState(current) && sourceStateChanged(current.option, binding.component.option)) throw Error('组件数据状态已改变，请重新打开公共接口配置');
        if (!canChangeSourceMode(current, 2, sourceMode(current.request))) throw Error('当前组件不支持公共接口来源');
        if (!pondItems(global).find(item => item.dataPondId === binding.id)?.dataPondName) throw Error('请选择一个已命名的公共接口');
        request = { ...record(current.request), ...sourceModePatch(record(current.request), 2, current), requestDataType: 2, requestDataPondId: binding.id };
        resolvePondRequest(request, global);
    }
    const update = (draft: ScreenDocument) => {
        draft.requestGlobalConfig = structuredClone(global);
        for (const { component } of pondReferences(draft, removed)) {
            const request = record(component.request);
            delete request.requestDataPondId;
        }
        if (binding) {
            const target = findComponentById(draft, binding.component.id)!;
            if ((target.key || target.chartConfig?.key) === 'KLine' && klineSourceRequestChanged(target.request, request)) resetKLineSourceInterval(target);
            target.request = structuredClone(request);
            if (hasExplicitSourceState(target)) activateExplicitSource(target);
        }
    };
    return { document, update };
}

export function commitGlobalRequests(session: ScreenSession, base: unknown, config: DataRecord) {
    const prepared = prepareGlobalRequests(session, base, config);
    session.execute({ label: '修改全局数据请求' }, prepared.update);
}
