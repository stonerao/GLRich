import { analysisNumeric, datasetRows, modelFieldName, record, type DataRecord, type ScreenComponent } from '@w3d/screen-core';
import { option } from '../../components/Charts/Maps/MapAmap/defaults';

export function amapOptions(component: ScreenComponent): DataRecord {
    const defaults = record(option.mapOptions), stored = record(component.option.mapOptions), result = { ...defaults, ...stored };
    for (const key of ['marker', 'satelliteTileLayer', 'roadNetTileLayer', 'trafficTileLayer']) result[key] = { ...record(defaults[key]), ...record(stored[key]) };
    return result;
}

export function amapCenter(options: DataRecord): [number, number] {
    const longitude = analysisNumeric(options.amapLon), latitude = analysisNumeric(options.amapLat);
    if (longitude === null || latitude === null || Math.abs(longitude) > 180 || Math.abs(latitude) > 90) throw Error('地图中心需要有效的经纬度');
    return [longitude, latitude];
}

export interface AmapPoint { source: DataRecord; position: [number, number]; value: number | null; radius: number | null }
export interface AmapData { points: AmapPoint[]; rejected: number; error: string }
export function amapData(component: ScreenComponent): AmapData {
    const dataset = component.option.dataset, request = record(component.request), config = record(request.dataModelConfig), mapping = record(config.encodeMapping);
    const rows = Array.isArray(dataset) ? dataset : Array.isArray(record(dataset).source) ? record(dataset).source as unknown[] : null;
    const model = rows !== null, shape = model ? datasetRows(dataset, Number(request.requestDataType) === 3) : null;
    const markers = shape ? shape.rows : Array.isArray(record(dataset).markers) ? record(dataset).markers as unknown[] : [];
    const longitude = typeof mapping.lng === 'string' ? mapping.lng : '', latitude = typeof mapping.lat === 'string' ? mapping.lat : '', valueField = typeof mapping.value === 'string' ? mapping.value : '';
    if (model && (!longitude || !latitude)) return { points: [], rejected: 0, error: '请在数据绑定中指定经度和纬度字段' };
    const aliases = { ...record(config.selectFieldsAlias), ...record(config.fieldAliasMap) };
    const points: AmapPoint[] = []; let rejected = shape && rows ? rows.length - shape.headerCount - shape.rows.length : 0;
    for (const item of markers) {
        const source = record(item), valueOf = (field: string) => source[modelFieldName(dataset, field, String(aliases[field] ?? field), name => Object.hasOwn(source, name))];
        const position = model ? [valueOf(longitude), valueOf(latitude)] : Array.isArray(source.position) ? source.position : [];
        const lng = analysisNumeric(position[0]), lat = analysisNumeric(position[1]), value = analysisNumeric(model ? valueOf(valueField) : source.value);
        if (lng === null || lat === null || Math.abs(lng) > 180 || Math.abs(lat) > 90) { rejected++; continue; }
        // 未绑定数值字段时的10是原标记尺寸，不作为测量值或运行输出。
        const radius = model && !valueField ? 10 : value !== null && value >= 0 ? value : null;
        points.push({ source, position: [lng, lat], value, radius });
    }
    return { points, rejected, error: '' };
}

export function amapError(reason: unknown, key: string): string {
    const message = reason instanceof Error ? reason.message : typeof reason === 'string' ? reason : '';
    return (key ? message.split(key).join('••••') : message) || '高德地图加载失败，请核对 Key 与网络后重新加载页面';
}
