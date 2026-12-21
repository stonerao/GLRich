import type { DataRecord, ScreenComponent } from '@w3d/screen-core';
import { requestData } from '../../api/client';
import { normalizeDefinition } from './model';

export interface CombinationDefinition extends DataRecord {
    editorType: 'chart'; insertMode: string;
    bounds: { x: number; y: number; w: number; h: number };
    components: ScreenComponent[];
}
export interface ComponentCombination {
    id: string; name: string; description?: string | null; definition: CombinationDefinition;
    previewImage?: string | null; version: number; status: 'draft' | 'published' | 'archived';
    createdBy?: string | null; createdAt?: string; updatedAt?: string; publishedAt?: string | null;
    revisionToken?: string;
}
export interface CombinationVersion {
    id: string; combinationId: string; version: number; definition: CombinationDefinition;
    previewImage?: string | null; summary?: string | null; createdAt: string;
    name?: string; description?: string | null;
}
export type CombinationInput = Pick<ComponentCombination, 'name' | 'description' | 'definition'> & { expectedDefinitionHash?: string; expectedRevisionToken?: string };
const base = '/component-combinations';
const item = (id: string) => base + '/' + encodeURIComponent(id);
const normalize = (value: ComponentCombination): ComponentCombination => ({ ...value, definition: normalizeDefinition(value.definition) });
export const fetchCombinations = (params: { status?: string; keyword?: string }, signal?: AbortSignal) => requestData<ComponentCombination[]>(base, { params, signal }).then(rows => rows.map(normalize));
export const fetchCombination = (id: string, signal?: AbortSignal) => requestData<ComponentCombination>(item(id), { signal }).then(normalize);
export const fetchPublishedCombinations = (signal?: AbortSignal) => requestData<ComponentCombination[]>(base + '/published', { signal }).then(rows => rows.map(normalize));
export const createCombination = (data: CombinationInput) => requestData<ComponentCombination>(base, { method: 'POST', data }).then(normalize);
export const updateCombination = (id: string, data: Partial<CombinationInput>, signal?: AbortSignal) => requestData<ComponentCombination>(item(id), { method: 'PUT', data, signal }).then(normalize);
export const deleteCombination = (id: string) => requestData<boolean>(item(id), { method: 'DELETE' });
export const publishCombination = (id: string, expectedRevisionToken?: string) =>
    requestData<ComponentCombination>(item(id) + '/publish', { method: 'POST', data: { expectedRevisionToken } }).then(normalize);
export const fetchCombinationVersions = (id: string, signal?: AbortSignal) => requestData<CombinationVersion[]>(item(id) + '/versions', { signal }).then(rows => rows.map(value => ({ ...value, definition: normalizeDefinition(value.definition) })));
export const rollbackCombination = (id: string, version: number, expectedRevisionToken?: string) =>
    requestData<ComponentCombination>(item(id) + '/rollback/' + version, { method: 'POST', data: { expectedRevisionToken } }).then(normalize);
