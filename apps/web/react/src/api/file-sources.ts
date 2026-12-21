import axios from 'axios';
import type { DataRecord } from '@w3d/screen-core';
import type { FileColumn, FileSource, FileTable, ParsedSheet, UploadedFile } from './data-access';
import { readToken, requestData } from './client';

export interface FileVersion extends DataRecord { id: string; sourceId: string; versionNumber: number; operationType: string; fileName: string; fileSize: number; rowsAffected: number; rowsBefore: number | null; rowsAfter: number | null; rowsDuplicated: number | null; durationMs: number | null; operator: string | null; operationStatus: string; errorMessage?: string; createdAt: string; backupAvailable: boolean }
export interface FileUpdateInput extends UploadedFile { expectedVersion: number; updateMode: 'REPLACE' | 'APPEND'; hasHeader: boolean; encoding: string; delimiter: string; backupBeforeUpdate: boolean; autoAdaptSchema: boolean; sheets: (Pick<ParsedSheet, 'originalName' | 'sheetIndex' | 'hasHeader' | 'columns'> & { tableName: string; dropColumns: string[]; changeColumnTypes: string[] })[] }
export interface FileUpdatePlan { sourceId: string; expectedVersion: number; updateMode: string; backupBeforeUpdate: boolean; sheets: { tableName: string; sheetName: string; incomingSheet: string; rowsBefore: number; inputRows: number; primaryKey: string; addedFields: string[]; removedFields: string[]; typeChanges: { name: string; before: string; after: string }[]; clearsPrimaryKey: boolean; unmappedFields: string[]; columns: FileColumn[] }[] }
export interface FileUpdateReceipt { source: FileSource; tables: FileTable[]; sourceId: string; versionNumber: number; operationType: string; rowsBefore: number; rowsAdded: number; rowsAfter: number; rowsDuplicated: number; durationMs: number }
export interface FileDependencies { accesses: number; models: number; folders: number }
const fileUrl = (id: string) => '/data-access/file-source/' + encodeURIComponent(id);
export const fetchFileSource = (id: string, signal?: AbortSignal) => requestData<FileSource>(fileUrl(id), { signal });
export const updateFileSource = (id: string, data: Partial<Pick<FileSource, 'sourceName' | 'remark' | 'status'>>) => requestData<FileSource>(fileUrl(id), { method: 'put', data });
export const fetchFileVersions = (id: string, signal?: AbortSignal) => requestData<FileVersion[]>(fileUrl(id) + '/versions', { signal });
export const fetchFileDependencies = (id: string, signal?: AbortSignal) => requestData<FileDependencies>(fileUrl(id) + '/dependencies', { signal });
export const previewFileUpdate = (id: string, input: FileUpdateInput) => requestData<FileUpdatePlan>(fileUrl(id) + '/update-plan', { method: 'post', data: input, timeout: 600000 });
export const applyFileUpdate = (id: string, input: FileUpdateInput) => requestData<FileUpdateReceipt>(fileUrl(id) + '/update', { method: 'post', data: input, timeout: 600000 });
export const removeFileSource = (id: string, expectedVersion: number) => requestData<{ deleted: boolean; sourceId: string }>(fileUrl(id), { method: 'delete', data: { expectedVersion } });
export async function downloadFileSource(source: FileSource, version?: number) {
    const token = readToken(), response = await axios.get<Blob>('/api' + fileUrl(source.id) + '/export', { params: { version }, headers: token ? { Authorization: 'Bearer ' + token } : {}, responseType: 'blob', timeout: 600000 });
    if (readToken() !== token) throw Error('登录身份已变化，请重新打开文件来源');
    const url = URL.createObjectURL(response.data), anchor = document.createElement('a'); anchor.href = url; anchor.download = source.sourceName + (version === undefined ? '' : '-v' + version) + '.xlsx'; anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
