export type InputTokenEstimator = 'utf8-bytes' | 'utf8-half-bytes';

export interface InputBudgetSettings {
  contextTokens?: number;
  inputTokenEstimator?: InputTokenEstimator;
  inputReserveTokens?: number;
  imageTokenEstimate?: number;
}

export const DEFAULT_INPUT_BUDGET = Object.freeze({
  contextTokens: 32768,
  inputTokenEstimator: 'utf8-bytes' as const,
  inputReserveTokens: 1024,
  imageTokenEstimate: 4096,
});

export interface InputBudgetReport {
  estimated: true;
  estimator: InputTokenEstimator;
  contextTokens: number;
  outputReserveTokens: number;
  extraReserveTokens: number;
  availableInputTokens: number;
  estimatedInputTokens: number;
  images: number;
  originalMessages: number;
  retainedMessages: number;
  droppedRounds: number;
}

export class InputBudgetExceededError extends Error {
  readonly code = 'AI_INPUT_BUDGET_EXCEEDED';
  readonly status = 413;
  constructor(readonly budget: InputBudgetReport) {
    super(
      `当前输入估算 ${budget.estimatedInputTokens} Token，超过可用输入预算 ${budget.availableInputTokens} Token。最近一轮、规则及工具定义保持完整；请分批处理组件或资料、减少附件，或在模型管理中校准上下文窗口及预留。`,
    );
    this.name = 'InputBudgetExceededError';
  }
}

interface BudgetMessage {
  role: string;
  [key: string]: unknown;
}

/** 只为计量生成临时表示；原消息、tool_calls 与 reasoning_content 均不重建。 */
function estimate(value: unknown, settings: Required<InputBudgetSettings>) {
  let images = 0;
  const serialized =
    JSON.stringify(value, (_key: string, item: unknown) => {
      const part =
        item && typeof item === 'object'
          ? (item as { type?: string; image_url?: { detail?: unknown } })
          : null;
      if (part?.type === 'image_url' && part.image_url) {
        images++;
        return {
          type: 'image_url',
          image_url: { detail: part.image_url.detail },
        };
      }
      return item;
    }) || '';
  const divisor = settings.inputTokenEstimator === 'utf8-half-bytes' ? 2 : 1;
  return {
    tokens:
      Math.ceil(Buffer.byteLength(serialized, 'utf8') / divisor) +
      images * settings.imageTokenEstimate,
    images,
  };
}

/** 按完整 user 轮次移除最旧历史；最新轮次装不下时拒发，不截正文或工具回执。 */
export function fitInputBudget<T extends Record<string, unknown>>(
  payload: T,
  options: InputBudgetSettings = {},
): { payload: T; report: InputBudgetReport } {
  const settings = {
    contextTokens: options.contextTokens ?? DEFAULT_INPUT_BUDGET.contextTokens,
    inputTokenEstimator:
      options.inputTokenEstimator ?? DEFAULT_INPUT_BUDGET.inputTokenEstimator,
    inputReserveTokens:
      options.inputReserveTokens ?? DEFAULT_INPUT_BUDGET.inputReserveTokens,
    imageTokenEstimate:
      options.imageTokenEstimate ?? DEFAULT_INPUT_BUDGET.imageTokenEstimate,
  };
  const messages = payload.messages as BudgetMessage[];
  const costs = messages.map((message) => {
    const cost = estimate(message, settings);
    return { ...cost, tokens: cost.tokens + 32 };
  });
  const fixedInput: Record<string, unknown> = { ...payload };
  for (const field of [
    'messages',
    'model',
    'stream',
    'temperature',
    'max_tokens',
    'max_completion_tokens',
  ])
    delete fixedInput[field];
  const fixed = estimate(fixedInput, settings);
  const outputReserveTokens = Number(
    payload.max_tokens ?? payload.max_completion_tokens ?? 4096,
  );
  const availableInputTokens = Math.max(
    0,
    settings.contextTokens - outputReserveTokens - settings.inputReserveTokens,
  );
  let tokens =
    fixed.tokens + costs.reduce((total, cost) => total + cost.tokens, 0);
  let images =
    fixed.images + costs.reduce((total, cost) => total + cost.images, 0);
  const rounds: number[][] = [];
  for (let index = 0; index < messages.length; index++) {
    if (messages[index].role === 'system') continue;
    if (messages[index].role === 'user') rounds.push([]);
    rounds.at(-1)?.push(index);
  }
  const removed = new Set<number>();
  let droppedRounds = 0;
  for (const round of rounds.slice(0, -1)) {
    if (tokens <= availableInputTokens) break;
    for (const index of round) {
      removed.add(index);
      tokens -= costs[index].tokens;
      images -= costs[index].images;
    }
    droppedRounds++;
  }
  const report: InputBudgetReport = {
    estimated: true,
    estimator: settings.inputTokenEstimator,
    contextTokens: settings.contextTokens,
    outputReserveTokens,
    extraReserveTokens: settings.inputReserveTokens,
    availableInputTokens,
    estimatedInputTokens: tokens,
    images,
    originalMessages: messages.length,
    retainedMessages: messages.length - removed.size,
    droppedRounds,
  };
  if (tokens > availableInputTokens) throw new InputBudgetExceededError(report);
  return {
    payload: removed.size
      ? {
          ...payload,
          messages: messages.filter((_message, index) => !removed.has(index)),
        }
      : payload,
    report,
  };
}
