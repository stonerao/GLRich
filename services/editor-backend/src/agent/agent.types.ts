import type { AgentClarification } from '@w3d/contracts/schemas';

/** Agent 一次运行的生命周期状态。 */
export enum AgentRunStatus {
  CREATED = 'CREATED',
  PLANNING = 'PLANNING',
  AWAITING_CONFIRMATION = 'AWAITING_CONFIRMATION',
  READY = 'READY',
  EXECUTING = 'EXECUTING',
  VERIFYING = 'VERIFYING',
  SUCCEEDED = 'SUCCEEDED',
  FAILED = 'FAILED',
  PAUSED = 'PAUSED',
  CANCELLED = 'CANCELLED',
}

/** Agent 当前请求限定的业务范围。 */
export enum AgentRunScope {
  PROJECT = 'PROJECT',
  PAGE = 'PAGE',
  CHART = 'CHART',
  W3D = 'W3D',
  DATA = 'DATA',
  ASSET = 'ASSET',
  COMPONENT = 'COMPONENT',
}

/** 计划步骤的执行状态。 */
export enum AgentStepStatus {
  PENDING = 'PENDING',
  RUNNING = 'RUNNING',
  AWAITING_CONFIRMATION = 'AWAITING_CONFIRMATION',
  AWAITING_CLIENT = 'AWAITING_CLIENT',
  VERIFYING = 'VERIFYING',
  SUCCEEDED = 'SUCCEEDED',
  FAILED = 'FAILED',
  SKIPPED = 'SKIPPED',
  CANCELLED = 'CANCELLED',
  COMPENSATING = 'COMPENSATING',
  COMPENSATED = 'COMPENSATED',
}

/** 工具步骤的风险等级，用于决定是否需要人工确认。 */
export enum AgentRiskLevel {
  READ = 'READ',
  DRAFT = 'DRAFT',
  WRITE = 'WRITE',
  DESTRUCTIVE = 'DESTRUCTIVE',
}

/** 可持久化并通过 SSE 回放的事件类型。 */
export enum AgentEventType {
  RUN_CREATED = 'RUN_CREATED',
  RUN_STATUS_CHANGED = 'RUN_STATUS_CHANGED',
  PLAN_CREATED = 'PLAN_CREATED',
  STEP_CREATED = 'STEP_CREATED',
  STEP_STATUS_CHANGED = 'STEP_STATUS_CHANGED',
  APPROVAL_REQUIRED = 'APPROVAL_REQUIRED',
  APPROVAL_RESOLVED = 'APPROVAL_RESOLVED',
  CLIENT_TOOL_REQUESTED = 'CLIENT_TOOL_REQUESTED',
  CLIENT_TOOL_RESULT = 'CLIENT_TOOL_RESULT',
  PROGRESS = 'PROGRESS',
  RUN_COMPLETED = 'RUN_COMPLETED',
  RUN_FAILED = 'RUN_FAILED',
  RUN_PAUSED = 'RUN_PAUSED',
}

/** 事务 Outbox 消息的投递状态。 */
export enum AgentOutboxStatus {
  PENDING = 'PENDING',
  PROCESSING = 'PROCESSING',
  PUBLISHED = 'PUBLISHED',
  FAILED = 'FAILED',
  DEAD_LETTER = 'DEAD_LETTER',
}

/** 快照在补偿流程中的用途。 */
export enum AgentSnapshotKind {
  BEFORE = 'BEFORE',
  AFTER = 'AFTER',
  COMPENSATION = 'COMPENSATION',
}

export enum AgentRequestSource {
  GLOBAL_CHAT = 'GLOBAL_CHAT',
  PAGE_SHORTCUT = 'PAGE_SHORTCUT',
  CHART_SHORTCUT = 'CHART_SHORTCUT',
  W3D_SHORTCUT = 'W3D_SHORTCUT',
}

export enum AgentApprovalDecision {
  APPROVE = 'APPROVE',
  REJECT = 'REJECT',
}

/** 工具实际执行位置；客户端工具必须通过带租约的回执协议触发。 */
export type AgentExecutionTarget = 'client' | 'server' | 'manual';

/** 发送给规划模型的组件摘要，禁止包含完整配置和敏感数据。 */
export interface AgentComponentReference {
  id: string;
  name: string;
  type: string;
  exposedProperties?: Array<{
    label: string;
    path: string;
    valueType: 'string' | 'number' | 'boolean' | 'object' | 'any';
    writable: boolean;
  }>;
  hasMoreExposedProperties?: boolean;
}

