import type { DataDraftResult } from '@w3d/contracts/schemas';
import { fetchDatabaseColumns, fetchDatabaseTables, fetchFileTables, type AccessDefinition, type AccessParameter, type DbSource, type FileSource } from '../../../api/data-access';
import { draftTables, requireDraftField, requireDraftTable, type DraftTable } from './catalog';
import type { DraftReview } from './Dialog';
import { httpDraftReview, readHttpDraft } from './http';
import type { ImportedApi } from '../models/api-import/openapi';

export function importedAccessFields(imported: ImportedApi) {
    return imported.fields.map(field => ({ name: field.sourceField || field.fieldName, type: field.dataType || 'string', description: field.fieldAlias }));
}

export function importedAccessParameters(imported: ImportedApi): AccessParameter[] {
    return imported.parameters.map(parameter => ({ ...parameter, type: parameter.type || 'STRING' }));
}

export function accessDraftName(model: AccessDefinition, name?: string) {
    return name && !model.accessName.trim() ? { accessName: name.slice(0, 100) } : {};
}

export function accessHttpDraft(model: AccessDefinition, document: string): DraftReview<Partial<AccessDefinition>> {
    const { imported, operation } = readHttpDraft(document, model.httpConfig?.url);
    const { outputStructure: _output, ...blueprintData } = model.blueprintData || {};
    return {
        patch: { ...accessDraftName(model, operation.title), httpConfig: { ...imported.http, sourceId: model.httpConfig?.sourceId, timeoutMs: model.httpConfig?.timeoutMs },
            inputParams: importedAccessParameters(imported), outputFields: importedAccessFields(imported), resultType: 'list', blueprintData },
        summary: ['替换当前请求、参数及输出配置。', ...httpDraftReview(imported)],
        code: JSON.stringify(imported.http, null, 2),
    };
}

export function accessSqlDraft(model: AccessDefinition, result: Extract<DataDraftResult, { kind: 'sql' }>): DraftReview<Partial<AccessDefinition>> {
    const inputParams = result.parameters ?? [];
    const { outputStructure: _output, ...blueprintData } = model.blueprintData || {};
    return { patch: { ...accessDraftName(model, result.name), sqlText: result.sql, inputParams, outputFields: [], blueprintData },
        summary: ['替换 SQL、参数及输出字段配置。', '参数：' + (inputParams.map(parameter => parameter.name).join('、') || '无')], code: result.sql };
}

export function accessTableDraft(model: AccessDefinition, result: Extract<DataDraftResult, { kind: 'table' }>, catalog: DraftTable[] | undefined): DraftReview<Partial<AccessDefinition>> {
    const table = requireDraftTable(catalog, result.table);
    const outputFields = (result.fields ?? []).map(field => ({ name: field.name, type: requireDraftField(table, field.name).type || 'string', alias: field.alias }));
    const { outputStructure: _output, ...blueprintData } = model.blueprintData || {};
    return { patch: { ...accessDraftName(model, result.name), tableName: table.name, ...(model.sourceType === 'file' ? { physicalTableName: table.name } : {}), outputFields, blueprintData },
        summary: ['数据表：' + table.name, '字段：' + (outputFields.map(field => field.alias ? `${field.name} → ${field.alias}` : field.name).join('、') || '全部字段')] };
}

export async function accessDraftTables(model: AccessDefinition, input: string, signal: AbortSignal) {
    const preferred = [model.tableName || model.physicalTableName || ''];
    if (model.sourceType === 'db' && model.dbCode) {
        const tables = await fetchDatabaseTables(model.dbCode, signal);
        return draftTables(tables, preferred, input, async table => (await fetchDatabaseColumns(model.dbCode!, table, signal))
            .map(column => ({ name: column.name, type: column.type })));
    }
    if (model.sourceType === 'file' && model.fileSourceId) {
        const tables = await fetchFileTables(model.fileSourceId, signal);
        const byName = new Map(tables.map(table => [table.tableName, table]));
        const requested = tables.filter(table => input.includes(table.sheetName)).map(table => table.tableName);
        return draftTables([...byName.keys()], [...requested, ...preferred], input, async table => (byName.get(table)?.columns || [])
            .map(column => ({ name: column.dbColumnName, type: column.dataType })));
    }
    return [];
}

export function pipelineConnections(databases: DbSource[], files: FileSource[]) {
    return [
        ...databases.filter(item => item.status === 1).map(item => ({ name: item.dbName, type: 'db' as const, key: item.dbCode })),
        ...files.filter(item => item.status === 1).map(item => ({ name: item.sourceName, type: 'file' as const, key: item.id })),
    ].filter((item, _index, list) => list.filter(candidate => candidate.name === item.name).length === 1);
}
