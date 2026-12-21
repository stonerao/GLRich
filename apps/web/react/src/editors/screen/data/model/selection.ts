import { record, type DataRecord } from '@w3d/screen-core';
import type { ModelSource, SavedModel } from '../../../../api/models';

export function modelArray(value: unknown): DataRecord[] {
    if (typeof value === 'string') { try { return modelArray(JSON.parse(value)); } catch { return []; } }
    return Array.isArray(value) ? value.map(record) : [];
}
export function modelSourceType(source: ModelSource) {
    if (source.sourceType === 'file' || source.datasourceType === 'FILE') return 'FILE';
    if (source.sourceType === 'access' || source.sourceType === 'api' || source.datasourceType === 'API') return 'API';
    return 'DATABASE';
}
export const modelSourceTypes = [{ value: 'ALL', label: '全部来源' }, { value: 'DATABASE', label: '数据库数据源' }, { value: 'API', label: 'API 数据源' }, { value: 'FILE', label: '文件数据源' }];

export function clearDataModel(config: DataRecord) {
    const next = { ...config };
    for (const key of ['modelId', 'modelName', 'modelType', 'datasourceId', 'datasourceType', 'sourceType', 'databaseName', 'groupId', 'groupName', 'parameters', 'sqlParameterOptions', 'encodeMapping', 'fieldMapping', 'selectFields', 'analysisSelectFields', 'fieldAliasMap', 'selectFieldsAlias', 'filters', 'orderBy', 'pagination', 'completeResult', 'groupBy', 'aggregations', 'parameterBindings', 'dynamicParams', 'refreshTimestamp', 'useCache']) delete next[key];
    return next;
}
export function selectDataModel(config: DataRecord, model: SavedModel) {
    if (model.id === config.modelId) return config;
    const parameters = modelArray(model.sqlParameters ?? model.apiParams);
    const retained = Object.fromEntries(['pagination', 'completeResult', 'useCache', 'dynamicParams', 'refreshTimestamp'].filter(key => Object.hasOwn(config, key)).map(key => [key, config[key]]));
    return { ...clearDataModel(config), ...retained, modelId: model.id, modelName: model.modelName, modelType: model.modelType,
        datasourceId: model.datasourceId, datasourceType: model.datasourceType, sourceType: model.sourceType, databaseName: model.databaseName, groupId: model.groupId, groupName: model.groupName,
        parameters: Object.fromEntries(parameters.map(parameter => [String(parameter.name), structuredClone(parameter.defaultValue ?? parameter.value ?? null)])), sqlParameterOptions: structuredClone(parameters), encodeMapping: {} };
}
