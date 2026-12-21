import type { DataRecord } from '@w3d/screen-core';
import type { AccessResult } from './data-access';
import { requestData } from './client';

export interface ReceivedAccessParameter { name: string; type: string; required: boolean; description: string }
export interface ReceivedAccess {
    id: string; name: string; sourceType: string; mode: string; status: number; updatedAt?: string;
    parameters: ReceivedAccessParameter[]; methods: string[];
}

export const fetchReceivedAccesses = (signal?: AbortSignal) =>
    requestData<ReceivedAccess[]>('/data-access/shared/received', { signal });
export const executeReceivedAccess = (id: string, params: DataRecord, signal?: AbortSignal) =>
    requestData<AccessResult>('/data-access/shared/' + encodeURIComponent(id) + '/execute', { method: 'post', data: { params }, signal });
