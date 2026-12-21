import type { AgentClarification } from '@w3d/contracts/schemas'

/** Agent 首版只生成不可执行草案。 */
export type AgentExecutionMode = 'draft_only' | 'read_tools' | 'guarded_tools'

export type AgentRunScope = 'PROJECT' | 'PAGE' | 'CHART' | 'W3D' | 'DATA' | 'ASSET' | 'COMPONENT'

export type AgentRunStatus =
  | 'CREATED'
  | 'PLANNING'
  | 'AWAITING_CONFIRMATION'
  | 'READY'
  | 'EXECUTING'
  | 'VERIFYING'
  | 'SUCCEEDED'
  | 'FAILED'
  | 'PAUSED'
  | 'CANCELLED'

export type AgentRequestSource = 'GLOBAL_CHAT' | 'PAGE_SHORTCUT' | 'CHART_SHORTCUT' | 'W3D_SHORTCUT'

export type AgentEditorKind = 'project' | 'chart' | 'w3d'

export type AgentRiskLevel = 'READ' | 'DRAFT' | 'WRITE' | 'DESTRUCTIVE'

export type AgentExecutionTarget = 'client' | 'server' | 'manual'

export type AgentStepStatus =
  | 'PENDING'
  | 'RUNNING'
  | 'AWAITING_CONFIRMATION'
  | 'AWAITING_CLIENT'
  | 'VERIFYING'
  | 'SUCCEEDED'
  | 'FAILED'
  | 'SKIPPED'
  | 'CANCELLED'
  | 'COMPENSATING'
  | 'COMPENSATED'

export type AgentEventType =
  | 'RUN_CREATED'
  | 'RUN_STATUS_CHANGED'
  | 'PLAN_CREATED'
  | 'STEP_CREATED'
  | 'STEP_STATUS_CHANGED'
  | 'APPROVAL_REQUIRED'
  | 'APPROVAL_RESOLVED'
  | 'CLIENT_TOOL_REQUESTED'
  | 'CLIENT_TOOL_RESULT'
  | 'PROGRESS'
  | 'RUN_COMPLETED'
  | 'RUN_FAILED'
  | 'RUN_PAUSED'

export interface AgentExposedProperty {
  label: string
  path: string
  valueType: 'string' | 'number' | 'boolean' | 'object' | 'any'
  writable: boolean
}

export interface AgentComponentReference {
  id: string
  name: string
  type: string
  exposedProperties?: AgentExposedProperty[]
  hasMoreExposedProperties?: boolean
}

export interface AgentDataBindingReference {
  componentId: string
  componentName: string
  componentType: string
  baseBindingHash: string
  sourcePath?: string
  sourceFields: Array<{ path: string; label?: string }>
  templateTargets: Array<{ target: string; label?: string }>
  currentBindings?: Array<{
    target: string
    source: string
    label?: string
    prefix?: string
    suffix?: string
  }>
  userPrompt?: string
}

export interface AgentComponentCombinationReference {
  combinationId: string
  combinationName: string
  baseDefinitionHash: string
  replaceCurrent: boolean
  canvas: { width: number; height: number }
  components: Array<{
    id: string
    name: string
    type: string
    x: number
    y: number
    w: number
    h: number
    zIndex?: number
  }>
  availableComponents: Array<{
    key: string
    type: string
    name: string
    category?: string
    description?: string
  }>
}

export interface AgentCustomComponentReference {
  componentId: string
  componentName: string
  mode: 'generate' | 'repair' | 'migrate-react'
  baseEditorSourceHash: string
  expectedServerSourceHash: string
  currentCode: {
    template: string
    script: string
    style: string
    manifest: Record<string, unknown>
  }
  previewError?: string
}

/** 项目页面清单条目：左侧页面树的轻量投影，只带定位信息。 */
export interface AgentPageReference {
  id: string
  pageUid: string
  name: string
  isHome?: number
  pageRole?: 'display' | 'control'
}

export interface AgentResolutionProfileReference {
  key: string
  name: string
  mode: 'base' | 'profile'
  width: number
  height: number
}

/**
 * 发送给规划器的轻量上下文。
 * 后端开启了 forbidNonWhitelisted，不能附带组件完整配置或其他临时字段。
 */
export interface AgentDataSelection { kind: 'access' | 'model'; key: string; name: string; resourceId?: string }

