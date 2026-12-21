import { record, type DataRecord } from '@w3d/screen-core';
import { basicColumnTitle, basicTitleFallback, setBasicColumnTitle } from '../column-titles';

const columnKey = (column: unknown, index: number) => typeof column === 'string' ? column : String(record(column).key ?? record(column).name ?? index);
const isGroup = (column: unknown) => Array.isArray(record(column).children) && (record(column).children as unknown[]).length > 0;
const settingsTitle = (column: unknown, index: number) => {
    const value = typeof column === 'string' ? column : record(column).title;
    return basicTitleFallback(value, typeof value === 'function' ? isGroup(column) ? '动态表头' : columnKey(column, index) : '');
};

export function legacyHeader(option: DataRecord) {
    const dimensions = record(option.dataset).dimensions;
    return Array.isArray(dimensions) ? dimensions.map((column, index) => { const title = settingsTitle(column, index); return isGroup(column) ? title : basicColumnTitle(columnKey(column, index), title, option.columnTitles); }).join(',') : '';
}

export function setLegacyHeader(option: DataRecord, value: string) {
    const dataset = record(option.dataset);
    if (!Array.isArray(dataset.dimensions)) return;
    const dimensions = [...dataset.dimensions];
    value.split(',').slice(0, dimensions.length).forEach((title, index) => {
        const column = dimensions[index], key = columnKey(column, index);
        const original = settingsTitle(column, index), current = isGroup(column) ? original : basicColumnTitle(key, original, option.columnTitles);
        if (typeof record(column).title === 'function' && title === current) return;
        dimensions[index] = typeof column === 'string' ? { key: column, title } : { ...record(column), title };
        if (!isGroup(column) && title !== current) setBasicColumnTitle(option, key, null);
    });
    option.dataset = { ...dataset, dimensions };
}
