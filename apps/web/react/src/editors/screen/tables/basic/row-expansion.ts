import { record, type DataRecord } from '@w3d/screen-core';
import { chartTableRowExpansionActionSchema } from '@w3d/contracts/schemas';
import type { tableData } from '../model';

export function basicRowExpansionCommand(input: unknown) {
    const result = chartTableRowExpansionActionSchema.safeParse(input);
    if (!result.success) throw Error('表格展开行操作参数无效');
    return result.data;
}

export function basicRowExpansion(value: unknown): string[] | null {
    const config = record(value), fields = config.fields;
    return config.mode === 'fields' && Array.isArray(fields) && fields.length > 0 && fields.length <= 32 && fields.every(field => typeof field === 'string' && field.trim()) && new Set(fields).size === fields.length ? fields : null;
}

export function patchBasicRowExpansion(option: DataRecord, mode: 'source' | 'fields', fields: string[]) {
    option.rowExpansion = { ...record(option.rowExpansion), mode, ...(mode === 'fields' ? { fields } : {}) };
}

export function withBasicAutoExpansion(data: ReturnType<typeof tableData>, option: DataRecord): ReturnType<typeof tableData> {
    if (!basicRowExpansion(option.rowExpansion) || data.dimensionMetadata.some(column => column.type === 'expand')) return data;
    const used = new Set([...data.columns.map(column => column.key), ...Object.keys(record(option.columnLayout)), ...Object.keys(record(option.columnTitles)), ...Object.keys(record(option.columnPresentation)), ...Object.keys(record(option.columnMigratedRender))]);
    let key = '__w3d_auto_expand__', suffix = 1;
    while (used.has(key)) key = '__w3d_auto_expand__' + suffix++;
    return { ...data, columns: [{ key, title: '', width: 40, align: 'center', textColor: '#ffffff', fontSize: 14, ellipsis: false }, ...data.columns], dimensionMetadata: [{ type: 'expand' }, ...data.dimensionMetadata], cells: data.cells.map(row => [undefined, ...row]) };
}
