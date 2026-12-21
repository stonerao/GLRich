import { requestData } from '../client';
import { desktopAgentAvailable, desktopCommandsAvailable } from '../../desktop/tabs';
import { desktopModels, type Skill } from '../../desktop/library/api';
import type { DataRecord } from '@w3d/screen-core';
import type { AgentAttachmentResponse, AgentContinuationResponse, AgentConversationResponse, ContinueAgentTaskRequest, CreateAgentRunRequest, CreateAgentRunResponse, UploadAgentAttachmentsMeta, UploadAgentAttachmentsResponse } from './types';
import { createAgentTransport } from '@w3d/agent-react/api/transport';

const agent = createAgentTransport(requestData);
export const { createAgentConversation, fetchAgentConversation, fetchAgentMessages, fetchAgentRun, fetchAgentExecution, resolveAgentApproval, claimAgentClientStep, completeAgentClientStep, stopAgentRun, stopAgentPlanning } = agent;
const conversations = '/agent/conversations', id = encodeURIComponent;
export interface AgentModelList { messageBranch?: boolean; activeModelId?: string; skills?: Skill[]; models: { id: string; displayName?: string; defaultModel: string; enabled: boolean; contextTokens?: number }[] }
export const fetchAgentModels = (signal?: AbortSignal): Promise<AgentModelList> => desktopAgentAvailable() ? desktopModels(signal) : requestData<AgentModelList>('/ai/management', { signal });
export const learnDataBinding = (data: DataRecord, signal?: AbortSignal) => requestData<{ learned: number }>('/ai/data-transform/learn', { method: 'post', data, signal });
export const fetchAgentConversations = (signal?: AbortSignal, params?: { projectId?: string; scope?: 'unassigned'; view: 'recent' | 'archived'; offset: number }) => requestData<AgentConversationResponse[]>(conversations, { signal, params });
export const updateAgentConversation = (value: string, data: { archived?: boolean; title?: string }) => requestData<AgentConversationResponse>(conversations + '/' + id(value), { method: 'patch', data });
export const deleteAgentConversation = (value: string) => requestData<{ id: string }>(conversations + '/' + id(value), { method: 'delete' });
export const branchAgentConversation = (value: string, signal: AbortSignal, throughMessageId?: string) => requestData<AgentConversationResponse>(conversations + '/' + id(value) + '/branch', { method: 'post', data: { throughMessageId }, signal });
export const compactAgentConversation = (value: string, signal: AbortSignal) => requestData<{ before: number; after: number }>(conversations + '/' + id(value) + '/compact', { method: 'post', data: {}, signal });
export const stopRecovery = (conversationId: string, root: string) =>
    requestData(conversations + '/' + id(conversationId) + '/recovery/' + id(root) + '/stop', { method: 'post' });
export const reserveSubmissionRetry = (conversationId: string, data: { rootRequestId: string; requestId: string; attempt: number; status: number }, signal?: AbortSignal) =>
    requestData<{ allowed: boolean; attempts: { reason: string }[] }>(conversations + '/' + id(conversationId) + '/retry-submission', { method: 'post', data, signal });
function desktopPlan<T>(data: object, signal?: AbortSignal) {
    return requestData<T>('/desktop/extensions/plan', { baseURL: '', method: 'POST', headers: { 'X-GLRich-Builtins': '1' }, data, signal, timeout: 600000 });
}
export const createAgentRun = (data: CreateAgentRunRequest, signal?: AbortSignal) => {
    if (desktopCommandsAvailable() || desktopAgentAvailable() && (data.modelId?.startsWith('local:') || data.desktopSkillId)) {
        const { desktopSkillId, ...request } = data;
        return desktopPlan<CreateAgentRunResponse>({ request, skillId: desktopSkillId }, signal);
    }
    return agent.createAgentRun(data, signal);
};
export const continueAgentTask = (value: string, data: ContinueAgentTaskRequest, signal?: AbortSignal) => desktopAgentAvailable()
    ? desktopPlan<AgentContinuationResponse>({ parent: value, kind: 'task', request: data }, signal)
    : agent.continueAgentTask(value, data, signal);
export const continueIndustrialAgentRun = (value: string, signal?: AbortSignal) => desktopAgentAvailable()
    ? desktopPlan<AgentContinuationResponse>({ parent: value, kind: 'industrial', request: {} }, signal)
    : agent.continueIndustrialAgentRun(value, signal);
export const fetchAgentAttachment = (value: string, signal?: AbortSignal) => requestData<AgentAttachmentResponse>('/agent/attachments/' + id(value), { signal });
export const uploadAgentAttachment = (file: File, meta: UploadAgentAttachmentsMeta, signal: AbortSignal, progress: (value: number) => void) => {
    const data = new FormData(); data.append('files', file, file.name);
    for (const [key, value] of Object.entries(meta)) if (value) data.append(key, value);
    return requestData<UploadAgentAttachmentsResponse>('/agent/attachments', { method: 'post', data, signal, timeout: 600000,
        onUploadProgress: event => { if (event.total) progress(Math.round(event.loaded * 100 / event.total)); } });
};
