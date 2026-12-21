import { requestData } from './client';

export type TransferStrategy = 'SKIP' | 'RENAME' | 'OVERWRITE';
export type TransferAction = 'create' | 'rename' | 'overwrite' | 'skip';
export interface SourceTransferRow {
    sourceRef: string; dbName: string; dbCode: string; dbType: string; targetCode: string;
    action: TransferAction; groupCount: number;
    models: { name: string; code: string; targetCode: string; action: TransferAction }[];
}
export interface SourceTransferPlan { fingerprint: string; rows: SourceTransferRow[] }
export interface SourceTransferResult {
    rows: SourceTransferRow[];
    imported: { sourceRef: string; id: string; dbCode: string }[];
}
const root = '/data-access/db-source/transfer/';

export const exportDatabaseSources = (ids: string[], includeModels: boolean) =>
    requestData<unknown>(root + 'export', { method: 'post', data: { ids, includeModels } });
export const previewDatabaseSources = (packageData: unknown, strategy: TransferStrategy) =>
    requestData<SourceTransferPlan>(root + 'preview', { method: 'post', data: { package: packageData, strategy } });
export const importDatabaseSources = (packageData: unknown, strategy: TransferStrategy, fingerprint: string,
    credentials: { sourceRef: string; password: string }[]) =>
    requestData<SourceTransferResult>(root + 'import', { method: 'post', data: { package: packageData, strategy, fingerprint, credentials } });
