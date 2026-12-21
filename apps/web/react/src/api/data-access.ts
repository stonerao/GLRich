import type { SourceType, AccessDefinition } from '@w3d/agent-react/api/access';
export type * from '@w3d/agent-react/api/access';
import type { DataRecord } from '@w3d/screen-core';
import type { DataBlueprintOutputCatalog } from '@w3d/contracts/schemas';
import { requestData, requestEnvelope } from './client';
import type { DatasetDraft } from './access-dataset';

export interface DbSource extends DataRecord { id: string; ownerId: string | null; dbCode: string; dbName: string; dbType: string; host: string; port: number; username: string; passwordConfigured: boolean; database: string; remark?: string; status: number; updatedAt?: string }
export interface DbDefinition { dbCode?: string; dbName: string; dbType: string; host: string; port: number; username: string; password?: string; database: string; remark?: string; status?: number }
export interface SourceColumn extends DataRecord { name: string; type: string; nullable: boolean; key: string; defaultValue: unknown; comment: string }
export interface FileSource extends DataRecord { id: string; ownerId: string | null; sourceName: string; fileName: string; filePath: string; fileSize: number; fileType: string; sheetCount: number; rowCount: number; currentVersion: number; status: number; remark?: string; updatedAt?: string }
export interface FileColumn extends DataRecord { columnIndex: number; dbColumnName: string; originalColumnName: string; columnAlias?: string; dataType: string; maxLength?: number; precision?: number; scale?: number; isPrimaryKey?: boolean }
export interface ParsedSheet extends DataRecord { originalName: string; sheetIndex: number; hasHeader: boolean; totalRows: number; totalColumns: number; columns: FileColumn[]; previewData: unknown[][]; primaryKey?: string }
export interface FileTable extends DataRecord { id: string; sourceId: string; tableName: string; sheetName: string; sheetIndex: number; rowCount: number; columnCount: number; columns: FileColumn[] }
export interface UploadedFile { fileId: string; fileName: string; filePath: string; fileSize: number; fileType: string }
export interface ParsedFile { totalRows: number; totalColumns: number; sheetCount: number; sheets: ParsedSheet[] }
export interface FileParseOptions { hasHeader: boolean; encoding: string; delimiter: string }
export interface AccessScope { sourceType: SourceType; dbCode?: string; fileSourceId?: string; httpSourceId?: string }
export interface AccessResult { data: unknown; rawData?: unknown; previewResponse?: unknown; total?: number; debug?: DataRecord }
export interface TransferPreview { dryRun: boolean; summary: { create: number; overwrite: number; skip: number; invalid: number }; rows: { accessCode: string; accessName: string; action: 'create' | 'overwrite' | 'skip' | 'invalid'; reason: string }[] }
export const databaseTypes = [
    ['mysql', 'MySQL', 3306], ['postgresql', 'PostgreSQL', 5432], ['mssql', 'SQL Server', 1433], ['dm', '达梦', 5236],
    ['kingbase', '人大金仓', 54321], ['gbase', '南大通用', 5258], ['oscar', '神通', 2003], ['xugu', '虚谷', 5138]
] as const;
const root = '/data-access', encoded = encodeURIComponent;
export const fetchDatabases = (signal?: AbortSignal) => requestData<DbSource[]>(root + '/db-source', { signal });
export const fetchDatabase = (id: string, signal?: AbortSignal) => requestData<DbSource>(root + '/db-source/' + encoded(id), { signal });
export const saveDatabase = (definition: DbDefinition, id?: string) => requestData<DbSource>(root + '/db-source' + (id ? '/' + encoded(id) : ''), { method: id ? 'put' : 'post', data: definition });
export const deleteDatabase = (id: string) => requestData(root + '/db-source/' + encoded(id), { method: 'delete' });
export const testDatabase = (definition: DbDefinition, id?: string) => requestData<{ success: boolean; message: string }>(root + '/db-source/' + (id ? encoded(id) + '/' : '') + 'test-connection', { method: 'post', data: definition });
export const testSavedDatabase = (id: string) => requestData<{ success: boolean; message: string }>(root + '/db-source/' + encoded(id) + '/test-connection', { method: 'post', data: {} });
export const fetchDatabaseTables = (code: string, signal?: AbortSignal) => requestData<string[]>(root + '/db-source/tables/' + encoded(code), { signal });
export const fetchDatabaseColumns = (code: string, table: string, signal?: AbortSignal) => requestData<SourceColumn[]>(root + '/db-source/columns/' + encoded(code) + '/' + encoded(table), { signal });
export const fetchFiles = (signal?: AbortSignal) => requestData<FileSource[]>(root + '/file-source', { signal });
export const fetchFileTables = (id: string, signal?: AbortSignal) => requestData<FileTable[]>(root + '/file-source/' + encoded(id) + '/tables', { signal });
export const fetchFileColumns = (table: string, signal?: AbortSignal) => requestData<SourceColumn[]>(root + '/file-source/table/' + encoded(table) + '/columns', { signal });
export function uploadSourceFile(file: File, signal?: AbortSignal, onProgress?: (fraction: number) => void) {
    const data = new FormData();
    data.append('file', file);
    return requestData<UploadedFile>(root + '/file-source/upload', {
        method: 'post', data, signal, timeout: 600000,
        onUploadProgress: onProgress ? ({ progress }) => { if (progress !== undefined) onProgress(progress); } : undefined
    });
}
export const parseSourceFile = (file: UploadedFile, options: FileParseOptions, signal?: AbortSignal) => requestData<ParsedFile>(root + '/file-source/parse', { method: 'post', data: { fileId: file.fileId, filePath: file.filePath, ...options }, signal });
export const importSourceFile = (file: UploadedFile, sourceName: string, remark: string, options: FileParseOptions, sheets: ParsedSheet[]) => requestData<{ source: FileSource; tables: FileTable[] }>(root + '/file-source/import', { method: 'post', data: { ...file, sourceName, remark, ...options, sheets }, timeout: 600000 });
export const fetchAccesses = (scope?: AccessScope, signal?: AbortSignal) => requestData<AccessDefinition[]>(root + '/list', { params: scope, signal });
export const fetchAccess = (id: string, signal?: AbortSignal) => requestData<AccessDefinition>(root + '/' + encoded(id), { signal });
export const fetchAccessByCode = (code: string, signal?: AbortSignal) => requestData<AccessDefinition>(root + '/code/' + encoded(code), { signal });
export const fetchAccessBlueprintOutputs = (code: string, accessId?: string, signal?: AbortSignal) =>
    requestData<DataBlueprintOutputCatalog>(root + '/code/' + encoded(code) + '/blueprint-outputs', { params: { accessId }, signal });
