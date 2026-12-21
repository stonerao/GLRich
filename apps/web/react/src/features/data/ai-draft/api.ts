import type { DataDraftRequest, DataDraftResult } from '@w3d/contracts/schemas';
import { requestData } from '../../../api/client';

export const generateDataDraft = (request: DataDraftRequest, signal: AbortSignal) =>
    requestData<DataDraftResult>('/ai/data-draft', { method: 'post', data: request, signal, timeout: 120000 });
