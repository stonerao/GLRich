import { requestData } from './client';

export const fetchW3DDataAccess = (signal: AbortSignal) => requestData<unknown>('/w3d-api/data-access/list', { baseURL: '', signal });

export const executeW3DDataAccess = ({ accessCode, accessId, params, signal }: { accessCode: string; accessId?: string; params: Record<string, unknown>; signal: AbortSignal }) => requestData<unknown>('/w3d-api/data-access/execute', { baseURL: '', method: 'POST', data: { accessCode, accessId, params }, signal });
