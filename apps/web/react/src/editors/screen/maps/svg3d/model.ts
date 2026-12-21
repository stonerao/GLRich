import { analysisNumeric, datasetRows, isCanonicalModelDataset, markCanonicalModelDataset, modelFieldName, record, type DataRecord } from '@w3d/screen-core';
import { option as defaults } from '../../components/Charts/Maps/SvgMap3D/defaults';
import type { CameraParams, ControlsConfig, DrillDownConfig, DrillPathItem, MapHoverMotion, MapOuterGlow, MapSideWall, MapVisualEffects, SceneStyleConfig, TagsConfig } from './core/types';
import type { LayerConfig, LayerData } from './layers/types';
import { CoordTransform } from './core/CoordTransform';
import { mapDepth } from './core/utils';
import { validateChildMaps } from './drill';
import { isSurfaceImagery, type SurfaceImagery } from './earthImagery';
import { validateValueRange } from './layers/value-style';

export const regionControlStyles = [
    { value: 'dark', label: '深色半透' },
    { value: 'blue', label: '科技蓝' },
    { value: 'light', label: '浅色简洁' }
] as const;

export type RegionControlStyle = typeof regionControlStyles[number]['value'];
export type MapLayer = LayerConfig & { dataBinding?: DataRecord; [key: string]: unknown };
export interface SvgMapConfig extends MapVisualEffects {
    svgSource: string; svgName: string; mapCode?: string;
    regionControls: { show: boolean; style: RegionControlStyle };
    sceneStyle: SceneStyleConfig & { surfaceImagery: SurfaceImagery; showBackground: boolean; backgroundColor?: string; showBase?: boolean }; controls: ControlsConfig;
    hoverMotion: MapHoverMotion;
    sideWall: MapSideWall;
    tags: TagsConfig; setCameraParams: CameraParams; saveCameraAngle: boolean; layers: MapLayer[];
    layerTemplates: DataRecord; admissionDynamic: { type: string; perTime: string | number };
    coordTrans: { xyCoords: number[][]; jwCoords: number[][] }; drillDown: DrillDownConfig;
    dynamic?: { carousel?: boolean; carouTime?: number }; [key: string]: unknown;
}

