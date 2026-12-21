import { record } from '@w3d/screen-core';

export interface ModelColumnAlias { field: string; alias: string }
export type SourceColumnOrigin = 'model-field' | 'column';

export function modelColumnAliases(request: unknown, response?: unknown): ModelColumnAlias[] {
    const source = record(request);
    if (Number(source.requestDataType) !== 3) return [];
    const config = record(source.dataModelConfig), result: ModelColumnAlias[] = [], seen = new Set<string>();
    const add = (field: unknown, alias: unknown) => {
        if (typeof field !== 'string' || !field || typeof alias !== 'string' || !alias || field === alias) return;
        const key = JSON.stringify([field, alias]); if (!seen.has(key)) { seen.add(key); result.push({ field, alias }); }
    };
    for (const map of [record(config.fieldAliasMap), record(config.selectFieldsAlias)]) for (const [field, alias] of Object.entries(map)) add(field, alias);
    const mapping = record(config.fieldMapping);
    for (const item of [...Array.isArray(mapping.dimensions) ? mapping.dimensions : [], ...Array.isArray(mapping.metrics) ? mapping.metrics : [], mapping.series]) add(record(item).field, record(item).alias);
    const outer = record(response), body = Object.hasOwn(outer, 'data') ? record(outer.data) : outer;
    for (const [alias, item] of Object.entries(record(body.fieldMetadata))) { add(record(item).originalField, alias); add(record(item).originalField, record(item).alias); }
    if (Array.isArray(body.columns)) for (const item of body.columns) { const column = record(item); add(column.field, column.alias); add(column.field, column.rowKey); }
    return result;
}

export function resolveSourceColumn(sourceCol: string, columns: string[], aliases: ModelColumnAlias[], canonical = false, origin?: SourceColumnOrigin) {
    if (canonical && origin === 'model-field') return { column: columns.includes(sourceCol) ? sourceCol : '', ambiguous: false };
    // 历史绑定可能保存的是展示别名，也可能是同名原字段；两者冲突时不能猜。
    if (canonical && columns.includes(sourceCol) && aliases.some(({ field, alias }) => alias === sourceCol && field !== sourceCol && columns.includes(field))) return { column: '', ambiguous: true };
    if (columns.includes(sourceCol)) return { column: sourceCol, ambiguous: false };
    const fields = new Set(aliases.filter(({ field, alias }) => sourceCol === field || sourceCol === alias).map(({ field }) => field));
    const matches = new Set(aliases.flatMap(({ field, alias }) => fields.has(field) ? [field, alias].filter(column => columns.includes(column)) : []));
    return { column: matches.size === 1 ? [...matches][0] : '', ambiguous: matches.size > 1 };
}
