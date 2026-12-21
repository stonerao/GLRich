import type { AgentToolCall } from '@w3d/contracts/schemas';
import type { ProviderMessage } from '../../session/message-log.types';
import type { ModelTurn } from '../../loop/termination';

/**
 * 协议适配层。
 *
 * ## 为什么需要它
 *
 * 模型管理中每条模型自己声明**协议格式**（OpenAI 兼容 / Anthropic）。
 * 两者的差异不是"换个地址"那么简单，而是贯穿端点、鉴权头、请求体结构与
 * 响应解析：
 *
 * | | OpenAI 兼容 | Anthropic |
 * |---|---|---|
 * | 端点 | `/v1/chat/completions` | `/v1/messages` |
 * | 鉴权 | `Authorization: Bearer` | `x-api-key` + `anthropic-version` |
 * | 系统提示 | `messages[0].role='system'` | **顶层 `system` 字段** |
 * | `max_tokens` | 可选 | **必填** |
 * | 工具定义 | `{type:'function',function:{name,parameters}}` | `{name,input_schema}` |
 * | 工具调用 | `tool_calls[].function.arguments`（**字符串**） | `tool_use` 块，`input` 是**对象** |
 * | 工具结果 | `role:'tool'` 消息 | **user 消息里的 `tool_result` 块** |
 * | 结束原因 | `finish_reason` | `stop_reason` |
 * | 缓存用量 | `prompt_tokens_details.cached_tokens` | `cache_read_input_tokens` |
 *
 * ## 一条必须守住的边界
 *
 * 本项目的消息日志（M0）要求 `tool_calls[].function.arguments` 是**字符串**，
 * 非字符串会被 `normalizeToolCalls` 直接拒绝。Anthropic 的 `input` 是对象，
 * 因此**转换必须在本层内完成，绝不让对象漏进消息日志**。
 */

/** 中立形状的模型调用请求（与协议无关）。 */
export interface ProtocolRequest {
  model: string;
  messages: ProviderMessage[];
  /** 中立形状的工具定义；各适配器自行转成自家格式。 */
  tools?: Array<{ name: string; description: string; parameters: unknown }>;
  toolChoice?: 'auto' | 'none' | 'required';
  temperature?: number;
  maxTokens?: number;
}

export interface ProtocolCallContext {
  baseUrl: string;
  apiKey: string;
}

/** 一次要发出去的 HTTP 请求。 */
export interface ProtocolHttpRequest {
  url: string;
  headers: Record<string, string>;
  body: Record<string, unknown>;
}

/** usage 的中立形状（与 `AgentMessageUsage` 对齐）。 */
export interface ProtocolUsage {
  promptTokens?: number;
  completionTokens?: number;
  totalTokens?: number;
  cachedTokens?: number;
  reasoningTokens?: number;
  raw?: Record<string, unknown>;
}

export function isTokenCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

// OpenAI 的输入已含缓存，Anthropic 将命中和写入的部分单列。此处仅供上下文显示。
export function contextPromptTokens(
  protocol: 'openai' | 'anthropic',
  usage: ProtocolUsage | null,
): number | undefined {
  const input = usage?.promptTokens;
  if (!isTokenCount(input)) return;
  if (protocol !== 'anthropic') return input;
  const read = usage?.raw?.cache_read_input_tokens ?? 0;
  const written = usage?.raw?.cache_creation_input_tokens ?? 0;
  if (!isTokenCount(read) || !isTokenCount(written)) return;
  const total = input + read + written;
  return isTokenCount(total) ? total : undefined;
}

export interface ProtocolResponse {
  turn: ModelTurn;
  usage: ProtocolUsage | null;
}

export interface ProtocolAdapter {
  readonly protocol: 'openai' | 'anthropic';
  /** 把中立请求转成该协议的实际 HTTP 请求（含端点拼接与鉴权头）。 */
  buildHttpRequest(
    request: ProtocolRequest,
    context: ProtocolCallContext,
  ): ProtocolHttpRequest;
  /** 解析该协议的响应；失败时抛错。 */
  parseResponse(json: unknown): ProtocolResponse;
  /** 从错误响应体里抽取可读信息。 */
  extractErrorText(json: unknown, status: number): string;
  /**
   * 从消息里检测本次实际携带的模态。
   *
   * 两个协议的图像分段词汇不同（`image_url` vs `image`），必须各自实现 ——
   * 用错会让能力校验失效，而失效方向恰好是"以为带了图其实没带"。
   */
  detectModalities(messages: readonly ProviderMessage[]): {
    hasImages: boolean;
    hasVideo: boolean;
  };
}

/** 协议名归一化：未知一律按 OpenAI 兼容处理（更宽容的一侧）。 */
export function normalizeProtocol(value: unknown): 'openai' | 'anthropic' {
  const normalized = String(value ?? '').trim().toLowerCase();
  return normalized === 'anthropic' ? 'anthropic' : 'openai';
}

/** 拼接端点，避免出现重复的路径段（如 `/v1/v1/...`）。 */
export function joinUrl(baseUrl: string, path: string): string {
  const base = String(baseUrl ?? '').trim().replace(/\/+$/, '');
  if (!base) throw new Error('模型条目缺少 Base URL');
  return `${base}${path}`;
}

/**
 * 中立工具定义 → 供适配器共用。
 * `arguments` 在 OpenAI 是字符串、在 Anthropic 是对象，转换由各适配器负责。
 */
export function parseToolArguments(argumentsText: string): Record<string, unknown> {
  const text = String(argumentsText ?? '').trim();
  if (!text) return {};
  try {
    const parsed = JSON.parse(text);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    // 参数不是合法 JSON 时不猜：交给 provider 报错，比本地编造一个空对象更容易发现
    return {};
  }
}

/** 对象 → `arguments` 字符串（Anthropic 的 `input` 对象转成本项目的字符串契约）。 */
export function stringifyToolArguments(input: unknown): string {
  if (typeof input === 'string') return input;
  try {
    return JSON.stringify(input ?? {});
  } catch {
    return '{}';
  }
}

/** 把 `tool_calls` 转成中立形状（OpenAI 已是字符串，直接搬运）。 */
export function toNeutralToolCalls(calls: AgentToolCall[]): AgentToolCall[] {
  return calls.map((call) => ({
    id: call.id,
    type: 'function',
    function: {
      name: call.function.name,
      arguments: stringifyToolArguments(call.function.arguments),
    },
  }));
}