export interface AgentRunRequestContext {
  clarification?: AgentClarificationReply
  resolutionProfile?: AgentResolutionProfileReference
  componentFingerprint?: string
  /** 运行态助手只允许已注册的工业运行工具，不提供配置编辑动作。 */
  runtimeOnly?: boolean
  embeddedScenes?: Array<{ componentId: string; name: string; blueprintRef?: string; namespace: string; features: string[]; contentHash: string; editable?: boolean; components?: AgentComponentReference[] }>
  dashboardDesign?: {
    runId: string
    answers: Record<string, string>
    candidateKey?: 'A' | 'B' | 'C'
    dataMode?: 'pending' | 'sample'
    candidateCount?: 2 | 3
  }
  source: AgentRequestSource
  editorKind?: AgentEditorKind
  route?: string
  currentPanel?: string
  selectedComponentIds?: string[]
  referencedComponentId?: string
  selectedData?: AgentDataSelection
  components?: AgentComponentReference[]
  /** 项目页面清单：模型据此回答「有哪些页面」并按名称引用，切换由客户端确定性解析 */
  pages?: AgentPageReference[]
  availableActions?: string[]
  skillIds?: string[]
  editorInstanceId?: string
  locale?: string
  dataBinding?: AgentDataBindingReference
  componentCombination?: AgentComponentCombinationReference
  customComponent?: AgentCustomComponentReference
  /** 大屏画布尺寸（驾驶舱布局编译需要） */
  canvas?: { width?: number; height?: number }
  /** 规划时页面内容指纹（驾驶舱应用前一致性校验） */
  contentFingerprint?: string
}

export interface CreateAgentRunRequest {
  /** UUID；同一用户重试时必须保持不变。 */
  clientRequestId: string
  input: string
  scope: AgentRunScope
  projectId?: string
  conversationId?: string
  /** 可选：本次任务使用的模型条目 id；不传 = 平台「当前使用」的模型。 */
  modelId?: string
  desktopSkillId?: string
  attachmentIds?: string[]
  pageUid?: string
  baseRevision?: number
  context?: AgentRunRequestContext
}

export type AgentAttachmentStatus = 'STORED' | 'PENDING_PARSE' | 'PARSING' | 'READY' | 'FAILED'

export type AgentAttachmentType = 'IMAGE' | 'PDF' | 'DOCX' | 'TEXT' | 'CSV' | 'JSON' | 'SPREADSHEET'

export interface AgentAttachmentResponse {
  id: string
  projectId: string | null
  conversationId: string | null
  runId: string | null
  originalName: string
  extension: string
  mimeType: string
  fileType: AgentAttachmentType
  fileSize: number
  sha256: string
  status: AgentAttachmentStatus
  extractedTextLength: number
  parseError: string | null
  parserVersion: string | null
  createdAt: string
  updatedAt: string
}

export interface UploadAgentAttachmentsResponse {
  items: AgentAttachmentResponse[]
}

export interface UploadAgentAttachmentsMeta {
  projectId?: string
  conversationId?: string
  runId?: string
}

export interface AgentPlanStep {
  key: string
  title: string
  toolName: string
  riskLevel: AgentRiskLevel
  dependsOn: string[]
  requiresConfirmation: boolean
  executionTarget: AgentExecutionTarget
  input: Record<string, unknown>
  /** READ、DRAFT 或已具备快照/CAS 的 WRITE 客户端工具可为 true。 */
  executable: boolean
}

export interface AgentPlan {
  version: number
  summary: string
  steps: AgentPlanStep[]
  clarification?: AgentClarification
}

export interface AgentClarificationReply {
  runId: string
  option?: string
  detail?: string
}

export interface AgentRunError {
  code: string | null
  message: string | null
}

export interface AgentRunResponse {
  editorInstanceId?: string | null
  referencedComponentId?: string
  resolutionProfile?: AgentResolutionProfileReference
  contentFingerprint?: string
  runtimeOnly?: boolean
  runtimeContextKey?: string | null
  id: string
  clientRequestId: string
  scope: AgentRunScope
  executionMode: AgentExecutionMode
  status: AgentRunStatus
  input: string
  projectId: string | null
  conversationId: string | null
  pageUid: string | null
  baseRevision: string | null
  planHash: string | null
  approvedPlanHash: string | null
  approvedAt: string | null
  plan: AgentPlan | null
  resultSummary: string | null
  error: AgentRunError | null
  lastEventSeq: string
  createdAt: string
  updatedAt: string
  startedAt: string | null
  completedAt: string | null
}

export interface CreateAgentRunResponse extends AgentRunResponse {
  /** true 表示命中 clientRequestId 对应的既有 Run。 */
  replayed: boolean
}

