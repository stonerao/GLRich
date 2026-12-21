/**
 * Harness 消息日志的类型定义。
 *
 * 设计约束（对应计划文档 §1 不变量 2）：
 * 消息必须"原样保留、绝不重建"。因此这里的每个字段都是对
 * provider 原始载荷的**搬运**，不做归一化、不做字段裁剪、不做重命名。
 */

export type AgentMessageRole = 'system' | 'user' | 'assistant' | 'tool';

/**
 * 原样保真的内容分段。
 * 图像只保存引用信息（fileId 或 dataUrl），不在此做编码转换。
 */
export type AgentMessagePart =
  | { type: 'text'; text: string }
  | {
      type: 'image';
      mimeType: string;
      /** 外链 URL（http/https）。 */
      url?: string;
      /** inline data URL（`data:image/png;base64,...`）。 */
      dataUrl?: string;
      /** Files API 的 fileId，仅 Responses API 路径可用，Chat Completions 不识别。 */
      fileId?: string;
      detail?: 'low' | 'high' | 'original' | 'auto';
    };

/** provider 返回的 tool_call 原文。`arguments` 是字符串，必须逐字保留。 */
export interface AgentToolCall {
  id: string;
  type: 'function';
  function: {
    name: string;
    arguments: string;
  };
}

/**
 * token 用量。字段名同时兼容 OpenAI 形状与 DeepSeek 形状：
 * - OpenAI：`prompt_tokens_details.cached_tokens`
 * - DeepSeek：`prompt_cache_hit_tokens` / `prompt_cache_miss_tokens`
 * 归一化后的值放顶层字段，`raw` 保留原始对象以便追溯。
 */
export interface AgentMessageUsage {
  promptTokens?: number;
  completionTokens?: number;
  totalTokens?: number;
  /** 归一化后的缓存命中 token（两种 provider 形状已对齐到此字段）。 */
  cachedTokens?: number;
  reasoningTokens?: number;
  raw?: Record<string, unknown>;
}

export interface AppendAgentMessageInput {
  conversationId: string;
  runId?: string | null;
  role: AgentMessageRole;
  content?: string | null;
  parts?: AgentMessagePart[] | null;
  toolCalls?: AgentToolCall[] | null;
  /** role='tool' 时与 assistant 的 tool_call.id 配对。 */
  toolCallId?: string | null;
  /** thinking 模式下必须回传，否则 provider 返回 400。 */
  reasoningContent?: string | null;
  finishReason?: string | null;
  usage?: AgentMessageUsage | null;
  attachmentIds?: string[] | null;
  idempotencyKey?: string | null;
}

/**
 * 投影给 provider 的消息形状。
 * 只包含 provider 认识的角色与字段，不夹带内部列（seq/runId/conversationId 等）。
 */
export interface ProviderMessage {
  role: AgentMessageRole;
  content: string | ProviderContentPart[] | null;
  tool_calls?: AgentToolCall[];
  tool_call_id?: string;
  reasoning_content?: string;
}

export type ProviderContentPart =
  | { type: 'text'; text: string }
  | { type: 'image_url'; image_url: { url: string; detail?: string } };

/** 投影所需的最小行形状，避免纯函数依赖 TypeORM 实体。 */
export interface MessageLogRow {
  role: AgentMessageRole;
  content: string | null;
  parts: AgentMessagePart[] | null;
  toolCalls: AgentToolCall[] | null;
  toolCallId: string | null;
  reasoningContent: string | null;
}
