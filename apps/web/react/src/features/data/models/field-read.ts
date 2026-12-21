import type { ModelField, TableField } from '../../../api/models';
import { mergeSqlColumns, sourceKey, type ModelDraft } from './draft';

export type FieldRead = {
    key: string;
    fieldsBefore: string;
} & ({ kind: 'sql'; columns: TableField[] } | { kind: 'api'; names: string[] });

export function fieldReadKey(model: ModelDraft, kind: FieldRead['kind']) {
    return JSON.stringify([model.id, model.modelType, sourceKey(model), model.sqlParameters,
        kind === 'sql' ? model.sqlStatement ?? model.sqlContent : model.modelConfig]);
}

export function apiSampleFields(sample: string, responsePath: string) {
    let payload: unknown;
    try { payload = JSON.parse(sample); } catch { throw Error('响应内容需要是有效的 JSON'); }
    const parts = responsePath.trim().replace(/^\$\.?/, '').replace(/\[\]/g, '').replace(/\[(\d+)\]/g, '.$1').split('.').filter(Boolean);
    const value = parts.reduce<unknown>((current, key) =>
        current && typeof current === 'object' && Object.hasOwn(current, key) ?
            (current as Record<string, unknown>)[key] : undefined, payload);
    const row = Array.isArray(value) ? value.find(item => item !== null && item !== undefined) : value;
    if (row === null || row === undefined) throw Error('当前数据路径没有可生成字段的记录');
    const fields = typeof row === 'object' && !Array.isArray(row) ? Object.keys(row) : ['value'];
    if (!fields.length) throw Error('当前数据路径没有可生成的字段');
    return fields;
}

export function applyFieldRead(model: ModelDraft, result: FieldRead) {
    if (model.editable === false || fieldReadKey(model, result.kind) !== result.key) return { model, error: '模型来源或查询已变化，旧字段结果未应用。' };
    if (JSON.stringify(model.fields) !== result.fieldsBefore) return { model, error: '字段在读取期间已修改，旧结果未应用；请重新读取。' };
    if (result.kind === 'sql') return { model: { ...model, fields: mergeSqlColumns(result.columns, model.fields) }, message: `已解析 ${result.columns.length} 个字段，已有显示配置按来源字段保留。` };
    const used = new Set(model.fields.map(field => field.fieldName)), added: ModelField[] = [];
    for (const name of result.names) {
        if (used.has(name)) continue;
        used.add(name);
        added.push({ fieldName: name, sourceField: name, fieldType: 'DIMENSION', aggregationType: 'NONE', visible: 1, sortOrder: model.fields.length + added.length });
    }
    return { model: added.length ? { ...model, fields: [...model.fields, ...added] } : model, message: `已读取响应字段，新增 ${added.length} 个字段。` };
}
