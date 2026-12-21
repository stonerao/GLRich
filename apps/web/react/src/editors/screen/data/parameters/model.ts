import type { DataRecord } from '@w3d/screen-core';

export interface RequestParameter { key: string; value: unknown }

export function parameterError(row: RequestParameter) {
    if (row.key === '' && row.value !== '') return '请填写名称';
    if (row.key !== '' && row.value === '') return '请填写值';
    return '';
}

export function parameterMap(rows: RequestParameter[]): DataRecord | null {
    return rows.some(row => parameterError(row)) ? null : Object.fromEntries(rows.filter(row => row.key).map(row => [row.key, row.value]));
}
