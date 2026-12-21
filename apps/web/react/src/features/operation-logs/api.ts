import { requestData } from '../../api/client';
import type { LogPage } from './model';
import { logQuery } from './model';
export const fetchOperationLogs = (params: ReturnType<typeof logQuery>, signal?: AbortSignal) => requestData<LogPage>('/operation-log/list', { params, signal });
