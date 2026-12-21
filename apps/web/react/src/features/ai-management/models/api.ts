import { requestData } from '../../../api/client';
import type { ModelConfig, ModelList, VerifyResult } from './model';
export const fetchModelConfig = (signal?: AbortSignal) => requestData<ModelList>('/ai/management', { signal });
export const saveModelConfig = (data: ModelList) => requestData<ModelList>('/ai/management', { method: 'POST', data });
export const verifyModel = (draft: ModelConfig, savedId: string | null) => requestData<VerifyResult>('/ai/management/verify-connection', { method: 'POST', timeout: 120000, data: { protocol: draft.protocol, baseUrl: draft.baseUrl.trim(), model: draft.defaultModel.trim() || undefined, ...(savedId && savedId === draft.id ? { modelId: savedId } : {}), ...(draft.apiKey?.trim() ? { apiKey: draft.apiKey.trim() } : {}) } });
