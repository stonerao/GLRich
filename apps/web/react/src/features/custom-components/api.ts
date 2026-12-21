import { requestData } from '../../api/client';
import { assertActor } from '../organization/authority';
import type { CustomComponent, CustomSource, CustomVersion } from './source';

const base = '/custom-components', item = (id: string) => base + '/' + encodeURIComponent(id);
export async function customAccountRequest<T>(actor: string, request: () => Promise<T>) {
    assertActor(actor, Boolean(actor));
    const result = await request();
    assertActor(actor, true);
    return result;
}
export const fetchCustomComponents = (filters: { keyword?: string; status?: string }, signal?: AbortSignal) => requestData<CustomComponent[]>(base, { params: filters, signal });
export const fetchPublishedComponents = (signal?: AbortSignal) => requestData<CustomComponent[]>(base + '/published', { signal });
export const fetchCustomComponent = (id: string, signal?: AbortSignal) => requestData<CustomComponent>(item(id), { signal });
export const createCustomComponent = (data: Partial<CustomSource> & { name: string; description?: string; previewImage?: string; agentGenerated?: boolean }) => requestData<CustomComponent>(base, { method: 'POST', data });
export type GeneratedCustomSource = CustomSource & { summary: string; warnings: string[] };
export const generateCustomSource = (data: { requirement: string; currentCode?: CustomSource; previewError?: string }, signal: AbortSignal) =>
    requestData<GeneratedCustomSource>('/ai/custom-components/preview', { method: 'POST', data, signal, timeout: 180000 });
export const updateCustomComponent = (id: string, data: Partial<CustomSource> & { name?: string; description?: string; previewImage?: string; expectedSourceHash: string; expectedStateHash?: string; agentGenerated?: boolean }, signal?: AbortSignal) => requestData<CustomComponent>(item(id), { method: 'PUT', data, signal });
export const createReactMigration = (id: string, data: CustomSource & { expectedSourceHash: string; requestId: string }, signal?: AbortSignal) =>
    requestData<CustomComponent>(item(id) + '/react-migration', { method: 'POST', data, signal });
export const deleteCustomComponent = (id: string) => requestData<boolean>(item(id), { method: 'DELETE' });
export const publishCustomComponent = (id: string, expectedStateHash: string) => requestData<CustomComponent>(item(id) + '/publish', { method: 'POST', data: { expectedStateHash } });
export const fetchCustomVersions = (id: string, signal?: AbortSignal) => requestData<CustomVersion[]>(item(id) + '/versions', { signal });
export const rollbackCustomComponent = (id: string, version: number, expectedStateHash: string) => requestData<CustomComponent>(item(id) + '/rollback/' + version, { method: 'POST', data: { expectedStateHash } });
export const importCustomComponents = (components: (Partial<CustomSource> & { name: string; description?: string; previewImage?: string })[], requestId?: string) =>
    requestData<CustomComponent[]>(base + '/import-local', { method: 'POST', data: { components, requestId } });
