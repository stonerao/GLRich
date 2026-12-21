import { record, type DataRecord } from '@w3d/screen-core';
import { legacyFieldValue } from '@w3d/screen-core/data';
import { orderRecords } from '../../charts/analysis/records/model';

export type ColumnSortOrder = 'ascend' | 'descend';
export interface ColumnSort { key: string; order: ColumnSortOrder }
type Column = { key: string };

const order = (value: unknown): value is ColumnSortOrder => value === 'ascend' || value === 'descend';
const priority = (dimension: DataRecord) => typeof record(dimension.sorter).multiple === 'number' ? record(dimension.sorter).multiple as number : null;

export function initialColumnSort(columns: Column[], dimensions: DataRecord[]): ColumnSort[] {
    return columns.flatMap((column, index) => dimensions[index].sorter !== undefined && order(dimensions[index].defaultSortOrder) ? [{ key: column.key, order: dimensions[index].defaultSortOrder }] : []);
}

export function activeColumnSort(columns: Column[], dimensions: DataRecord[], state: ColumnSort[]): ColumnSort[] {
    const controlled = columns.flatMap((column, index) => {
        const dimension = dimensions[index];
        return dimension.sorter !== undefined && dimension.sorter !== false && (order(dimension.sortOrder) || dimension.sortOrder === false) ? [{ key: column.key, order: dimension.sortOrder }] : [];
    });
    return controlled.length ? controlled.filter((item): item is ColumnSort => order(item.order)) : state.filter(item => columns.some((column, index) => column.key === item.key && dimensions[index].sorter !== false));
}

export function nextColumnSort(columns: Column[], dimensions: DataRecord[], active: ColumnSort[], key: string): ColumnSort[] {
    const index = columns.findIndex(column => column.key === key), dimension = dimensions[index], current = active.find(item => item.key === key)?.order;
    if (dimension.sorter === false) return active;
    if (dimension.sorter === undefined) return [{ key, order: current === 'ascend' ? 'descend' : 'ascend' }];
    const next = current === 'descend' ? 'ascend' : current === 'ascend' ? false : 'descend';
    if (priority(dimension) === null) return next ? [{ key, order: next }] : [];
    const retained = active.filter(item => item.key !== key && priority(dimensions[columns.findIndex(column => column.key === item.key)]) !== null);
    return next ? [...retained, { key, order: next }] : retained;
}

function defaultCompare(key: string, left: DataRecord, right: DataRecord) {
    const a = legacyFieldValue(left, key), b = legacyFieldValue(right, key);
    if (a == null) return b == null ? 0 : -1;
    if (b == null) return 1;
    if (typeof a === 'number' && typeof b === 'number') return a - b;
    if (typeof a === 'string' && typeof b === 'string') return a.localeCompare(b);
    return 0;
}

export function sortColumnRows(rows: DataRecord[], columns: Column[], dimensions: DataRecord[], active: ColumnSort[], original: (row: DataRecord) => DataRecord): DataRecord[] {
    if (!active.length) return rows;
    const ordered = active.map(item => ({ ...item, dimension: dimensions[columns.findIndex(column => column.key === item.key)] })).sort((a, b) => (priority(b.dimension) ?? 0) - (priority(a.dimension) ?? 0));
    if (ordered.length === 1 && ordered[0].dimension.sorter === undefined) return orderRecords(rows, ordered[0].key, ordered[0].order === 'descend');
    return [...rows].sort((left, right) => {
        for (const item of ordered) {
            const sorter = item.dimension.sorter, compare = typeof sorter === 'function' ? sorter : record(sorter).compare;
            const result = sorter === 'default' || compare === 'default' ? defaultCompare(item.key, left, right) : typeof compare === 'function' ? compare(original(left), original(right)) : 0;
            if (result !== 0) return result * (item.order === 'descend' ? -1 : 1);
        }
        return 0;
    });
}
