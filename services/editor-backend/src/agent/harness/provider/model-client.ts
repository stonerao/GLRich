import type { AgentMessageUsage } from '@w3d/contracts/schemas';
import { normalizeUsage } from '../session/message-projection';
import { adapterFor } from './protocol';
import type { ProtocolRequest } from './protocol/types';
import { checkModalities } from './model-capability';
import {
  MISSING_MODALITY_CODE,
  type ChatClientResult,
} from './chat-completions-client';
import type { ClassifiedProviderError } from './error-classification';
import { executeWithRetry } from './retry-executor';
import { fitInputBudget, type InputBudgetSettings } from '../context/input-budget';

/**
 * 按**协议**分派的模型客户端。
 *
 * ## 为什么要有这一层
 *
 * 模型管理里每条模型自己声明协议（OpenAI 兼容 / Anthropic）。调用方（Agent 主循环）
 * 不该出现 `if (protocol === 'anthropic')` 这种分支 —— 那样每加一种协议就要改一遍
 * 主循环。这里把"协议差异"收敛成一次适配器查找，其余（超时、重试、模态校验、
 * usage 归一化）全部共用：
 *
 * ```
 * callModel ──┬─ 模态校验（发送前，拦住静默降级）
 *             ├─ adapterFor(protocol).buildHttpRequest()
 *             ├─ executeWithRetry（按错误类别退避，与 OpenAI 路径同一份实现）
 *             └─ adapter.parseResponse() → normalizeUsage
 * ```
 *
 * `callChatCompletions` 保留不动（它是唯一被真机验证过的路径，且有既有测试），
 * 但**新增代码请用 `callModel`**：它同样支持 OpenAI 协议，只是多了一条 Anthropic。
 */

export interface ModelClientOptions extends InputBudgetSettings {
  /** 协议名；未知值按 OpenAI 兼容处理。 */
  protocol: unknown;
  baseUrl: string;
  apiKey: string;
  /** 可注入以便测试；默认全局 fetch。 */
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  /** 重试上限覆盖；默认用按错误类别决定的策略。 */
  maxRetriesOverride?: number;
  /** 注入随机源以保证退避可测。 */
  random?: () => number;
  onRetry?: (info: { attempt: number; delayMs: number; klass: string }) => void;
  /**
   * 该模型**声明**支持的模态。传入后会在发请求**之前**校验 ——
   * 这是唯一能拦住"provider 静默丢弃图像"的位置。
   */
  declaredModalities?: unknown;
}

export interface ModelClientResult extends ChatClientResult {
  protocol: 'openai' | 'anthropic';
  url: string;
  /** 本轮实际携带的模态，便于观测与排障。 */
  modalities: { hasImages: boolean; hasVideo: boolean };
}

export async function callModel(
  request: ProtocolRequest,
  options: ModelClientOptions,
): Promise<ModelClientResult> {
  const adapter = adapterFor(options.protocol);
  const budgeted = fitInputBudget({ messages: request.messages, tools: request.tools, max_tokens: request.maxTokens ?? 4096 }, options);
  const http = adapter.buildHttpRequest({ ...request, messages: budgeted.payload.messages }, {
    baseUrl: options.baseUrl,
    apiKey: options.apiKey,
  });

  const modalities = adapter.detectModalities(budgeted.payload.messages);
  if (options.declaredModalities !== undefined) {
    const capability = checkModalities(options.declaredModalities, modalities);
    if (!capability.ok) {
      throw Object.assign(new Error(capability.message), {
        code: MISSING_MODALITY_CODE,
        missing: capability.missing,
      });
    }
  }

  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? 120_000;

  const executed = await executeWithRetry(async () => {
    const response = await postJson(fetchImpl, http, timeoutMs);
    const json = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw Object.assign(new Error(adapter.extractErrorText(json, response.status)), {
        status: response.status,
      });
    }

    const parsed = adapter.parseResponse(json);
    const usage: AgentMessageUsage | null = parsed.usage
      ? normalizeUsage(parsed.usage.raw ?? null)
      : null;

    return { turn: parsed.turn, usage };
  }, options);

  const lastError: ClassifiedProviderError | undefined = executed.lastError;
  return {
    turn: executed.result.turn,
    usage: executed.result.usage,
    attempts: executed.attempts,
    lastError,
    protocol: adapter.protocol,
    url: http.url,
    modalities,
    inputBudget: budgeted.report,
  };
}

async function postJson(
  fetchImpl: typeof fetch,
  http: { url: string; headers: Record<string, string>; body: unknown },
  timeoutMs: number,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort('timeout'), timeoutMs);
  try {
    return await fetchImpl(http.url, {
      method: 'POST',
      headers: http.headers,
      body: JSON.stringify(http.body),
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}
