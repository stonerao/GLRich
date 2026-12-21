import { record, type DataRecord } from '@w3d/screen-core';

export type HeatmapAxis = 'xAxis' | 'yAxis';
const removed = Symbol('removed heatmap point');

export function heatmapCategoryValue(category: unknown) {
    const item = record(category);
    return Object.hasOwn(item, 'value') ? item.value : category;
}

export function withHeatmapCategoryValue(category: unknown, value: unknown) {
    const item = record(category);
    return Object.hasOwn(item, 'value') ? { ...item, value } : value;
}

function categoryName(value: unknown) {
    const item = record(value);
    return item.value != null ? item.value : String(value);
}

function categoryPositions(categories: unknown[]) {
    const positions = new Map<unknown, number>();
    categories.forEach((value, index) => positions.set(categoryName(value), index));
    return positions;
}

function remapPoints(dataset: DataRecord, axis: HeatmapAxis, remap: (coordinate: unknown) => unknown) {
    if (!Array.isArray(dataset.seriesData)) return dataset;
    const position = axis === 'xAxis' ? 0 : 1, field = axis === 'xAxis' ? 'xIndex' : 'yIndex';
    const points = dataset.seriesData.flatMap(point => {
        const object = record(point), tuple = Array.isArray(point) ? point : Array.isArray(object.value) ? object.value : null;
        if (tuple) {
            const next = remap(tuple[position]);
            if (next === removed) return [];
            if (Object.is(next, tuple[position])) return [point];
            const value = [...tuple]; value[position] = next;
            return [Array.isArray(point) ? value : { ...object, value }];
        }
        if (!Object.hasOwn(object, 'xIndex') || !Object.hasOwn(object, 'yIndex') || !Object.hasOwn(object, 'value')) return [point];
        const next = remap(object[field]);
        return next === removed ? [] : [Object.is(next, object[field]) ? point : { ...object, [field]: next }];
    });
    return { ...dataset, seriesData: points };
}

export function removeHeatmapAxisCategory(dataset: DataRecord, axis: HeatmapAxis, index: number): DataRecord {
    const categories = dataset[axis] as unknown[], next = categories.filter((_, position) => position !== index);
    const before = categoryPositions(categories), after = categoryPositions(next);
    return remapPoints({ ...dataset, [axis]: next }, axis, coordinate => {
        if (typeof coordinate === 'number' && Number.isInteger(coordinate)) return coordinate === index ? removed : coordinate > index ? coordinate - 1 : coordinate;
        if (typeof coordinate !== 'string') return coordinate;
        const previous = before.get(coordinate);
        if (previous === undefined) return coordinate;
        if (previous === index) return removed;
        const target = previous > index ? previous - 1 : previous;
        return after.get(coordinate) === target ? coordinate : target;
    });
}

export function updateHeatmapAxisCategory(dataset: DataRecord, axis: HeatmapAxis, index: number, value: unknown): DataRecord {
    const categories = dataset[axis] as unknown[], oldName = categoryName(categories[index]), next = [...categories];
    next[index] = withHeatmapCategoryValue(categories[index], value);
    const name = categoryName(next[index]);
    const updated = { ...dataset, [axis]: next };
    if (oldName === name) return updated;
    const before = categoryPositions(categories), after = categoryPositions(next);
    return remapPoints(updated, axis, coordinate => {
        if (typeof coordinate !== 'string') return coordinate;
        const target = before.get(coordinate);
        if (target === undefined) return coordinate;
        const candidate = target === index ? name : coordinate;
        return typeof candidate === 'string' && after.get(candidate) === target ? candidate : target;
    });
}
