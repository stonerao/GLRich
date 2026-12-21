import { datasetRows, record, type DataRecord } from '@w3d/screen-core';
import { modelColumnAliases, resolveSourceColumn } from '../../data/model/columns';

export function videoRecordFields(dataset: unknown, mapping: DataRecord, modelSource: boolean, request: unknown, response: unknown) {
    const shape = datasetRows(dataset, modelSource), source = Array.isArray(dataset) ? dataset : record(dataset).source;
    const arrayRows = Array.isArray(source) && source.some(Array.isArray);
    const columns = [...new Set([...shape.dimensions, ...shape.rows.flatMap(row => Object.keys(row))])];
    const aliases = modelSource ? modelColumnAliases(request, response) : [];
    const fields: DataRecord = {}, errors: Record<string, string> = {};
    for (const [name, value] of Object.entries(mapping)) {
        if (typeof value !== 'string' || !value) { fields[name] = value; if (name === 'channel') errors[name] = '请配置视频通道引用字段'; continue; }
        const resolved = modelSource ? resolveSourceColumn(value, columns, aliases, true) : { column: value, ambiguous: false };
        const field = resolved.column || value;
        fields[name] = field;
        if (resolved.ambiguous) errors[name] = '字段别名与原字段存在歧义，请调整模型映射';
        else if (arrayRows && !shape.dimensions.includes(field)) errors[name] = '字段不在来源维度中，请调整字段映射';
        else if (name === 'channel' && shape.rows.length && !columns.includes(field)) errors[name] = '通道字段不在来源数据中，请调整字段映射';
    }
    return { ...shape, fields, errors };
}