export interface AgentDataBindingFieldReference {
  path: string;
  label?: string;
}

export interface AgentDataBindingTargetReference {
  target: string;
  label?: string;
}

export interface AgentDataBindingReference {
  componentId: string;
  componentName: string;
  componentType: string;
  baseBindingHash: string;
  sourcePath?: string;
  sourceFields: AgentDataBindingFieldReference[];
  templateTargets: AgentDataBindingTargetReference[];
  currentBindings?: Array<{
    target: string;
    source: string;
    label?: string;
    prefix?: string;
    suffix?: string;
  }>;
  userPrompt?: string;
}

export interface AgentComponentCombinationReference {
  combinationId: string;
  combinationName: string;
  baseDefinitionHash: string;
  replaceCurrent: boolean;
  canvas: {
    width: number;
    height: number;
  };
  components: Array<{
    id: string;
    name: string;
    type: string;
    x: number;
    y: number;
    w: number;
    h: number;
    zIndex?: number;
  }>;
  availableComponents: Array<{
    key: string;
    type: string;
    name: string;
    category?: string;
    description?: string;
  }>;
}

export interface AgentCustomComponentReference {
  componentId: string;
  componentName: string;
  mode: 'generate' | 'repair' | 'migrate-react';
  baseEditorSourceHash: string;
  expectedServerSourceHash: string;
  currentCode: {
    template: string;
    script: string;
    style: string;
    manifest: Record<string, unknown>;
  };
  skillId?: string;
  previewError?: string;
}

/** 请求上下文只允许存放这些定位信息，不承载步骤运行状态。 */
export interface AgentResolutionProfileReference {
  key: string;
  name: string;
  mode: 'base' | 'profile';
  width: number;
  height: number;
}

export interface AgentRunContext {
  resolutionProfile?: AgentResolutionProfileReference;
  componentFingerprint?: string;
  runtimeOnly?: boolean;
  industrial?: { repairing?: boolean; rootRequestId?: string; recovery?: import('./recovery/prompt').RecoveryContext; kind?: 'task'; modelId?: string; round: number; feedback: unknown[]; context?: Record<string, unknown> };
  source: AgentRequestSource;
  attachmentIds?: string[];
  clarification?: { runId: string; option?: string; detail?: string };
  clarificationOriginalRequest?: string;
  selectedComponentIds?: string[];
  referencedComponentId?: string;
  selectedData?: { kind: 'access' | 'model'; key: string; name: string; resourceId?: string };
  editorInstanceId?: string;
  editorKind?: 'project' | 'chart' | 'w3d';
  route?: string;
  currentPanel?: string;
  components?: AgentComponentReference[];
  availableActions?: string[];
  skillIds?: string[];
  locale?: string;
  dataBinding?: AgentDataBindingReference;
  componentCombination?: AgentComponentCombinationReference;
  customComponent?: AgentCustomComponentReference;
  dashboardDesign?: import('./dashboard/design/types').DashboardDesignContinuation;
  /** 大屏编辑器画布尺寸（驾驶舱布局编译需要） */
  canvas?: { width?: number; height?: number };
  /** 规划时页面内容指纹（驾驶舱应用前一致性校验） */
  contentFingerprint?: string;
}

export interface AgentPlanStepDefinition {
  key: string;
  title: string;
  toolName: string;
  riskLevel: AgentRiskLevel;
  dependsOn: string[];
  requiresConfirmation: boolean;
  executionTarget: AgentExecutionTarget;
  input: Record<string, unknown>;
}

/** 计划定义与步骤运行状态分离，状态只保存在 agent_steps。 */
export interface AgentPlanDefinition {
  version: number;
  summary: string;
  steps: AgentPlanStepDefinition[];
  clarification?: AgentClarification;
}

/** 事件载荷保持受控，禁止用它代替 Run 或 Step 的状态列。 */
export interface AgentEventPayload {
  message?: string;
  runStatus?: AgentRunStatus;
  stepStatus?: AgentStepStatus;
  progressPercent?: number;
  toolName?: string;
  errorCode?: string;
  clientCallId?: string;
  planHash?: string;
  approvalDecision?: AgentApprovalDecision;
}

/** Outbox 保存的不可变事件信封。 */
export interface AgentOutboxPayload {
  eventId: string;
  runId: string;
  stepId: string | null;
  eventSeq: string;
  eventType: AgentEventType;
  payload: AgentEventPayload | null;
}
