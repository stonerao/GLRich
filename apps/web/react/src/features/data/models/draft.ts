import { record, type DataRecord } from '@w3d/screen-core';
import type { DataModel, ModelField, ModelParameter, ModelRelation, ModelSource, TableField } from '../../../api/models';
import { numericType } from '../fieldTypes';

export { numericType } from '../fieldTypes';

export interface ModelDraft extends DataModel { fields: ModelField[]; sqlParameters: ModelParameter[]; dimensionTables: ModelRelation[]; modelConfig: DataRecord }
function json(value: unknown, label: string): unknown {
    if (typeof value !== 'string') return value;
    if (!value.trim()) return undefined;
    try { return JSON.parse(value); } catch { throw Error(label + '不是有效 JSON，请先修复原模型配置'); }
}
export function modelDraft(model: DataModel): ModelDraft {
    const config = record(json(model.modelConfig, '模型配置'));
    return { ...structuredClone(model), factTable: model.factTable || String(config.factTable || ''), modelConfig: config, fields: structuredClone(model.fields ?? (Array.isArray(config.fields) ? config.fields as ModelField[] : [])),
        sqlParameters: json(model.sqlParameters, 'SQL 参数') as ModelParameter[] || [],
        dimensionTables: json(model.dimensionTables, '维度关联') as ModelRelation[] ?? model.tableRelations ?? config.tableRelations as ModelRelation[] ?? config.dimensionTables as ModelRelation[] ?? [] };
}
export const newModel = (type: DataModel['modelType'], source?: ModelSource): ModelDraft => modelDraft({ modelName: '', modelType: type,
    datasourceId: source?.id || '', sourceType: source?.sourceType, datasourceType: source?.datasourceType, databaseName: source?.databaseName,
    status: 1, shareType: 'PRIVATE', enableCache: 0, cacheDuration: 300, sqlStatement: '', groupId: '' });
export const sourceKey = (model: DataModel) => JSON.stringify([model.datasourceId, model.sourceType, model.databaseName]);
export function parameterValues(parameters: ModelParameter[]) { return Object.fromEntries(parameters.filter(parameter => parameter.defaultValue !== undefined).map(parameter => [parameter.name, structuredClone(parameter.defaultValue)])); }
export function fieldFromColumn(column: TableField, table?: string, fields: ModelField[] = []): ModelField {
    let name = column.fieldName;
    if (fields.some(field => field.fieldName === name)) { const prefix = (table || 'field').split('.').pop()! + '_'; name = prefix + name; let index = 2; while (fields.some(field => field.fieldName === name)) name = prefix + column.fieldName + '_' + index++; }
    const metric = numericType(column.dataType) && !column.primaryKey;
    return { ...column, fieldName: name, sourceField: column.fieldName, ...(table ? { sourceTable: table } : {}), fieldAlias: column.fieldAlias || column.fieldComment || '',
        fieldType: metric ? 'MEASURE' : 'DIMENSION', visible: 1, sortOrder: fields.length,
        ...(metric ? { aggregationType: 'SUM' } : {}) };
}
export function mergeSqlColumns(columns: TableField[], previous: ModelField[]): ModelField[] {
    return columns.map((column, index) => ({ ...fieldFromColumn(column), aggregationType: 'NONE', ...previous.find(field => (field.sourceField || field.fieldName) === column.fieldName), sourceField: column.fieldName, sortOrder: index }));
}
