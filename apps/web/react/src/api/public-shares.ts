import { requestData, requestEnvelope } from './client';
import type { ShareCheckResult, SharePageVO, ShareProjectVO } from './types/share';

export type PublicSharedProject = ShareProjectVO & { releaseId: string; shareToken: string; sceneData?: Record<string, unknown> };
const headers = (token = '') => ({ Authorization: undefined, 'X-Share-Token': token || undefined });
const endpoint = (code: string) => '/public/share/' + encodeURIComponent(code);
export const checkPublicShare = (code: string, token: string, signal?: AbortSignal) =>
    requestData<ShareCheckResult & { reasonCode?: 'SHARE_NOT_FOUND' }>(endpoint(code) + '/check', { headers: headers(token), signal });
export const issueShareToken = (code: string, password: string) =>
    requestData<{ shareToken: string }>(endpoint(code) + '/token', { method: 'POST', headers: headers(), data: { password } });

const pendingPublicTokens = new Map<string, Promise<string>>();

export function preparePublicShareToken(code: string) {
    const storageKey = 'mogl.share.token:' + code;
    const stored = sessionStorage.getItem(storageKey);
    if (stored) return Promise.resolve(stored);
    const pending = pendingPublicTokens.get(code);
    if (pending) return pending;
    const request = issueShareToken(code, '').then((value) => {
        sessionStorage.setItem(storageKey, value.shareToken);
        return value.shareToken;
    }).finally(() => pendingPublicTokens.delete(code));
    pendingPublicTokens.set(code, request);
    return request;
}

export const fetchPublicShare = (code: string, token: string, signal?: AbortSignal) =>
    requestData<PublicSharedProject>(endpoint(code), { headers: headers(token), signal });
export const fetchPublicSharePage = (code: string, pageUid: string, token: string, signal?: AbortSignal) =>
    requestData<SharePageVO & { releaseId: string }>(endpoint(code) + '/page/' + encodeURIComponent(pageUid), { headers: headers(token), signal });
export const executePublicShareDataAccess = (code: string, token: string, data: { accessCode: string; accessId?: string; params: Record<string, unknown> }, signal: AbortSignal) =>
    requestEnvelope<unknown>(endpoint(code) + '/data-access/execute', { method: 'POST', headers: headers(token), data, signal });
export interface DemoSendResult { accepted: boolean; delivered: number; executed: boolean; failed?: string | null }
export const sendPublicDemoCommand = (code: string, token: string, data: Record<string, unknown>, signal?: AbortSignal) =>
    requestData<DemoSendResult>(endpoint(code) + '/demo-control/send', { method: 'POST', headers: headers(token), data, signal });
interface ShortShareTarget { shareCode: string; targetPageUid?: string | null; linkType: 'PROJECT' | 'PAGE' }
const pendingShortShares = new Map<string, Promise<ShortShareTarget>>();

export async function resolveShortShare(code: string, signal?: AbortSignal) {
    signal?.throwIfAborted();
    let request = pendingShortShares.get(code);
    if (!request) {
        // StrictMode 重复挂载共用计数请求，每个调用方仍独立接收取消。
        request = requestData<ShortShareTarget>(
            '/public/short-link/' + encodeURIComponent(code) + '/resolve',
            { headers: headers() }
        ).finally(() => pendingShortShares.delete(code));
        pendingShortShares.set(code, request);
    }
    if (!signal) return request;
    return new Promise<ShortShareTarget>((resolve, reject) => {
        const abort = () => reject(signal.reason);
        signal.addEventListener('abort', abort, { once: true });
        void request.then((value) => {
            signal.removeEventListener('abort', abort);
            resolve(value);
        }, (reason) => {
            signal.removeEventListener('abort', abort);
            reject(reason);
        });
    });
}
