import { Heatmap } from '@w3d/components/Heatmap';
import { asRecord, type Config } from '../../core/index.js';
import { updateCoordinate, type AreaPoint } from '../areas/data.js';
import { pointPosition, round } from '../scene/coordinates/model.js';

export type HeatPoint = number[] | Config;
export type PointField = 'x' | 'y' | 'z' | 'value' | 'size' | 'height';
export interface ParsedHeatPoint extends Config { x: number; y: number; z: number; value: number; size: number | null; height: number | null }
export interface HeatRow<T> { key: string; value: T }
export interface HeatDraft { data: HeatRow<HeatPoint>[]; colors: HeatRow<Config>[]; thresholds: HeatRow<Config>[] }
export function readHeatPoint(point: HeatPoint, index = 0, config: Config = {}): ParsedHeatPoint { return Heatmap.prototype.normalizePoint.call({ config } as Heatmap, point, index) as ParsedHeatPoint; }
const valueKeys = ['value', 'v', 'intensity', 'weight'], heightKeys = ['height', 'h', 'elevation', 'extrudeHeight'];
export function updateHeatPoint(point: HeatPoint, key: PointField, next: number | null, config: Config = {}): HeatPoint {
    if (Array.isArray(point)) {
        const parsed = readHeatPoint(point, 0, config);
        if (key === 'size' || key === 'height') return { position: point.length >= 4 ? [...point] : [parsed.x, parsed.y, parsed.z], value: parsed.value, [key]: next };
        if (key === 'y' && point.length < 4) return [parsed.x, next ?? 0, parsed.z, parsed.value];
        const updated = [...point], axis = key === 'x' ? 0 : key === 'y' ? 1 : key === 'z' ? point.length >= 4 ? 2 : 1 : point.length >= 4 ? 3 : 2;
        updated[axis] = next ?? 0; return updated;
    }
    if (key === 'size') return { ...point, size: next };
    if (key === 'height') {
        const updated = { ...point };
        if (next === null) { for (const alias of heightKeys) delete updated[alias]; return { ...updated, height: null }; }
        return { ...updated, [heightKeys.find(alias => point[alias] !== null && point[alias] !== undefined) || 'height']: next };
    }
    if (key === 'value') return { ...point, [valueKeys.find(alias => point[alias] !== null && point[alias] !== undefined) || 'value']: next };
    if ((point[key] === null || point[key] === undefined) && point.position && typeof point.position === 'object') return { ...point, position: updateCoordinate(point.position as AreaPoint, ['x', 'y', 'z'].indexOf(key), next ?? 0) };
    return { ...point, [key]: next };
}
const rows = <T>(values: T[]): HeatRow<T>[] => values.map(value => ({ key: crypto.randomUUID(), value }));
export function prepareHeatmap(config: Config): HeatDraft {
    for (const key of ['data', 'colors', 'thresholds']) if (config[key] !== null && config[key] !== undefined && !Array.isArray(config[key])) throw new Error('热力图 ' + key + ' 需要数组，请检查原始数据');
    const points = structuredClone(config.data || []) as HeatPoint[], colors = structuredClone(config.colors || []) as (Config | string)[], thresholds = structuredClone(config.thresholds || []) as Config[];
    if (points.some(point => !point || typeof point !== 'object')) throw new Error('热力点需要坐标数组或对象，请检查原始数据');
    return { data: rows(points), colors: rows(colors.map((value, index) => ({ ...asRecord(value), stop: typeof value === 'object' && value.stop !== undefined ? value.stop : colors.length <= 1 ? 0 : index / (colors.length - 1), color: typeof value === 'string' ? value : value.color || '#2563eb' }))), thresholds: rows(thresholds.map(value => ({ ...value, value: value.value ?? 0, color: value.color || '#22c55e' }))) };
}
export function nextHeatId(points: HeatPoint[]): string { const ids = new Set(points.map(point => String(asRecord(point).id ?? ''))); let index = 1; while (ids.has('point_' + index)) index++; return 'point_' + index; }
export function newHeatPoint(points: HeatPoint[]): HeatPoint { return { id: nextHeatId(points), x: 0, y: 0, z: 0, value: 0, size: null, height: null }; }
export function importHeatPoints(points: Config[], existing: HeatPoint[] = []): HeatRow<HeatPoint>[] {
    const used = [...existing], ids = new Set(existing.map(point => String(asRecord(point).id ?? '')));
    return rows(points.map(point => {
        const coordinates = pointPosition(point).map(value => round(value)), rawId = point.id ?? nextHeatId(used); let id = rawId, suffix = 1;
        while (ids.has(String(id))) id = String(rawId) + '_' + suffix++;
        const value = Number(point.value ?? point.intensity ?? point.weight ?? 1), height = point.height ?? point.heatHeight ?? point.extrudeHeight ?? point.elevation;
        const imported: Config = { ...structuredClone(point), id, x: coordinates[0], y: coordinates[1], z: coordinates[2], value: Number.isFinite(value) ? value : 1, size: point.size === '' || point.size === undefined || point.size === null ? null : Number(point.size), height: height === '' || height === undefined || height === null ? null : Number(height) };
        ids.add(String(id)); used.push(imported); return imported;
    }));
}
export function generateHeatDimension(data: HeatRow<HeatPoint>[], field: 'size' | 'height', config: Config): HeatRow<HeatPoint>[] {
    if (!data.length) return data;
    const values = data.map((row, index) => Number(readHeatPoint(row.value, index, config).value)), min = Math.min(...values), max = Math.max(...values), lower = Number(config[field === 'size' ? 'minSize' : 'minHeight'] ?? (field === 'size' ? 0.5 : 0)), upper = Number(config[field === 'size' ? 'maxSize' : 'maxHeight'] ?? (field === 'size' ? 6 : 20));
    return data.map((row, index) => ({ ...row, value: updateHeatPoint(row.value, field, round(lower + (upper - lower) * (max <= min ? 1 : (values[index] - min) / (max - min))), config) }));
}
export function heatmapPatch(draft: HeatDraft, config: Config): Config {
    const data = draft.data.map(row => row.value), colors = draft.colors.map(row => ({ ...row.value, stop: Math.max(0, Math.min(1, Number(row.value.stop))) })).sort((a, b) => a.stop - b.stop), thresholds = draft.thresholds.map(row => row.value).sort((a, b) => Number(a.value) - Number(b.value));
    for (const [index, point] of data.entries()) {
        const parsed = readHeatPoint(point, index, config);
        if (!['x', 'y', 'z', 'value'].every(key => Number.isFinite(parsed[key]))) throw new Error('热力点坐标和数值必须为有限数值：' + (index + 1));
        for (const key of ['size', 'height']) if (parsed[key] !== null && !Number.isFinite(parsed[key])) throw new Error('热力点尺寸和高度需要有效数字');
    }
    if (!colors.every(row => Number.isFinite(row.stop))) throw new Error('颜色节点位置需要有效数字');
    if (!thresholds.every(row => Number.isFinite(Number(row.value)))) throw new Error('阈值需要有效数字');
    return { data, colors, thresholds };
}
