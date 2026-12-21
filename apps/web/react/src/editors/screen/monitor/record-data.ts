import { datasetRows, record, type DataRecord } from '@w3d/screen-core';

export type RecordChange = { type: 'replace'; index: number; row: DataRecord } | { type: 'remove'; index: number } | { type: 'append'; row: DataRecord };

export function changeRecordDataset(dataset: unknown, modelSource: boolean, change: RecordChange): unknown {
    const input = Array.isArray(dataset) ? dataset : record(dataset).source;
    const source = Array.isArray(input) ? [...input] : [], shape = datasetRows(dataset, modelSource);
    const index = change.type === 'append' ? -1 : shape.sourceIndices[change.index];
    if (change.type !== 'append' && index === undefined) throw Error('数据记录已变化，请重新选择');
    if (change.type === 'remove') source.splice(index, 1);
    else {
        const original = change.type === 'append' ? source.slice(shape.headerCount).find(Array.isArray) || (shape.headerCount && Array.isArray(source[0]) ? source[0] : null) : source[index];
        let next: unknown = change.row;
        if (Array.isArray(original)) {
            if (new Set(shape.dimensions).size !== shape.dimensions.length) throw Error('数据维度名称重复，请先调整字段映射');
            const missing = Object.keys(change.row).filter(field => !shape.dimensions.includes(field));
            if (missing.length) throw Error(`字段不在数据维度中：${missing.join('、')}`);
            const values = change.type === 'append' ? [] : [...original];
            shape.dimensions.forEach((field, column) => { if (column < values.length || change.row[field] !== undefined) values[column] = change.row[field]; });
            next = values;
        }
        if (change.type === 'append') source.push(next); else source[index] = next;
    }
    return Array.isArray(dataset) ? source : { ...record(dataset), source };
}
