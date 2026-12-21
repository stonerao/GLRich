import { readToken, requestData } from './client';

export interface PackageSource {
    id: string;
    name: string;
    type: 'http' | 'websocket' | 'platform';
    target: string;
    mode: 'live' | 'snapshot';
    uses: string[];
    canSnapshot: boolean;
}

export interface PackageInspection {
    fingerprint: string;
    pages: number;
    scenes: number;
    resources: number;
    sources: PackageSource[];
    warnings: string[];
    blockers: string[];
}

interface PackageInput {
    id: string;
    releaseId?: string;
    name: string;
    version: string;
    port: number;
    lan: boolean;
    openBrowser: boolean;
    fingerprint: string;
    sources: Pick<PackageSource, 'id' | 'mode' | 'target'>[];
}

export interface PackageProgress {
    stage: 'idle' | 'choose' | 'prepare' | 'download' | 'assemble';
    bytes: number;
    total: number;
}

export function inspectPackage(id: string, releaseId: string | undefined, signal: AbortSignal) {
    return requestData<PackageInspection>('/project/desktop-inspect', { method: 'POST', data: { id, releaseId }, signal });
}

export const packageIdentityError = '登录身份已变化，请重新打开项目打包窗口。';

async function desktopRequest<T>(path: string, actor: string, signal: AbortSignal, data?: PackageInput) {
    if (!actor || readToken() !== actor) throw Error(packageIdentityError);
    const response = await fetch('/desktop/packaging/' + path, {
        method: data ? 'POST' : 'GET', signal, cache: 'no-store',
        headers: { Authorization: 'Bearer ' + actor, 'X-GLRich-Package': '1', 'Content-Type': 'application/json' },
        body: data ? JSON.stringify(data) : undefined
    });
    const result = await response.json().catch(() => null);
    if (readToken() !== actor) throw Error(packageIdentityError);
    if (!response.ok || !result) throw Error(result?.message || '桌面打包服务没有返回有效结果。');
    return result as T;
}

export const savePackage = (input: PackageInput, actor: string, signal: AbortSignal) =>
    desktopRequest<{ filePath: string } | { cancelled: true }>('save', actor, signal, input);

export const packageProgress = (actor: string, signal: AbortSignal) =>
    desktopRequest<PackageProgress>('progress', actor, signal);
