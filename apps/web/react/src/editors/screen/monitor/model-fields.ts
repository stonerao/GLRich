import { isCanonicalModelDataset, record, type AnalysisRow, type DataRecord, type ScreenComponent } from '@w3d/screen-core';
import { modelColumnAliases, resolveSourceColumn } from '../data/model/columns';

const usedFields: Record<string, string[]> = {
    EntityTree: ['entity', 'parent', 'name', 'status'],
    StatusMatrix: ['entity', 'name', 'status'],
    EventFeed: ['entity', 'name', 'status', 'time', 'eventId', 'message'],
    StatusIndicator: ['entity', 'name', 'status', 'time'],
    VideoWall: ['entity', 'name', 'channel', 'url', 'protocol', 'poster', 'auth', 'sceneFeature', 'sceneEntity'],
    FloorPlanView: ['entity', 'name', 'status', 'floor', 'position', 'region', 'x', 'y', 'sceneFeature', 'sceneEntity'],
    GeofencePanel: ['entity', 'name', 'time', 'fence'],
    ProcessDiagram: ['entity', 'name', 'status']
};
export const monitorModelConsumers = new Set(Object.keys(usedFields));
const indicatorFields = ['entityField', 'labelField', 'statusField', 'timeField', 'updatedAtField'];

export function monitorModelFields(component: ScreenComponent, response: unknown, rows: AnalysisRow[]) {
    const option = component.option, dataset = option.dataset;
    if (!isCanonicalModelDataset(dataset) || !rows.length) return { option, error: '' };
    const aliases = modelColumnAliases(component.request, response);
    if (!aliases.length) return { option, error: '' };
    const columns = [...new Set(rows.flatMap(row => Object.keys(row)))], ambiguous = new Set<string>(), key = component.key || component.chartConfig?.key || '';
    const active = new Set(usedFields[key] || Object.keys(record(option.fields)));
    if ((option.timeFilter && option.timeFilter !== 'none') || option.filterScope) active.add('time');
    const field = (value: unknown, required: boolean) => {
        if (typeof value !== 'string' || !value) return value;
        const resolved = resolveSourceColumn(value, columns, aliases, true);
        if (required && resolved.ambiguous) ambiguous.add(value);
        return resolved.column || value;
    };
    const mapping = (value: unknown, enabled: (name: string) => boolean) => Object.fromEntries(Object.entries(record(value)).map(([name, value]) => [name, field(value, enabled(name))]));
    const projected: DataRecord = { ...option, fields: mapping(option.fields, name => active.has(name)) };
    if (option.filterFields) projected.filterFields = mapping(option.filterFields, () => Boolean(option.filterScope));
    if (option.selectionFields) projected.selectionFields = mapping(option.selectionFields, () => Boolean(option.linkScene));
    if (Array.isArray(option.qualityFields)) projected.qualityFields = option.qualityFields.map(value => field(value, Boolean(option.filterScope)));
    if (key === 'StatusIndicator') for (const name of indicatorFields) if (Object.hasOwn(option, name)) projected[name] = field(option[name], true);
    return { option: projected, error: ambiguous.size ? `模型字段或别名不唯一：${[...ambiguous].join('、')}，请调整字段映射或模型别名` : '' };
}
