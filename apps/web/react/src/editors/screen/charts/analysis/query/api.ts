import { biColumnSchema, biQueryResultSchema, type BIQueryRequest } from '@w3d/contracts/schemas';
import { readToken, requestData } from '../../../../../api/client';
import type { AssetIdentity } from '../../../../../api/assets/access';
import { standaloneApiBaseUrl } from '../../../../../runtime/export-payload';
import { dataIdentityChanged } from '../../../data/request';

export interface AnalysisAccessSource {
    accessCode: string; accessName: string; status: number; mode: string; sourceType?: string;
    inputParams?: { name: string; type: string; required?: boolean; defaultValue?: unknown; description?: string }[];
}
export const analysisSources = (signal?: AbortSignal) => requestData<AnalysisAccessSource[]>('/data-access/list', { signal });

export async function analysisSchema(accessCode: string, params: BIQueryRequest['params'], signal?: AbortSignal, accessId?: string) {
    const data = await requestData<{ columns: unknown }>('/data-access/' + encodeURIComponent(accessCode) + '/analysis/schema', { method: 'POST', data: { params, accessId }, signal });
    return biColumnSchema.array().parse(data.columns);
}
export async function analysisQuery(request: BIQueryRequest, signal?: AbortSignal, context?: { identity?: AssetIdentity; componentId: string; ownerToken?: string | null }) {
    const identity = context?.identity;
    const ownerToken = identity?.shareCode ? null : (context?.ownerToken ?? readToken());
    const assertIdentity = () => { if (ownerToken !== null && readToken() !== ownerToken) throw Error(dataIdentityChanged); };
    assertIdentity();
    if (identity?.shareCode && !identity.pageUid) throw Error('公开分享页面标识缺失');
    const path = identity?.shareCode
        ? '/public/share/' + encodeURIComponent(identity.shareCode) + '/page/' + encodeURIComponent(identity.pageUid!) + '/analysis/' + encodeURIComponent(context!.componentId)
        : '/data-access/' + encodeURIComponent(request.accessCode) + '/analysis/query';
    const headers = identity?.shareCode ? { Authorization: '', ...(identity.shareToken ? { 'X-Share-Token': identity.shareToken } : {}) } : undefined;
    const data = await requestData<unknown>(path, { method: 'POST', data: request, signal, baseURL: standaloneApiBaseUrl() || '/api', headers });
    assertIdentity();
    return biQueryResultSchema.parse(data);
}