export interface AgentStepExecution {
  id: string
  key: string
  position: number
  toolName: string
  riskLevel: AgentRiskLevel
  status: AgentStepStatus
  clientCallId: string | null
  result: Record<string, unknown> | null
  errorCode: string | null
  errorMessage: string | null
  startedAt: string | null
  completedAt: string | null
}
export interface AgentExecutionResponse {
  run: AgentRunResponse
  steps: AgentStepExecution[]
  continuation: { nextAttempt?: number; repair?: boolean; attempts?: { key: string; reason: string }[]; rootRequestId?: string; prompt?: string; kind: 'industrial-query' | 'task' | null; clientRequestId: string; stopped: string | null; editorInstanceId: string | null }
}
export interface ContinueAgentTaskRequest { baseRevision?: number; context: AgentRunRequestContext }
export interface AgentContinuationResponse { run: AgentRunResponse | null; stopped: string | null }
export interface PendingAgentContinuation {
  parentRunId: string
  clientRequestId: string
  kind: 'industrial-query' | 'task'
  request: ContinueAgentTaskRequest
}

export interface AgentEventPayload {
  message?: string
  runStatus?: AgentRunStatus
  stepStatus?: AgentStepStatus
  progressPercent?: number
  toolName?: string
  errorCode?: string
  clientCallId?: string
  planHash?: string
  approvalDecision?: 'APPROVE' | 'REJECT'
}

export interface ResolveAgentApprovalRequest {
  planHash: string
  decision: 'APPROVE' | 'REJECT'
}

export interface ClaimAgentClientStepRequest {
  clientInstanceId: string
}

export type AgentClientDispatchStatus = 'DISPATCHED' | 'BUSY' | 'BLOCKED' | 'COMPLETED'

export interface AgentClientToolCall {
  id: string
  runId: string
  stepKey: string
  callId: string
  toolName: string
  riskLevel: AgentRiskLevel
  executionTarget: AgentExecutionTarget
  baseRevision: string | null
  input: Record<string, unknown>
  leaseExpiresAt: string
}

export interface AgentClientDispatchResponse {
  status: AgentClientDispatchStatus
  runStatus: AgentRunStatus
  blockedReason: string | null
  step: AgentClientToolCall | null
}

export interface CompleteAgentClientStepRequest {
  clientInstanceId: string
  clientCallId: string
  success: boolean
  result?: Record<string, unknown>
  errorCode?: string
  errorMessage?: string
}

export interface CompleteAgentClientStepResponse {
  runStatus: AgentRunStatus
  stepStatus: AgentStepStatus
  callId: string
}

export interface AgentEventResponse {
  id: string
  runId: string
  stepId: string | null
  /** Run 内单调递增的序号，可作为断线续传游标。 */
  seq: string
  type: AgentEventType
  data: AgentEventPayload | null
  createdAt: string
}

export interface AgentEventQuery {
  after?: string
  limit?: number
}

export interface AgentEventPageResponse {
  items: AgentEventResponse[]
  /** 全范围已提交事件总数，与本页上界来自同一快照；bigint 用字符串传输。 */
  total: string
  nextAfter: string
  hasMore: boolean
}

/** 后端兼容层的统一响应信封；拦截器也可能直接返回 data。 */
export interface AgentApiEnvelope<T> {
  code: number
  success: boolean
  message: string
  data: T
  timestamp: number
}

// ---------------------------------------------------------------------------
// Harness 会话与消息日志（M0）
// ---------------------------------------------------------------------------

export type AgentMessageRole = 'system' | 'user' | 'assistant' | 'tool'

/** 原样内容分段；图像只保存引用信息，不做编码转换。 */
export type AgentMessagePart =
  | { type: 'text'; text: string }
  | {
      type: 'image'
      mimeType: string
      url?: string
      dataUrl?: string
      fileId?: string
      detail?: 'low' | 'high' | 'original' | 'auto'
    }

export interface AgentToolCall {
  id: string
  type: 'function'
  function: { name: string; arguments: string }
}

export interface AgentMessageUsage {
  promptTokens?: number
  completionTokens?: number
  totalTokens?: number
  /** 归一化后的缓存命中 token（兼容 OpenAI 与 DeepSeek 两种字段形状）。 */
  cachedTokens?: number
  reasoningTokens?: number
  raw?: Record<string, unknown>
}

export interface AgentConversationResponse {
  activeRunId?: string | null
  archivedAt?: string | null
  id: string
  title: string
  projectId: string | null
  messageSeq: string
  createdAt: string
  updatedAt: string
}

export interface AgentMessageResponse {
  id: string
  seq: string
  role: AgentMessageRole
  content: string | null
  parts: AgentMessagePart[] | null
  toolCalls: AgentToolCall[] | null
  toolCallId: string | null
  reasoningContent: string | null
  finishReason: string | null
  usage: AgentMessageUsage | null
  attachmentIds: string[] | null
  runId: string | null
  createdAt: string
}

export interface CreateAgentConversationRequest {
  title?: string
  projectId?: string
}

export interface AgentMessageQuery {
  /** 回放游标：只返回 seq 大于该值的消息。 */
  after?: string
  /** 向前翻页；latest 读取最近一页，返回值仍按 seq 升序。 */
  before?: string
  limit?: number
}
