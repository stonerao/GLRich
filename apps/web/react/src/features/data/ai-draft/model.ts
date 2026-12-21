import type { DataDraftResult } from '@w3d/contracts/schemas';
import { fetchModelTableFields, type ModelField, type ModelRelation } from '../../../api/models';
import { fieldFromColumn, type ModelDraft } from '../models/draft';
import { draftTables, requireDraftField, requireDraftTable, type DraftTable } from './catalog';
import type { DraftReview } from './Dialog';

export function modelDraftTables(model: ModelDraft, tables: string[], preferred: string[], input: string, signal: AbortSignal) {
    return draftTables(tables, preferred, input, async table => (await fetchModelTableFields(model, table, signal))
        .map(field => ({ name: field.fieldName, type: field.dataType })));
}

export function modelSqlDraft(model: ModelDraft, result: Extract<DataDraftResult, { kind: 'sql' }>): DraftReview<Partial<ModelDraft>> {
    const sqlParameters = result.parameters ?? [];
    return {
        patch: { modelName: model.modelName || result.name?.slice(0, 100) || '', sqlStatement: result.sql, sqlContent: result.sql, sqlParameters, fields: [] },
        summary: ['替换当前 SQL 和参数，应用后可读取新查询的字段。', '参数：' + (sqlParameters.map(parameter => parameter.name).join('、') || '无')],
        code: result.sql,
    };
}

export function modelGraphDraft(model: ModelDraft, result: Extract<DataDraftResult, { kind: 'graph' }>, catalog: DraftTable[] | undefined): DraftReview<Partial<ModelDraft>> {
    const factTable = requireDraftTable(catalog, result.table), joined = new Map([[factTable.name, factTable]]);
    const dimensionTables: ModelRelation[] = (result.relations || []).map(relation => {
        const from = joined.get(relation.from), to = requireDraftTable(catalog, relation.to);
        if (!from || joined.has(to.name)) throw Error('请指定从已加入的表到新表的关联：「' + relation.from + ' → ' + relation.to + '」。');
        requireDraftField(from, relation.left);
        requireDraftField(to, relation.right);
        joined.set(to.name, to);
        return { factTable: from.name, dimensionTable: to.name, factTableField: relation.left, dimensionTableField: relation.right, joinType: relation.join };
    });
    const picks = result.fields ?? factTable.fields.map(field => ({ name: field.name, alias: undefined, aggregation: undefined, table: factTable.name }));
    const fields: ModelField[] = [];
    for (const pick of picks) {
        const table = joined.get(pick.table || factTable.name);
        if (!table) throw Error('字段「' + pick.name + '」所在的表未加入模型。');
        const column = requireDraftField(table, pick.name);
        const field = fieldFromColumn({ fieldName: column.name, dataType: column.type, fieldAlias: pick.alias }, table.name, fields);
        const aggregationType = model.modelType === 'AGGREGATION' ? pick.aggregation ?? 'NONE' : 'NONE';
        fields.push({ ...field, fieldType: aggregationType === 'NONE' ? 'DIMENSION' : 'MEASURE', aggregationType });
    }
    return {
        patch: { modelName: model.modelName || result.name?.slice(0, 100) || '', factTable: factTable.name, dimensionTables, tableRelations: dimensionTables, fields,
            modelConfig: { ...model.modelConfig, factTable: factTable.name, dimensionTables, tableRelations: dimensionTables, fields, reactLayout: {} } },
        summary: ['替换当前事实表、关联和字段配置。', '事实表：' + factTable.name,
            ...dimensionTables.map(item => `${item.joinType} · ${item.factTable}.${item.factTableField} = ${item.dimensionTable}.${item.dimensionTableField}`),
            '字段：' + (fields.map(field => field.fieldAlias || field.fieldName).join('、') || '无')],
    };
}
