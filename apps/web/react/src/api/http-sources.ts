import { requestData } from './client';

export interface HttpSource { id: string; ownerId: string; sourceName: string; remark: string; status: number; revision: number; authMode: string; authConfigured: boolean; updatedAt: string }
export type AuthEncoding = 'none' | 'UrlEncode' | 'Base64' | 'MD5' | 'Date2Stamp' | 'Date2Stamps' | 'Date2Str14' | 'Date2Str8' | 'Date2Str6' | 'Date2Day' | 'Date2Month' | 'Date2Year';
export interface HttpAuthParam { id: string; name: string; value: string; valueConfigured?: boolean; clearValue?: boolean; location: 'url' | 'header' | 'body'; encoding: AuthEncoding }
export interface HttpSourceAuth { mode: 'none' | 'static' | 'exchange'; authUrl: string; requestMethod: 'GET' | 'POST'; bodyType: 'json' | 'form-urlencoded'; authParams: HttpAuthParam[]; tokenKey: string; tokenExpiry: number; apiKey: string; apiKeyConfigured?: boolean; clearApiKey?: boolean }
export interface AuthTestResult { success: boolean; tokenAvailable: boolean; expiresInSeconds: number | null; durationMs: number }
const root = '/data-access/http-source', url = (id: string) => root + '/' + encodeURIComponent(id);
export const fetchHttpSources = (signal?: AbortSignal) => requestData<HttpSource[]>(root, { signal });
export const saveHttpSource = (input: Partial<Pick<HttpSource, 'sourceName' | 'remark' | 'status'>>, id?: string) => requestData<HttpSource>(id ? url(id) : root, { method: id ? 'put' : 'post', data: input });
export const fetchHttpSourceDependencies = (id: string, signal?: AbortSignal) => requestData<{ accesses: number; groups: number; models: number; modelGroups: number }>(url(id) + '/dependencies', { signal });
export const deleteHttpSource = (id: string) => requestData(url(id), { method: 'delete' });
export const fetchHttpSourceAuth = (id: string, signal?: AbortSignal) => requestData<HttpSourceAuth>(url(id) + '/auth', { signal });
export const saveHttpSourceAuth = (id: string, data: HttpSourceAuth) => requestData<HttpSourceAuth>(url(id) + '/auth', { method: 'put', data });
export const testHttpSourceAuth = (id: string, data: HttpSourceAuth) => requestData<AuthTestResult>(url(id) + '/auth/test', { method: 'post', data });
