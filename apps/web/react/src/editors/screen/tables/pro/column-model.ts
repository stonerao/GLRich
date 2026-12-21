import { record, type DataRecord } from '@w3d/screen-core';

export function renameProColumn(option: DataRecord, index: number, value: string) {
    const columns = Array.isArray(option.columns) ? option.columns : [], column = record(columns[index]), old = String(column.key ?? ''), next = value.trim();
    if (!next) throw Error('字段标识不能为空');
    if (columns.some((item, position) => position !== index && record(item).key === next)) throw Error('字段标识已存在：' + next);
    column.key = next;
    if (!old || old === next) return;
    for (const key of ['rowKeyField', 'entityField', 'statusField']) if (option[key] === old) option[key] = next;
    const filters = record(option.filterFields);
    for (const [key, value] of Object.entries(filters)) if (value === old) filters[key] = next;
}

export function nextProColumnKey(columns: unknown[]) {
    let index = columns.length + 1;
    while (columns.some(item => record(item).key === 'col' + index)) index++;
    return 'col' + index;
}
