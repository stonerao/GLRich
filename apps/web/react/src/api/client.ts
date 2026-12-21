import axios, { isAxiosError, type AxiosRequestConfig } from 'axios';
import { standaloneApiBaseUrl, standaloneExportPayload, standaloneNativeApiBaseUrl } from '../runtime/export-payload';
import { editorStorageKey, readEditorStorage, removeEditorStorage } from '../shared/editor-storage';

export interface ApiEnvelope<T> {
    code?: number;
    success?: boolean;
    message?: string;
    data?: T;
    draftRevision?: number;
    [field: string]: unknown;
}

export class ApiError extends Error {
    constructor(message: string, readonly status: number, readonly body: Record<string, unknown> = {}, readonly retryAfter?: string) {
        super(message);
        this.name = 'ApiError';
    }
    get code() { return this.body.code; }
    get currentRevision() { return typeof this.body.currentRevision === 'number' ? this.body.currentRevision : undefined; }
}

function tokenStorageLocation() {
    const payload = standaloneExportPayload();
    return payload
        ? { name: 'runtimeAccessToken' as const, suffix: ':' + encodeURIComponent(standaloneApiBaseUrl() || 'offline') + ':' + encodeURIComponent(payload.project.id) }
        : { name: 'accessToken' as const, suffix: '' };
}

// 桌面交付包的端口和上游服务都可变，业务登录只在当前页面内有效。
let desktopToken = '';
export function readToken(): string {
    if (standaloneExportPayload()?.desktop) return desktopToken;
    const { name, suffix } = tokenStorageLocation();
    let stored = readEditorStorage(name, suffix);
    const base = standaloneApiBaseUrl();
    if (stored === null && base) {
        const url = new URL(base);
        if (url.origin === window.location.origin && url.pathname === '/api') stored = readEditorStorage('accessToken');
    }
    if (!stored) return '';
    try { const parsed: unknown = JSON.parse(stored); return typeof parsed === 'string' ? parsed : ''; }
    catch { return stored; }
}

export function writeToken(token: string) {
    if (standaloneExportPayload()?.desktop) { desktopToken = token; return; }
    const { name, suffix } = tokenStorageLocation();
    if (token || name === 'runtimeAccessToken') {
        localStorage.setItem(editorStorageKey(name, suffix), JSON.stringify(token));
    } else {
        removeEditorStorage(name);
    }
}

const transport = axios.create({ baseURL: '/api', timeout: 30000 });
const workspaceSession = new EventTarget();

export function onWorkspaceSessionRejected(listener: () => void) {
    workspaceSession.addEventListener('rejected', listener);
    return () => workspaceSession.removeEventListener('rejected', listener);
}

export async function requestEnvelope<T>(path: string, config: AxiosRequestConfig = {}): Promise<ApiEnvelope<T>> {
    const runtimeBase = standaloneApiBaseUrl();
    const nativeBase = runtimeBase && config.baseURL === '' && path.startsWith('/w3d-api/') ? standaloneNativeApiBaseUrl() : undefined;
    const baseURL = nativeBase ?? (config.baseURL === undefined ? runtimeBase : config.baseURL);
    const trusted = !runtimeBase || (() => {
        const base = new URL(runtimeBase), target = new URL(axios.getUri({ ...config, baseURL: baseURL ?? '/api', url: path }), window.location.href);
        const prefix = base.pathname.replace(/\/+$/, ''), nativePrefix = prefix.endsWith('/api') ? prefix.slice(0, -4) : '';
        return target.origin === base.origin && (target.pathname.startsWith(prefix + '/') || Boolean(nativePrefix || prefix.endsWith('/api')) && target.pathname.startsWith(nativePrefix + '/w3d-api/'));
    })();
    const token = trusted ? readToken() : '';
    try {
        const response = await transport.request<ApiEnvelope<T>>({
            ...config, ...(baseURL === undefined ? {} : { baseURL }), url: path,
            headers: { ...(token ? { Authorization: 'Bearer ' + token } : {}), ...config.headers }
        });
        const body = response.data;
        if (body && (body.success === false || (typeof body.code === 'number' && ![0, 200].includes(body.code)))) {
            throw new ApiError(body.message || '操作失败', response.status, body);
        }
        return body;
    } catch (error) {
        if (!isAxiosError(error) || error.code === 'ERR_CANCELED') throw error;
        if (error.response?.status === 401 && standaloneExportPayload()?.desktop?.platform && trusted && !path.startsWith('/auth/')) {
            throw new ApiError(token ? '业务登录已过期，请重新连接' : '请连接业务账号后查看平台数据', 401);
        }
        if (error.response?.status === 401 && token && !runtimeBase &&
            (baseURL === undefined || baseURL === '' || baseURL === '/api') &&
            path.startsWith('/') && !path.startsWith('//') && !path.startsWith('/auth/') && path !== '/user/current' &&
            error.config?.headers.get('Authorization') === 'Bearer ' + token && readToken() === token) {
            workspaceSession.dispatchEvent(new Event('rejected'));
        }
        const body: unknown = error.response?.data;
        const fields = body && typeof body === 'object' && !Array.isArray(body) ? body as Record<string, unknown> : {};
        throw new ApiError(typeof fields.message === 'string' ? fields.message : error.message,
            error.response?.status ?? 0, fields, error.response?.headers?.['retry-after'] as string | undefined);
    }
}

export async function requestData<T>(path: string, config?: AxiosRequestConfig): Promise<T> {
    const body = await requestEnvelope<T>(path, config);
    return body && typeof body === 'object' && Object.hasOwn(body, 'data') ? body.data as T : body as T;
}
