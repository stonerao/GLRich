import { analysisNumeric, record, type DataRecord, type ScreenComponent } from '@w3d/screen-core';
import { modelChannels } from '../../data/model/binding';

export interface RegionData { type: string; features: { properties: DataRecord; [key: string]: unknown }[] }
export interface RegionLocation { adcode: string; name: string }
export const regionMapKey = (adcode: string, islands: boolean) => 'mogl-region:' + adcode + (adcode === 'china' ? islands ? ':islands' : ':no-islands' : '');

export function createRegionCatalog(modules: Record<string, () => Promise<RegionData>>, withoutIslands: () => Promise<RegionData>) {
    const cache = new Map<string, Promise<RegionData>>(), has = (code: string) => Object.hasOwn(modules, code);
    const load = (code: string, islands = true) => {
        const key = regionMapKey(code, islands);
        if (!cache.has(key)) {
            const loader = code === 'china' && !islands ? withoutIslands : modules[code];
            if (!loader) return Promise.reject(Error('未找到区域地图资源：' + code));
            const promise = loader().catch(reason => { if (cache.get(key) === promise) cache.delete(key); throw reason; }); cache.set(key, promise);
        }
        return cache.get(key)!;
    };
    const regions = async () => [{ adcode: 'china', name: '中国' }, ...(await load('china')).features.map(feature => ({ adcode: String(feature.properties.adcode), name: String(feature.properties.name || '') })).filter(region => region.name && has(region.adcode))];
    return { has, load, regions };
}

export function resolveRegionDataset(component: ScreenComponent) {
    const raw = component.option.dataset, dataset = record(raw), rows = Array.isArray(raw) ? raw : dataset.source;
    const channels = modelChannels(record(record(component.request).dataModelConfig)), name = channels.name ?? channels.itemName, value = channels.value;
    if (Array.isArray(rows) && typeof name === 'string' && typeof value === 'string' && name && value) return { map: rows.map(row => ({ ...record(row), name: record(row)[name], value: analysisNumeric(record(row)[value]) })), point: [], line: [], pieces: undefined };
    return { map: Array.isArray(dataset.map) ? dataset.map : [], point: Array.isArray(dataset.point) ? dataset.point : [], line: Array.isArray(dataset.line) ? dataset.line : [], pieces: Array.isArray(dataset.pieces) ? dataset.pieces : undefined };
}

export function applyRegionData(option: DataRecord, component: ScreenComponent, map: string, interactive: boolean, renderer: 'canvas' | 'svg' = 'canvas') {
    const result = { ...option }, data = resolveRegionDataset(component); delete result.dataset;
    result.geo = { ...record(result.geo), map, ...(!interactive ? { roam: false, silent: true } : {}) };
    const list = Array.isArray(result.series) ? result.series : [], lineStyle = record(record(list.find(item => record(item).type === 'lines')).lineStyle), lineColor = lineStyle.color ?? record(lineStyle.normal).color;
    result.series = list.map(item => {
        const series = record(item), type = series.type;
        const normalizedLine = { ...record(record(series.lineStyle).normal), ...record(series.lineStyle) }; delete normalizedLine.normal;
        return { ...series, ...(!interactive ? { silent: true, roam: false } : {}), ...(type === 'map' ? { map, data: structuredClone(data.map) } : type === 'effectScatter' ? { data: structuredClone(data.point) } : type === 'lines' ? { lineStyle: normalizedLine, ...(renderer === 'svg' ? { effect: { ...record(series.effect), trailLength: 0 } } : {}), data: data.line.map(item => ({ ...record(item), lineStyle: { ...record(record(item).lineStyle), ...(lineColor !== undefined ? { color: lineColor } : {}) } })) } : {}) };
    });
    if (data.pieces) result.visualMap = { ...record(result.visualMap), pieces: structuredClone(data.pieces) };
    return result;
}