export type AccessBlueprintSample = { kind: 'manual' } | { kind: 'ready'; value: unknown };
export const fetchAccessBlueprintSample = (code: string, accessId: string | undefined, params: DataRecord, interactive: boolean, signal: AbortSignal) =>
    requestData<AccessBlueprintSample>(root + '/code/' + encoded(code) + '/blueprint-sample', { method: 'post', data: { accessId, params, interactive }, signal });
export const saveAccessBlueprint = (id: string, baseline: DataRecord, value: DataRecord) =>
    requestData<AccessDefinition>(root + '/' + encoded(id) + '/result-blueprint', { method: 'put', data: { baseline, value } });
export const saveAccess = (definition: AccessDefinition, previous?: AccessDefinition, datasetDraft?: DatasetDraft) => { const { id, ownerId: _owner, categoryId: _category, createdAt: _created, updatedAt: _updated, ...writable } = definition;
    const data = id && previous ? Object.fromEntries(Object.entries(writable).filter(([key, value]) => key !== 'accessCode' && JSON.stringify(value) !== JSON.stringify(previous[key]))) : writable;
    return requestData<AccessDefinition>(root + (id ? '/' + encoded(id) : ''), { method: id ? 'put' : 'post', data: { ...data, ...(datasetDraft ? { datasetDraft } : {}) } }); };
export const deleteAccess = (id: string) => requestData(root + '/' + encoded(id), { method: 'delete' });
// 原生执行接口的 data 是业务结果，不能按兼容接口信封解包，否则会丢掉 total/debug/rawData。
export const executeAccess = async (accessCode: string, params: DataRecord, previewConfig?: AccessDefinition, signal?: AbortSignal) => await requestEnvelope<unknown>(root + '/execute', { method: 'post', data: { accessCode, params, ...(previewConfig ? { previewConfig } : {}) }, signal }) as unknown as AccessResult;
export const exportAccesses = (scope: AccessScope, accessIds: string[], includeDependencies: boolean) =>
    requestData<DataRecord>(root + '/batch/export', { method: 'post', data: { ...scope, accessIds, includeDependencies } });
export const importAccesses = (scope: AccessScope, items: DataRecord[], overwrite: boolean, dryRun: boolean) => requestData<TransferPreview>(root + '/batch/import', { method: 'post', data: { ...scope, items, overwrite, dryRun } });
