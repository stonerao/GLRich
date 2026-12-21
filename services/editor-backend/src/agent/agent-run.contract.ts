import {
  AgentApprovalDecision,
  AgentEventPayload,
  AgentEventType,
  AgentRunContext,
  AgentRunScope,
} from './agent.types';
import { AgentRun } from './entities/agent-run.entity';
import { AgentStep } from './entities/agent-step.entity';

export interface CreateAgentRunInput {
  userId: string;
  clientRequestId: string;
  inputText: string;
  scope: AgentRunScope;
  projectId?: string | null;
  conversationId?: string | null;
  pageUid?: string | null;
  baseRevision?: string | null;
  contextJson?: AgentRunContext | null;
}

export interface CreateAgentRunResult {
  run: AgentRun;
  created: boolean;
}

export interface AppendAgentEventInput {
  userId: string;
  runId: string;
  eventType: AgentEventType;
  stepId?: string | null;
  payloadJson?: AgentEventPayload | null;
}

export interface ResolveAgentApprovalInput {
  userId: string;
  runId: string;
  planHash: string;
  decision: AgentApprovalDecision;
}

export interface ClaimAgentClientStepInput {
  userId: string;
  runId: string;
  clientInstanceId: string;
}

export type AgentClientDispatchStatus =
  | 'DISPATCHED'
  | 'BUSY'
  | 'BLOCKED'
  | 'COMPLETED';

export interface AgentClientDispatchResult {
  status: AgentClientDispatchStatus;
  run: AgentRun;
  step: AgentStep | null;
  blockedReason?: string;
}

export interface CompleteAgentClientStepInput {
  userId: string;
  runId: string;
  clientInstanceId: string;
  clientCallId: string;
  success: boolean;
  resultJson?: Record<string, unknown>;
  errorCode?: string;
  errorMessage?: string;
}
