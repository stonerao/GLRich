import type { AgentToolCall, AgentMessageUsage } from '@w3d/contracts/schemas';
import { normalizeUsage } from '../session/message-projection';
import type { ModelTurn } from '../loop/termination';
import type { ProviderMessage } from '../session/message-log.types';
import type { ClassifiedProviderError } from './error-classification';
import { checkModalities } from './model-capability';
import { executeWithRetry } from './retry-executor';
import { fitInputBudget, type InputBudgetReport, type InputBudgetSettings } from '../context/input-budget';

/**
 * 原生 tool calling 的 provider 客户端。
 *
 * ## 为什么是新模块而不是改 `ai.service.ts`
 *
 * 那个文件 4000+ 行，**完全没有原生 tool calling**（无 `tools` / `tool_choice` /
 * `tool_calls` / `reasoning_content`），靠提示词让模型吐 JSON 再宽松解析。
 * 在它里面加一条并行的通路只会让那个文件更难拆。
 *
 * 因此这里给 Harness 一个**聚焦、可单测、可脱网测试**的客户端：
 * 请求构造、响应解析、错误分类、重试全部独立，`fetch` 可注入。
 *
 * ## 它依赖的三个已有成果
 *
 * - `toWireJsonSchema`（M1）：工具参数由 zod 生成，且注册时已校验不含被静默丢弃的约束；
 * - `classifyProviderError` / `computeBackoff`（M3）：容量类 502/503/504 走几十秒级退避；
 * - `normalizeUsage`（M1）：两种缓存字段形状都认，成本核算才准确。
 */

export interface ChatCompletionsTool {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: unknown;
  };
}

export interface ChatCompletionsRequest {
  model: string;
  messages: ProviderMessage[];
  tools?: ChatCompletionsTool[];
  toolChoice?: 'auto' | 'none' | 'required';
  temperature?: number;
  maxTokens?: number;
  /** DeepSeek 的思考模式开关；OpenAI 兼容端可能忽略。 */
  thinking?: boolean;
}

export interface BuildRequestOptions {
  /** 覆盖默认值。 */
  temperature?: number;
  maxTokens?: number;
}

export const DEFAULT_TEMPERATURE = 0.2;
export const DEFAULT_MAX_TOKENS = 4096;

/**
 * 构造 chat/completions 请求体。
 *
 * 刻意不做的两件事：
 * - **不重排 messages**：顺序与内容由消息日志决定（M0 的"原样"不变量）；
 * - **不加工 content**：`tool_calls` / `reasoning_content` 原样搬运，
 *   重新序列化会破坏回放契约。
 */
export function buildChatCompletionsBody(
  request: ChatCompletionsRequest,
  options: BuildRequestOptions = {},
): Record<string, unknown> {
  const body: Record<string, unknown> = {
    model: request.model,
    messages: request.messages,
    temperature: request.temperature ?? options.temperature ?? DEFAULT_TEMPERATURE,
    max_tokens: request.maxTokens ?? options.maxTokens ?? DEFAULT_MAX_TOKENS,
  };

  if (request.tools?.length) {
    body.tools = request.tools;
    body.tool_choice = request.toolChoice ?? 'auto';
  }

  if (request.thinking !== undefined) {
    // DeepSeek 用这个字段切换思考模式；不支持的端会忽略未知字段
    body.thinking = { type: request.thinking ? 'enabled' : 'disabled' };
  }

  return body;
}

export interface ParsedChatResponse {
  turn: ModelTurn;
  usage: AgentMessageUsage | null;
}

/**
 * 解析 chat/completions 响应。
 *
 * 三个关键点：
 * 1. **`finish_reason` 原样带出** —— 它是循环终止的唯一判据（M8），
 *    解析层绝不能"看内容猜状态"；
 * 2. **`reasoning_content` 保留** —— thinking 模式下不回传会 400；
 * 3. 空 `content` 是**合法**的（实测：`200` + 空 content + `finish_reason:"stop"`）。
 */
export function parseChatCompletionsResponse(json: unknown): ParsedChatResponse {
  const root = json as {
    choices?: Array<{
      finish_reason?: unknown;
      message?: {
        content?: unknown;
        reasoning_content?: unknown;
        tool_calls?: unknown;
      };
    }>;
    usage?: Record<string, unknown>;
    error?: { message?: unknown; code?: unknown };
  };

  if (root?.error) {
    const message = typeof root.error.message === 'string' ? root.error.message : 'provider 返回错误';
    throw Object.assign(new Error(message), {
      code: typeof root.error.code === 'string' ? root.error.code : undefined,
    });
  }

  const choice = root?.choices?.[0];
  if (!choice) {
    throw Object.assign(new Error('provider 响应缺少 choices[0]'), {
      code: 'AI_OUTPUT_INVALID',
    });
  }

  const message = choice.message ?? {};
  const turn: ModelTurn = {
    // 缺失时用空串：交给 termination 判为"无法识别"并 escalate，
    // 而不是在这里替它猜一个 'stop'（那会把异常当成正常结束）
    finishReason: typeof choice.finish_reason === 'string' ? choice.finish_reason : '',
    content: typeof message.content === 'string' ? message.content : null,
    reasoningContent:
      typeof message.reasoning_content === 'string' ? message.reasoning_content : null,
    toolCalls: parseToolCalls(message.tool_calls),
    usage: root.usage ?? null,
  };

  return { turn, usage: normalizeUsage(root.usage ?? null) };
}