function merge(base: DataRecord, value: DataRecord): DataRecord {
    const result = structuredClone(base);
    for (const [key, entry] of Object.entries(value)) result[key] = entry && !Array.isArray(entry) && typeof entry === 'object' && result[key] && !Array.isArray(result[key]) && typeof result[key] === 'object' ? merge(record(result[key]), record(entry)) : structuredClone(entry);
    return result;
}
export function svgConfig(option: DataRecord): SvgMapConfig {
    const base = record(defaults.svgMap3D);
    const source = record(option.svgMap3D), scene = record(source.sceneStyle);
    const config = merge(base, source) as unknown as SvgMapConfig;
    config.sceneStyle.showBackground = typeof scene.showBackground === 'boolean' ? scene.showBackground :
        typeof scene.backgroundColor === 'string' && scene.backgroundColor.trim() !== '';
    const regionControls = record(config.regionControls);
    config.regionControls = {
        show: regionControls.show === true,
        style: regionControlStyles.find(item => item.value === regionControls.style)?.value ?? 'dark'
    };
    if (config.sceneStyle.surfaceImagery === undefined) config.sceneStyle.surfaceImagery = config.sceneStyle.blockTexture ? 'style' : 'earth';
    const wall = record(config.sideWall);
    config.sideWall = {
        mode: wall.mode === 'style' || wall.mode === 'texture' ? wall.mode : 'gradient',
        topColor: typeof wall.topColor === 'string' ? wall.topColor : '',
        bottomColor: typeof wall.bottomColor === 'string' ? wall.bottomColor : '#102e58',
        texture: typeof wall.texture === 'string' ? wall.texture : ''
    };
    const defaultGlow = base.outerGlow as MapOuterGlow, glow = { ...defaultGlow, ...record(config.outerGlow) } as MapOuterGlow;
    const width = Number(glow.glowSize), place = Number(glow.glowPlace);
    config.outerGlow = {
        ...glow,
        glowSize: Number.isFinite(width) ? Math.min(5, Math.max(0, width)) : defaultGlow.glowSize,
        glowPlace: place === 2 || place === 3 ? place : 1,
        glowColor: typeof glow.glowColor === 'string' ? glow.glowColor : defaultGlow.glowColor
    };
    return config;
}
export function defaultHoverHeight(controls: ControlsConfig) {
    return Math.max(0.35, Math.min(2, mapDepth(controls) * 0.35));
}
export function validateSvgConfig(option: DataRecord) {
    const config = svgConfig(option), camera = config.setCameraParams;
    if (!Number.isFinite(camera.fov) || camera.fov <= 0 || camera.fov >= 180 || [camera.position, camera.target].some(value => !Array.isArray(value) || value.length !== 3 || !value.every(Number.isFinite))) throw Error('相机需要有效视场角和完整三维坐标');
    const { fontSizeMode, fontSizeReference } = config.tags;
    if (fontSizeMode !== 'fixed' && fontSizeMode !== 'responsive') throw Error('区域标签字号模式应为 fixed 或 responsive');
    if (fontSizeReference !== undefined && ![fontSizeReference?.width, fontSizeReference?.height].every(size => Number.isFinite(size) && size > 0)) throw Error('标签基准尺寸的宽高需要为正数');
    if (!isSurfaceImagery(config.sceneStyle.surfaceImagery)) throw Error('请选择支持的地图顶面贴图');
    const height = config.controls.sideHeight;
    if (height !== undefined && (!Number.isFinite(height) || height < 0 || height > 20)) throw Error('侧面高度需要在 0–20 之间');
    const { enterMs, leaveMs } = config.hoverMotion;
    if (![enterMs, leaveMs].every(ms => Number.isFinite(ms) && ms >= 0 && ms <= 2000)) throw Error('悬停缓动时长需要在 0–2000 毫秒之间');
    const { thickness, gap, color } = config.baseLayer;
    if (!Number.isFinite(thickness) || thickness <= 0 || thickness > 20 || !Number.isFinite(gap) || gap < 0 || gap > 20 || typeof color !== 'string') {
        throw Error('底座厚度需要大于 0 且不超过 20，间距需要在 0–20 之间');
    }
    const { glowIntensity } = config.outerGlow;
    if (!Number.isFinite(glowIntensity) || glowIntensity < 0 || glowIntensity > 1) throw Error('发光强度需要在 0–1 之间');
    if (config.dynamic?.carouTime !== undefined && !(Number.isFinite(config.dynamic.carouTime) && config.dynamic.carouTime > 0)) throw Error('轮播间隔需要大于零');
    validateChildMaps(config.drillDown);
    const ids = new Set<string>();
    coordinateTransform(config.coordTrans);
    for (const layer of config.layers) {
        if (!layer.id || ids.has(layer.id)) throw Error('图层引用不能为空或重复');
        if (!['pointMap', 'migrateMap', 'heatMap', 'barMap'].includes(layer.layerType)) throw Error('不支持的图层类型：' + layer.layerType);
        if (layer.layerType === 'pointMap' || layer.layerType === 'migrateMap') {
            try { validateValueRange(record(layer.renderSetting).range); }
            catch (reason) { throw Error('图层 ' + (layer.name || layer.id) + '：' + (reason instanceof Error ? reason.message : String(reason))); }
        }
        ids.add(layer.id);
    }
    return config;
}

export function coordinateTransform(coordinates: SvgMapConfig['coordTrans'], mercator = true): CoordTransform {
    const transform = new CoordTransform(), { xyCoords, jwCoords } = coordinates;
    if (!xyCoords.length && !jwCoords.length) return transform;
    transform.setCoordTrans(xyCoords, jwCoords, mercator);
    if (!transform.isReady()) throw Error('无法建立坐标标定，请检查参考点');
    return transform;
}

