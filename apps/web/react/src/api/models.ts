import type { DataRecord } from '@w3d/screen-core';
import type { DataQueryRequest, DataQueryResponse } from '@w3d/screen-core/data';
import { ApiError, requestData } from './client';

export interface ModelSource extends DataRecord { id: string; datasourceId: string; datasourceName: string; sourceType: string; datasourceType: string; databaseName?: string; status: number; shared?: boolean }
export interface ModelField extends DataRecord {
    fieldName: string; fieldAlias?: string; fieldType?: string; dataType?: string; sourceTable?: string; sourceField?: string;
    isCalculated?: number | boolean; calculationExpression?: string; aggregationType?: string; visible?: number | boolean; sortOrder?: number; sortDirection?: string;
}
export interface TableField extends ModelField { fieldComment?: string; nullable?: boolean; primaryKey?: boolean }
export interface ModelParameter extends DataRecord { name: string; type?: string; defaultValue?: unknown; required?: boolean; description?: string }
export interface ModelRelation extends DataRecord { dimensionTable: string; factTable?: string; sourceTable?: string; factTableField?: string; dimensionTableField?: string; joinType?: string }
export interface DataModel extends DataRecord {
    id?: string; modelName: string; modelCode?: string; modelType: 'DETAIL' | 'AGGREGATION' | 'SQL' | 'API'; datasourceId: string; sourceType?: string; datasourceType?: string; databaseName?: string;
    groupId?: string | null; groupName?: string; description?: string; status?: number; version?: number; ownerId?: string; editable?: boolean;
    sqlContent?: string; sqlStatement?: string; sqlParameters?: string | ModelParameter[]; modelConfig?: string | DataRecord; fields?: ModelField[];
    factTable?: string; dimensionTables?: string | ModelRelation[]; tableRelations?: ModelRelation[]; shareType?: string; sharedUserIds?: string[]; enableCache?: number; cacheDuration?: number;
    updateTime?: string; createTime?: string;
}
export interface SavedModel extends DataModel { id: string; editable: boolean; categoryId?: string | null }
export interface ModelGroup extends DataRecord { id: string; groupName: string; datasourceId: string; description?: string; sortOrder: number; modelCount?: number; ownerId?: string }
export interface ModelPage { current: number; size: number; total: number; records: SavedModel[] }
export interface ModelOption { code: string; description: string }
export const modelKinds: ModelOption[] = [{ code: 'DETAIL', description: '明细模型' }, { code: 'AGGREGATION', description: '统计模型' }, { code: 'SQL', description: 'SQL 模型' }, { code: 'API', description: 'API 模型' }];
export const aggregateKinds = ['NONE', 'SUM', 'AVG', 'COUNT', 'COUNT_DISTINCT', 'MAX', 'MIN'];
export const sourceParams = (model: Pick<DataModel, 'datasourceId' | 'sourceType' | 'datasourceType' | 'databaseName'>) => ({ datasourceId: model.datasourceId, sourceType: model.sourceType, datasourceType: model.datasourceType, databaseName: model.databaseName });
export const fetchModelSources = (signal?: AbortSignal) => requestData<ModelSource[]>('/datamodel/sources', { signal });
export const fetchModelDatabases = (model: DataModel, signal?: AbortSignal) => requestData<{ databases: string[] | null }>('/datamodel/availableDatabases', { params: sourceParams(model), signal });
export const fetchModelSchemas = (model: DataModel, signal?: AbortSignal) => requestData<{ schemas: string[] | null }>('/datamodel/availableSchemas', { params: sourceParams(model), signal });
export const fetchModels = (params: DataRecord, signal?: AbortSignal) => requestData<ModelPage>('/datamodel/list', { params, signal });
export const fetchModel = (id: string, signal?: AbortSignal) => requestData<SavedModel>('/datamodel/detail', { params: { id }, signal });
export const saveModel = async (model: DataModel, draftId?: string): Promise<{ id: string; model: SavedModel | null }> => {
    if (model.id) {
        const saved = await requestData<SavedModel>('/datamodel/update', { method: 'post', data: model });
        if (saved?.id !== model.id) throw new ApiError('无法确认保存结果，请重新读取模型', 0);
        return { id: saved.id, model: saved };
    }
    const id = await requestData<string>('/datamodel/create', {
        method: 'post', data: draftId ? { ...model, id: draftId } : model
    });
    if (typeof id !== 'string' || !id || (draftId && id !== draftId)) {
        throw new ApiError('无法确认模型创建回执', 0);
    }
    return { id, model: null };
};
export const deleteModel = (id: string) => requestData('/datamodel/delete', { method: 'post', params: { id } });
export const fetchModelGroups = (datasourceId: string, signal?: AbortSignal) => requestData<ModelGroup[]>('/modelGroup/listByDatasource', { params: { datasourceId }, signal });
export const fetchModelTables = (model: DataModel, signal?: AbortSignal, schema?: string) => requestData<string[]>('/datamodel/availableTables', { params: { ...sourceParams(model), qualified: true, ...(schema ? { schema } : {}) }, signal });
export const fetchModelTableOptions = (model: DataModel, signal?: AbortSignal, schema?: string) => requestData<Array<{ value: string; label: string }>>('/datamodel/availableTables', { params: { ...sourceParams(model), qualified: true, includeLabels: true, ...(schema ? { schema } : {}) }, signal });
export const fetchModelTableFields = (model: DataModel, tableName: string, signal?: AbortSignal) => requestData<TableField[]>('/datamodel/tableFields', { params: { ...sourceParams(model), tableName }, signal });
export const parseModelSql = (model: DataModel, parameters: DataRecord, signal?: AbortSignal) => requestData<TableField[]>('/datamodel/parseSqlFields', { method: 'post', data: { ...sourceParams(model), sql: model.sqlStatement ?? model.sqlContent, parameters }, signal });
export const validateModelSql = (model: DataModel, parameters: DataRecord, signal?: AbortSignal) => requestData<boolean>('/datamodel/validateSql', { method: 'post', data: { ...sourceParams(model), sql: model.sqlStatement ?? model.sqlContent, parameters }, signal });
export const previewModel = (model: DataModel, parameters: DataRecord, limit: number, signal?: AbortSignal) => requestData<DataQueryResponse>('/datamodel/preview/graphical', { method: 'post', data: { ...model, parameters, limit }, signal });
export const previewApiResponse = (model: DataModel, parameters: DataRecord, signal?: AbortSignal) =>
    requestData<{ response: unknown }>('/datamodel/preview/api-response', { method: 'post', data: { ...model, parameters }, signal });
export const previewSavedModel = (modelId: string, parameters: DataRecord, limit: number, filterCondition: string, signal?: AbortSignal) =>
    requestData<DataQueryResponse>('/datamodel/preview', { method: 'post', data: { modelId, parameters, limit, filterCondition }, signal });
export const queryModel = (id: string, input: Omit<DataQueryRequest, 'modelId'>, signal?: AbortSignal) => requestData<DataQueryResponse>('/data-query/query/' + encodeURIComponent(id), { method: 'post', data: input, signal });