/** 工具调用原样解析，`arguments` 保持字符串。 */
function parseToolCalls(value: unknown): AgentToolCall[] | undefined {
  if (!Array.isArray(value) || value.length === 0) return undefined;
  return value.map((item) => {
    const call = item as {
      id?: unknown;
      type?: unknown;
      function?: { name?: unknown; arguments?: unknown };
    };
    const args = call.function?.arguments;
    return {
      id: typeof call.id === 'string' ? call.id : `call-${Math.random().toString(36).slice(2, 10)}`,
      type: 'function' as const,
      function: {
        name: typeof call.function?.name === 'string' ? call.function.name : '',
        // arguments 必须是字符串：若 provider 给了对象，序列化回去会破坏
        // "原样"语义，因此这里只在字符串时采用，否则退化为空对象字面量
        arguments: typeof args === 'string' ? args : JSON.stringify(args ?? {}),
      },
    };
  });
}

export interface ChatCompletionsClientOptions extends InputBudgetSettings {
  baseUrl: string;
  apiKey: string;
  /** 可注入以便测试；默认全局 fetch。 */
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  /** 重试上限覆盖；默认用 M3 按错误类别决定的策略。 */
  maxRetriesOverride?: number;
  /** 注入随机源以保证退避可测。 */
  random?: () => number;
  onRetry?: (info: { attempt: number; delayMs: number; klass: string }) => void;
  /**
   * 该模型**声明**支持的模态。
   *
   * 传入后会在发请求**之前**校验；不足时直接抛错而不发出调用 ——
   * 因为某些 provider 对不支持的模态会静默降级（把图换成占位文本，
   * 不报错也不丢弃），一旦发出去就没有信号可查了。
   */
  declaredModalities?: unknown;
}

/** 模态不足时抛出的错误码，便于上层区分"配置问题"与"上游故障"。 */
export const MISSING_MODALITY_CODE = 'AI_MODEL_MISSING_MODALITY';

export interface ChatClientResult {
  turn: ModelTurn;
  usage: AgentMessageUsage | null;
  attempts: number;
  inputBudget?: InputBudgetReport;
  /** 最后一次错误分类，便于观测。 */
  lastError?: ClassifiedProviderError;
}

/**
 * 调用 chat/completions，按 M3 的策略重试。
 *
 * 重试按**错误类别**决定尝试次数与退避：容量类需要 60 秒级窗口
 * （实测中转站出现过连续 30 秒以上的 502 风暴），超时/网络类秒级足够。
 *
 * 重试循环本身在 `executeWithRetry` 里 —— 协议适配层与它共用同一份实现，
 * 这里只负责"发一次请求"。
 */
export async function callChatCompletions(
  request: ChatCompletionsRequest,
  options: ChatCompletionsClientOptions,
): Promise<ChatClientResult> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? 120_000;
  const url = resolveChatCompletionsUrl(options.baseUrl);
  const budgeted = fitInputBudget(buildChatCompletionsBody(request), options);
  const body = budgeted.payload;

  // 发送前的能力校验：这是唯一能拦住"静默降级"的位置
  if (options.declaredModalities !== undefined) {
    const requirement = detectRequestModalities(body.messages as ProviderMessage[]);
    const capability = checkModalities(options.declaredModalities, requirement);
    if (!capability.ok) {
      throw Object.assign(new Error(capability.message), {
        code: MISSING_MODALITY_CODE,
        missing: capability.missing,
      });
    }
  }

  const executed = await executeWithRetry(async () => {
    const response = await postJson(fetchImpl, url, options.apiKey, body, timeoutMs);
    const json = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw Object.assign(new Error(extractErrorText(json, response.status)), {
        status: response.status,
      });
    }

    return parseChatCompletionsResponse(json);
  }, options);

  return {
    turn: executed.result.turn,
    usage: executed.result.usage,
    attempts: executed.attempts,
    inputBudget: budgeted.report,
    lastError: executed.lastError,
  };
}

/** 归一化端点：接受 base 或完整路径，避免拼接出 `/v1/v1/...`。 */
export function resolveChatCompletionsUrl(baseUrl: string): string {
  const trimmed = String(baseUrl ?? '').trim().replace(/\/+$/, '');
  if (!trimmed) throw new Error('缺少 provider baseUrl');
  if (/\/chat\/completions$/i.test(trimmed)) return trimmed;
  if (/\/v1$/i.test(trimmed)) return `${trimmed}/chat/completions`;
  return `${trimmed}/v1/chat/completions`;
}

async function postJson(
  fetchImpl: typeof fetch,
  url: string,
  apiKey: string,
  body: unknown,
  timeoutMs: number,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort('timeout'), timeoutMs);
  try {
    return await fetchImpl(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

function extractErrorText(json: unknown, status: number): string {
  const message = (json as { error?: { message?: unknown } })?.error?.message;
  if (typeof message === 'string' && message) return message;
  if (status === 502 || status === 503 || status === 504) return 'Service temporarily unavailable';
  return `provider 返回 HTTP ${status}`;
}

/**
 * 从消息里检测本次调用实际携带了哪些模态。
 *
 * 只看结构化事实（内容分段里有没有 image_url），不猜：
 * 把"用户说了'看图'"当成带图是不对的 —— 真正决定 provider 行为的是
 * 请求体里到底有没有图像分段。
 */
export function detectRequestModalities(
  messages: readonly ProviderMessage[],
): { hasImages: boolean; hasVideo: boolean } {
  let hasImages = false;
  for (const message of messages) {
    if (!Array.isArray(message.content)) continue;
    for (const part of message.content) {
      if (part?.type === 'image_url') hasImages = true;
    }
  }
  // 视频在本项目的消息协议里尚未落地（没有 video 分段类型），
  // 因此恒为 false；等协议扩展后在这里补检测。
  return { hasImages, hasVideo: false };
}