export interface DatasetTable { fields: string[]; rows: unknown[][]; sourceIndices: number[]; headerCount: number }
export function drillFilters(config: DrillDownConfig, path: DrillPathItem[]) {
    if (!config.autoFilter) return [];
    return path.flatMap(item => {
        const field = config.levels.find(level => level.level === item.level)?.dimension;
        return field ? [{ field, operator: 'EQ', value: item.properties && Object.hasOwn(item.properties, field) ? item.properties[field] : item.name, logic: 'AND' }] : [];
    });
}
export function layerSourceMode(binding?: DataRecord) {
    return binding?.useMockData === true ? 'mock' : binding?.sourceType === 'model' ? 'model' : 'dataset';
}
export function layerBinding(layer: MapLayer, config: DrillDownConfig, path: DrillPathItem[]): DataRecord {
    const base = record(layer.dataBinding);
    if (layerSourceMode(base) !== 'model') return base;
    const filters = drillFilters(config, path);
    if (!filters.length) return base;
    const groups: DataRecord[][] = [[]];
    for (const filter of Array.isArray(base.filters) ? base.filters : []) {
        if (record(filter).logic === 'OR' && groups.at(-1)!.length) groups.push([]);
        groups.at(-1)!.push(record(filter));
    }
    // 当前模型协议是平面 AND/OR；按 OR 分组分配附加条件，保留原优先级。
    return { ...base, filters: groups.flatMap((group, i) => [...group, ...filters].map((filter, j) => ({ ...filter, logic: i > 0 && j === 0 ? 'OR' : 'AND' }))) };
}
export function filterMapDataset(dataset: unknown, config: DrillDownConfig, path: DrillPathItem[], modelSource = false) {
    const filters = drillFilters(config, path); if (!filters.length) return dataset;
    const table = datasetTable(dataset, modelSource), indexes = filters.map(filter => table.fields.indexOf(filter.field));
    if (!table.rows.length) return dataset;
    if (indexes.some(index => index < 0)) throw Error('组件数据集中没有下钻筛选维度：' + filters.filter((_, i) => indexes[i] < 0).map(filter => filter.field).join('、'));
    const keep = new Set(table.rows.flatMap((row, i) => filters.every((filter, index) => Object.is(row[indexes[index]], filter.value)) ? [table.sourceIndices[i]] : []));
    const include = (_: unknown, index: number) => index < table.headerCount || keep.has(index);
    const result = Array.isArray(dataset) ? dataset.filter(include) : { ...record(dataset), source: (record(dataset).source as unknown[]).filter(include) };
    return isCanonicalModelDataset(dataset) ? markCanonicalModelDataset(result) : result;
}
export function datasetTable(value: unknown, modelSource = false): DatasetTable {
    const source = Array.isArray(value) && Array.isArray(value[0]) ? { source: value, sourceHeader: !modelSource } : value;
    const { rows, dimensions, sourceIndices, headerCount } = datasetRows(source, modelSource);
    return { fields: dimensions, rows: rows.map(row => dimensions.map(field => row[field])), sourceIndices, headerCount };
}
export function regionDatasetValues(dataset: unknown, channels: DataRecord, modelSource: boolean) {
    const table = datasetTable(dataset, modelSource);
    const dimension = [channels.name, channels.itemName, 'regionKey', 'adcode', 'name', '名称', '区域'].find(key => typeof key === 'string' && table.fields.includes(key));
    const metric = [channels.value, 'value', '数值'].find(key => typeof key === 'string' && table.fields.includes(key));
    const values = new Map<string, number>();
    if (typeof dimension !== 'string' || typeof metric !== 'string') return values;
    const nameIndex = table.fields.indexOf(dimension), valueIndex = table.fields.indexOf(metric), duplicates = new Set<string>();
    for (const row of table.rows) {
        const key = row[nameIndex], value = analysisNumeric(row[valueIndex]);
        if ((typeof key !== 'number' && typeof key !== 'string') || value === null) continue;
        if (values.has(String(key))) duplicates.add(String(key));
        values.set(String(key), value);
    }
    for (const key of duplicates) values.delete(key);
    return values;
}

export function modelLayerEncoding(value: unknown): DataRecord {
    const result = { ...record(value) };
    for (const [legacy, current] of Object.entries({ fromArea: 'area', fromLongi: 'longi', fromLati: 'lati', toArea: 'destArea', toLongi: 'destLongi', toLati: 'destLati', value: 'measure' })) {
        if (!Object.hasOwn(result, current) && Object.hasOwn(result, legacy)) result[current] = result[legacy];
        delete result[legacy];
    }
    return result;
}
export function layerData(dataset: unknown, binding: DataRecord, datasetModelSource = false): LayerData {
    const model = binding.sourceType === 'model', table = datasetTable(dataset, model || datasetModelSource), relation: LayerData['relation'] = {}, source = { ...(model ? modelLayerEncoding(binding.encodeMapping) : {}), ...record(binding.relation) };
    const index = (value: unknown): number | undefined => typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < table.fields.length ? value : typeof value === 'string' && table.fields.includes(value) ? table.fields.indexOf(value) : undefined;
    const mappedIndex = (value: unknown) => {
        if (typeof value !== 'string') return index(value);
        const alias = record(binding.fieldAliasMap)[value];
        if (!model) return index(value) ?? index(alias);
        return index(modelFieldName(dataset, value, typeof alias === 'string' && alias ? alias : value, name => table.fields.includes(name)));
    };
    for (const key of ['area', 'name', 'longi', 'lati', 'destArea', 'destName', 'destLongi', 'destLati', 'radius', 'height'] as const) {
        const value = Array.isArray(source[key]) ? source[key][0] : source[key], mapped = mappedIndex(value);
        if (mapped !== undefined) relation[key] = mapped;
    }
    const measures = source.measure;
    relation.measure = (Array.isArray(measures) ? measures : measures === undefined || measures === null ? [] : [measures]).map(mappedIndex).filter((value): value is number => value !== undefined);
    const numeric = new Set([relation.longi, relation.lati, relation.destLongi, relation.destLati, relation.radius, relation.height, ...relation.measure]);
    return { relation, fieldName: table.fields, fieldCont: table.rows.map(row => table.fields.map((_, i) => ({ value: row[i], originValue: numeric.has(i) ? analysisNumeric(row[i]) : row[i] }))) };
}
