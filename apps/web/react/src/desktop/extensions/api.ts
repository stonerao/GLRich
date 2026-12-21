import { requestData } from '../../api/client';
import { desktopBuiltinsAvailable } from '../tabs';

export interface Connection {
    id: string;
    name: string;
    profile: 'blender' | 'catalog' | 'computer' | 'http' | 'cli';
    source?: 'custom' | 'builtin';
    version?: string;
    program: string;
    port?: number;
    enabled: boolean;
    sessions: number;
    tools?: string[];
    allowedTools?: string[];
    receipt?: string;
    connected?: boolean;
    sceneReady?: boolean;
    error?: string;
    checkedAt?: string;
}

export function extensionRequest<T>(path: string, method = 'GET', data?: unknown, signal?: AbortSignal) {
    return requestData<T>('/desktop/extensions' + path, { baseURL: '', method, data, signal, timeout: 190000,
        headers: desktopBuiltinsAvailable() ? { 'X-GLRich-Builtins': '1' } : undefined });
}
