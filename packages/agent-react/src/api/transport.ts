import type { DataRecord } from '@w3d/screen-core';
import type { AgentClientDispatchResponse, AgentContinuationResponse, AgentConversationResponse, AgentExecutionResponse, AgentMessageQuery, AgentMessageResponse, AgentRunResponse, ClaimAgentClientStepRequest, CompleteAgentClientStepRequest, CompleteAgentClientStepResponse, ContinueAgentTaskRequest, CreateAgentRunRequest, CreateAgentRunResponse, ResolveAgentApprovalRequest } from './types';

export type AgentRequest = <T>(path: string, config: { method?: 'post'; data?: unknown; signal?: AbortSignal; params?: AgentMessageQuery; timeout?: number }) => Promise<T>;

export function createAgentTransport(requestData: AgentRequest) {
    const runs = '/agent/runs', conversations = '/agent/conversations', id = encodeURIComponent;
    return {
        createAgentConversation: (projectId?: string, signal?: AbortSignal) => requestData<AgentConversationResponse>(conversations, { method: 'post', data: projectId ? { projectId } : {}, signal }),
        fetchAgentConversation: (value: string, signal?: AbortSignal) => requestData<AgentConversationResponse>(conversations + '/' + id(value), { signal }),
        fetchAgentMessages: (value: string, params: AgentMessageQuery, signal?: AbortSignal) => requestData<AgentMessageResponse[]>(conversations + '/' + id(value) + '/messages', { params, signal }),
        fetchAgentRun: (value: string, signal?: AbortSignal) => requestData<AgentRunResponse>(runs + '/' + id(value), { signal }),
        fetchAgentExecution: (value: string, signal?: AbortSignal) => requestData<AgentExecutionResponse>(runs + '/' + id(value) + '/execution', { signal }),
        resolveAgentApproval: (value: string, data: ResolveAgentApprovalRequest) => requestData<AgentRunResponse>(runs + '/' + id(value) + '/approval', { method: 'post', data }),
        claimAgentClientStep: (value: string, data: ClaimAgentClientStepRequest) => requestData<AgentClientDispatchResponse>(runs + '/' + id(value) + '/client/dispatch', { method: 'post', data }),
        completeAgentClientStep: (value: string, data: CompleteAgentClientStepRequest) => requestData<CompleteAgentClientStepResponse>(runs + '/' + id(value) + '/client/results', { method: 'post', data }),
        stopAgentRun: (value: string) => requestData<AgentRunResponse>(runs + '/' + id(value) + '/stop', { method: 'post', data: {} }),
        stopAgentPlanning: (value: string) => requestData<AgentRunResponse>(runs + '/by-client-request/' + id(value) + '/stop', { method: 'post', data: {} }),
        createAgentRun: (data: CreateAgentRunRequest, signal?: AbortSignal) => requestData<CreateAgentRunResponse>(runs, { method: 'post', data, signal, timeout: 600000 }),
        continueAgentTask: (value: string, data: ContinueAgentTaskRequest, signal?: AbortSignal) => requestData<AgentContinuationResponse>(runs + '/' + id(value) + '/continue-task', { method: 'post', data, signal, timeout: 600000 }),
        continueIndustrialAgentRun: (value: string, signal?: AbortSignal) => requestData<AgentContinuationResponse>(runs + '/' + id(value) + '/continue-industrial', { method: 'post', data: {}, signal, timeout: 600000 })
    };
}

type Transport = ReturnType<typeof createAgentTransport>;
type Optional = 'fetchAgentExecution' | 'continueAgentTask' | 'continueIndustrialAgentRun';
export type AgentTransport = Omit<Transport, Optional> & Partial<Pick<Transport, Optional>> & {
    stopRecovery?: (conversationId: string, root: string) => Promise<unknown>;
    reserveSubmissionRetry?: (conversationId: string, data: { rootRequestId: string; requestId: string; attempt: number; status: number }, signal?: AbortSignal) => Promise<{ allowed: boolean; attempts: { reason: string }[] }>;
    learnDataBinding?: (data: DataRecord, signal?: AbortSignal) => Promise<{ learned: number }>;
};
