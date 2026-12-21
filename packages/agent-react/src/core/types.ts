import type { DataRecord } from '@w3d/screen-core';
import type { AgentDataSelection, AgentClientToolCall, AgentExecutionResponse, AgentMessagePart, AgentPlan, AgentRunResponse, CreateAgentRunRequest, PendingAgentContinuation } from '../api/types';
import type { AgentHttpAccessDraftEnvelope } from '../artifacts/http';
import type { AgentDataBindingDraftEnvelope } from '../artifacts/binding/schema';
import type { AgentDashboardDataMode, AgentDashboardDraftEnvelope } from '../artifacts/dashboard/schema';
import type { AgentDashboardDesignArtifact, DashboardCandidateKey } from '../artifacts/dashboard/design';
import type { DashboardSelection, PreparedDashboard } from '../artifacts/dashboard/types';
import type { CustomDraftEnvelope } from '../artifacts/custom/schema';
import type { SceneDesignController } from '../artifacts/scene/controller';
import type { CombinationDraftEnvelope } from '../artifacts/combination/schema';
import type { ComposerComponent, ComposerReference } from '../composer/references';
import type { modelPlacement } from '../hosts/w3d/model-placement';

export interface AgentMessage { id: string; role: 'user' | 'assistant'; content: string; parts?: AgentMessagePart[] | null; runId?: string; plan?: AgentPlan | null; failed?: boolean; saved?: boolean; promptTokens?: number; attachmentIds?: string[] | null }
export interface AgentSelection {
    subscribe: (listener: () => void) => () => void;
    getSnapshot: () => { id: string; name: string; type: string } | null;
    question: () => string | null;
}
export interface AgentAvailability { phase: 'ready' | 'pending' | 'expired'; message: string }
export interface AgentComposerComponent { id: string; name: string; hostKey: string; editorInstanceId: string; mentionStart?: number }
export interface AgentHost {
    caption?: string;
    modeling?: ReturnType<typeof modelPlacement>;
    modelingTarget?: string;
    key: string;
    label: string;
    projectId?: string;
    pageTarget?: { projectId: string; pageUid: string; editorInstanceId?: string };
    composerReferences?: () => ComposerReference[];
    composerComponents?: () => ComposerComponent[];
    choosePageData?: () => void;
    combinationTarget?: string;
    launcher?: 'global' | 'host';
    availability?: { subscribe: (listener: () => void) => () => void; getSnapshot: () => AgentAvailability };
    shortcuts?: readonly { label: string; input: string }[];
    selection?: AgentSelection;
    chatContext?: () => DataRecord;
    sceneDesign?: SceneDesignController;
    runtimeOnly?: boolean;
    conversationKey?: string;
    finishRun?: (runId: string) => void;
    stopRun?: (runId: string) => void;
    runtime?: {
        subscribe: (listener: () => void) => () => void;
        getSnapshot: () => { ongoingRunIds: string[]; gesture: { kind: 'fullscreen' | 'walk'; message: string } | null; error: string };
        confirmGesture: (event: MouseEvent) => Promise<void>;
        stop: () => void;
    };
    request: (input: string, referencedComponentId?: string) => Promise<Omit<CreateAgentRunRequest, 'clientRequestId' | 'conversationId' | 'modelId' | 'attachmentIds'>>;
    execute: (call: AgentClientToolCall, run: AgentRunResponse, signal: AbortSignal, expectedFingerprint?: string) => Promise<DataRecord>;
    syncRevision?: (revision: number) => Promise<boolean>;
    lock?: () => () => void;
    adoptRevision?: (revision: number) => void;
    local?: (input: string, signal?: AbortSignal) => Promise<string | null>;
    applyBinding?: (envelope: AgentDataBindingDraftEnvelope, options: { runId: string; signal: AbortSignal; onCommit: () => void }) => Promise<DataRecord>;
    previewBinding?: (envelope: AgentDataBindingDraftEnvelope) => Promise<unknown>;
    prepareDashboard?: (envelope: AgentDashboardDraftEnvelope, selection: DashboardSelection, signal: AbortSignal) => Promise<PreparedDashboard>;
    applyDashboard?: (envelope: AgentDashboardDraftEnvelope, prepared: PreparedDashboard, options: { runId: string; replaceCurrent: boolean; signal: AbortSignal; onCommit: () => void }) => Promise<DataRecord>;
    undoDashboard?: (prepared: PreparedDashboard, options: { runId: string; signal: AbortSignal; onCommit: () => void }) => Promise<DataRecord>;
    approveDashboard?: (prepared: PreparedDashboard, signal: AbortSignal) => Promise<void>;
    applyCustom?: (envelope: CustomDraftEnvelope, options: { runId: string; signal: AbortSignal; onCommit: () => void }) => Promise<DataRecord>;
    applyCombination?: (envelope: CombinationDraftEnvelope, options: { runId: string; signal: AbortSignal; onCommit: () => void }) => Promise<DataRecord>;
    portalContainer?: HTMLElement | null;
}
interface ArtifactBase { key: string; callId: string; runId: string; hash: string; savedId?: string; dismissed?: boolean; editorInstanceId?: string; sourceFingerprint?: string }
export interface HttpArtifact extends ArtifactBase { kind: 'http'; envelope: AgentHttpAccessDraftEnvelope }
export interface BindingArtifact extends ArtifactBase { kind: 'binding'; envelope: AgentDataBindingDraftEnvelope; uncertainWrite?: boolean; learned?: number; learningFailed?: boolean }
export interface DashboardArtifact extends ArtifactBase { kind: 'dashboard'; envelope: AgentDashboardDraftEnvelope; uncertainWrite?: boolean; undone?: boolean; approved?: boolean }
export interface DashboardDesignArtifact extends ArtifactBase { kind: 'dashboard-design'; design: AgentDashboardDesignArtifact; uncertainWrite?: boolean; undone?: boolean; approved?: boolean }
export interface CustomArtifact extends ArtifactBase { kind: 'custom'; envelope: CustomDraftEnvelope; uncertainWrite?: boolean }
export interface CombinationArtifact extends ArtifactBase { kind: 'combination'; envelope: CombinationDraftEnvelope; uncertainWrite?: boolean }
export type AgentArtifact = HttpArtifact | BindingArtifact | DashboardArtifact | DashboardDesignArtifact | CustomArtifact | CombinationArtifact;
export interface DashboardRefinement {
    artifactKey: string;
    candidateKey: DashboardCandidateKey;
    dataMode: AgentDashboardDataMode;
    candidateCount: 2 | 3;
    hostKey: string;
}
export interface ConversationDraft {
    ownerKey?: string;
    text: string;
    componentReference?: AgentComposerComponent;
    selectedData?: AgentDataSelection;
}
export interface AgentSnapshot {
    retryNotice?: string;
    retryPrompt?: string;
    localDrafts: Record<string, ConversationDraft>;
    draftKey: string;
    draftText: string;
    selectedData?: AgentDataSelection;
    conversationTitle: string;
    archivedAt?: string | null;
    visible: boolean; submitting: boolean; executing: boolean; stopping: boolean; approving: boolean; restoring: boolean; loadingHistory: boolean; hasEarlier: boolean;
    messages: readonly AgentMessage[]; run: AgentRunResponse | null; conversationId: string | null; error: string;
    pending: CreateAgentRunRequest | null; uncertain: boolean; artifact: AgentArtifact | null; applyingArtifact: boolean;
    composerDraft?: { id: string; text: string };
    componentReference?: AgentComposerComponent;
    dashboardRefinement?: DashboardRefinement;
    execution: AgentExecutionResponse | null; loadingExecution: boolean; executionError: string;
    continuing: boolean; continuationError: string; continuationStopped: string | null; pendingContinuation: PendingAgentContinuation | null;
}
export interface AgentStorage {
    getItem: (key: string) => string | null;
    setItem: (key: string, value: string) => void;
    removeItem: (key: string) => void;
}
