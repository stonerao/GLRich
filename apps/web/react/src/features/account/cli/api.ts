import { ApiError, requestData } from '../../../api/client';

const path = '/account/cli-keys';

/** CLI Key 只是凭据：能力等于签发账号的实时权限，不再携带 scope 与工程白名单。 */
export interface CliKey {
    keyId: string;
    name: string;
    hint: string;
    expiresAt: string;
}
export type IssuedCliKey = CliKey & { key: string };
type CliRollout = { access: 'all' | 'pilot' | 'disabled'; writes: 'enabled' | 'paused'; canIssue: boolean };

async function accountRequest<T>(suffix: string, options?: Parameters<typeof requestData>[1]) {
    try {
        return await requestData<T>(path + suffix, options);
    } catch (error) {
        if (error instanceof ApiError) {
            const details = error.body.error;
            if (details && typeof details === 'object' && 'message' in details && typeof details.message === 'string') {
                throw new Error(details.message);
            }
        }
        throw error;
    }
}

export const listCliKeys = (signal: AbortSignal) => accountRequest<CliKey[]>('', { signal });
export const fetchCliRollout = (signal: AbortSignal) => accountRequest<CliRollout>('/rollout', { signal });
export const issueCliKey = (input: { name: string; expiresInDays: number }) =>
    accountRequest<IssuedCliKey>('', { method: 'POST', data: input });
export const rotateCliKey = (id: string) => accountRequest<IssuedCliKey>('/' + encodeURIComponent(id) + '/rotate', { method: 'POST' });
export const revokeCliKey = (id: string) => accountRequest<{ revoked: true }>('/' + encodeURIComponent(id), { method: 'DELETE' });
