import { classifyProviderError, type ClassifiedProviderError } from './error-classification';
import { RETRY_POLICIES, computeBackoff, shouldRetry } from './retry-policy';

/**
 * 「按错误类别重试」的执行器（从 `callChatCompletions` 里抽出来）。
 *
 * 抽出来的唯一原因是协议适配层需要**同一个重试语义**：如果 Anthropic 那条路
 * 另写一份重试，两份的差别迟早会漂移（实测踩过：容量类的退避窗口必须 ≥60 秒，
 * 少一次尝试就会在 502 风暴里被误判为"上游彻底挂了"）。
 *
 * 因此把"发一次请求"作为回调传进来，重试判定、退避、上限判断共用同一份实现。
 */
export interface RetryExecutorOptions {
  /** 重试上限覆盖；默认用按错误类别决定的策略。 */
  maxRetriesOverride?: number;
  /** 注入随机源以保证退避可测。 */
  random?: () => number;
  onRetry?: (info: { attempt: number; delayMs: number; klass: string }) => void;
}

export interface RetryExecutorResult<T> {
  result: T;
  attempts: number;
  /** 最后一次错误分类，便于观测"重试后成功"的分布。 */
  lastError?: ClassifiedProviderError;
}

export async function executeWithRetry<T>(
  send: (attempt: number) => Promise<T>,
  options: RetryExecutorOptions = {},
): Promise<RetryExecutorResult<T>> {
  let attempt = 0;
  let lastError: ClassifiedProviderError | undefined;

  for (;;) {
    attempt += 1;
    try {
      return { result: await send(attempt), attempts: attempt, lastError };
    } catch (error) {
      const classified = classifyProviderError(error);
      lastError = classified;

      const policy = RETRY_POLICIES[classified.klass];
      const maxAttempts = options.maxRetriesOverride ?? policy?.maxAttempts ?? 1;
      if (!shouldRetry(attempt, classified, {}) || attempt >= maxAttempts) {
        throw Object.assign(
          new Error(`${classified.klass}: ${classified.message}`),
          { code: classified.klass, status: classified.status, attempts: attempt },
        );
      }

      const delayMs = computeBackoff(attempt, classified, { random: options.random });
      options.onRetry?.({ attempt, delayMs, klass: classified.klass });
      await sleep(delayMs);
    }
  }
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
