import type { DataRecord } from '@w3d/screen-core';
import type { AccessDefinition, AccessResult } from './data-access';
import type { DataBlueprint } from '@w3d/contracts/schemas';
import { requestData } from './client';

export interface EditableDataset {
    primaryKey: string;
    revision: number;
    refreshedAt: string;
    rows: DataRecord[];
    sourceRows: DataRecord[];
}

export interface PipelineNodeResult {
    rows: DataRecord[];
    total: number;
    sample?: unknown;
    inputs: { nodeId: string; total: number; rows: DataRecord[] }[];
    join?: { unmatchedLeft: number; unmatchedRight: number; multipleMatches: number; conflictingFields: string[] };
}

export interface WebhookStatus { enabled: boolean; receivedAt: string | null; sample: unknown }
export interface WebhookConfig { responsePath?: string; primaryKey?: string }
export interface DatasetRun {
    sourceRows: DataRecord[];
    proof: string;
}
export interface DatasetDraft {
    revision: number;
    primaryKey: string;
    rows?: DataRecord[];
    run?: DatasetRun;
}
export interface AccessRun {
    result: AccessResult;
    prepared?: { revision: number; primaryKey?: string; rows: DataRecord[]; run: DatasetRun };
    editingError?: string;
}

export interface ProgramPreview {
    output: unknown;
    values: Record<string, unknown>;
    warnings: Record<string, string>;
    inputs: Record<string, unknown[]>;
}

const root = '/data-access';
const dataset = (id: string) => root + '/' + encodeURIComponent(id) + '/dataset';
const webhook = (id: string, nodeId: string) => root + '/' + encodeURIComponent(id) + '/webhooks/' + encodeURIComponent(nodeId);

export const readEditableDataset = (id: string, signal?: AbortSignal) =>
    requestData<{ snapshot: EditableDataset | null; result: AccessResult | null }>(dataset(id), { signal });

export const runAccessDraft = (model: AccessDefinition, params: DataRecord, signal?: AbortSignal) =>
    requestData<AccessRun>(root + '/dataset/run', {
        method: 'post', data: { accessId: model.id, configuration: model, params }, signal, timeout: 120000
    });

export const previewDataBlueprint = (program: DataBlueprint, input: unknown, signal?: AbortSignal) =>
    requestData<ProgramPreview>(root + '/dataset/preview-blueprint', {
        method: 'post', data: { program, input }, signal,
    });

export const previewPipelineNode = (model: AccessDefinition, nodeId: string, params: DataRecord, signal?: AbortSignal) =>
    requestData<PipelineNodeResult>(root + '/dataset/preview-node', {
        method: 'post', data: { accessId: model.id, configuration: model, nodeId, params }, signal, timeout: 120000
    });

export const readWebhookStatus = (id: string, nodeId: string, signal?: AbortSignal) =>
    requestData<WebhookStatus>(webhook(id, nodeId), { signal });

export const rotateWebhookToken = (id: string, nodeId: string) =>
    requestData<{ token: string }>(webhook(id, nodeId) + '/token', { method: 'post' });

export const webhookEventUrl = (id: string, nodeId: string) =>
    new URL('/api' + webhook(id, nodeId) + '/events', window.location.origin).href;
