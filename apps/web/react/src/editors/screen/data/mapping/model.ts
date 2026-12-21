import { findComponent, locateComponents, record, type DataRecord, type ScreenComponent, type ScreenSession } from '@w3d/screen-core';
import { collectFieldNames } from '@w3d/screen-core/data';

export function mappingFrame(component: ScreenComponent) {
    return component.chartConfig?.chartFrame ?? findComponent(component.key || String(component.chartConfig?.key || ''))?.metadata.chartFrame;
}

export function mappingSource(dataset: unknown) {
    const rows = Array.isArray(dataset) ? dataset : Array.isArray(record(dataset).source) ? record(dataset).source as unknown[] : [];
    const raw = record(dataset).dimensions;
    const dimensions = Array.isArray(raw) ? raw.map(item => typeof item === 'object' && item !== null ? String(record(item).name ?? '') : String(item)) : [];
    return { rows, dimensions, candidates: collectFieldNames(rows, dimensions).filter(Boolean) };
}

export function matchesField(field: unknown, source: ReturnType<typeof mappingSource>) {
    return source.rows.every(row => {
        return Array.isArray(row) ? row[source.dimensions.indexOf(String(field))] !== undefined : Object(row)[String(field)] !== undefined;
    });
}

export function commitFieldMappings(session: ScreenSession, base: ScreenComponent, patch: DataRecord) {
    const location = locateComponents(session.getSnapshot().document).find(item => item.component.id === base.id);
    if (!location) throw Error('组件已被移除');
    const current = location.component;
    if (current.request !== base.request || current.filter !== base.filter || current.option.dataset !== base.option.dataset) throw Error('数据或请求配置已改变，请重新打开字段映射');
    for (const key of Object.keys(patch)) {
        if (!key.endsWith('Field') || current.option[key] !== base.option[key]) throw Error('映射配置已改变，请重新打开字段映射');
    }
    if (Object.keys(patch).length) session.updateComponent(base.id, draft => {
        Object.assign(draft.option, structuredClone(patch));
    }, { label: '修改组件字段映射' });
}
