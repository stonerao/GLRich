export {
  classifyProviderError,
} from './error-classification';
export type {
  ClassifiedProviderError,
  ProviderErrorClass,
} from './error-classification';

export {
  RETRY_POLICIES,
  computeBackoff,
  estimateRetryWindowMs,
  shouldRetry,
} from './retry-policy';
export type { BackoffOptions, RetryPolicy } from './retry-policy';

export {
  KNOWN_MODEL_PRICES,
  addCosts,
  cacheLeverageRatio,
  computeCost,
  lookupModelPrice,
} from './cost';
export type { CostBreakdown, ModelPrice } from './cost';

export { AgentBudget, DEFAULT_BUDGET_LIMITS } from '../session/budget';
export type {
  BudgetConsumeReason,
  BudgetLimits,
  BudgetOptions,
  BudgetSnapshot,
  ExhaustionCause,
} from '../session/budget';

export {
  MISSING_MODALITY_CODE,
  callChatCompletions,
  resolveChatCompletionsUrl,
} from './chat-completions-client';
export type {
  ChatClientResult,
  ChatCompletionsClientOptions,
  ChatCompletionsRequest,
  ChatCompletionsTool,
} from './chat-completions-client';

export { executeWithRetry } from './retry-executor';
export type { RetryExecutorOptions, RetryExecutorResult } from './retry-executor';

/** 按协议分派的模型客户端（新增调用请用它，而不是 `callChatCompletions`）。 */
export { callModel } from './model-client';
export type { ModelClientOptions, ModelClientResult } from './model-client';

export { adapterFor, openAIAdapter, anthropicAdapter } from './protocol';
export type {
  ProtocolAdapter,
  ProtocolHttpRequest,
  ProtocolRequest,
  ProtocolResponse,
  ProtocolUsage,
} from './protocol';
export {
  ANTHROPIC_API_VERSION,
  ANTHROPIC_DEFAULT_MAX_TOKENS,
  mapAnthropicStopReason,
  resolveAnthropicMessagesUrl,
  toAnthropicMessages,
} from './protocol';
