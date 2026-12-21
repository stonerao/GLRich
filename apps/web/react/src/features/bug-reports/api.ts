import { requestData } from '../../api/client';
import type { BugFilters, BugPage, BugReport, CreateBugInput, HandleBugInput } from './model';
export const fetchBugReports = (filters: BugFilters, pageNum: number, pageSize: number, signal?: AbortSignal) => requestData<BugPage>('/bug-report/list', { signal, params: { pageNum, pageSize, keyword: filters.keyword.trim() || undefined, reporterName: filters.reporterName.trim() || undefined, status: filters.status === 'all' ? undefined : filters.status, severity: filters.severity === 'all' ? undefined : filters.severity } });
export const createBugReport = (data: CreateBugInput) => requestData<BugReport>('/bug-report', { method: 'POST', data });
export const updateBugReport = (id: string, data: HandleBugInput) => requestData<BugReport>('/bug-report/' + encodeURIComponent(id), { method: 'PUT', data });
export const deleteBugReport = (id: string) => requestData('/bug-report/' + encodeURIComponent(id), { method: 'DELETE' });
