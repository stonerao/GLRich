import type { ClassifiedProviderError, ProviderErrorClass } from './error-classification';

/**
 * 重试策略（纯函数，随机源可注入以便测试）。
 *
 * 分档的依据是**恢复时间尺度**，不是错误严重程度：
 * - 容量类是上游整体不可用，实测可持续 30 秒以上 → 需要几十秒级窗口；
 * - 限流是配额恢复，通常秒级；
 * - 超时/网络是单次失误，秒级足够。
 *
 * 原实现只有一个档（base 300ms / max 2s / 3 次，总窗口约 6 秒），
 * 对容量类风暴结构上无解。
 */

export interface RetryPolicy {
  maxAttempts: number;
  baseDelayMs: number;
  maxDelayMs: number;
  /** 指数退避的底数与上限指数，用于估算总窗口。 */
  jitterRatio: number;
}

export const RETRY_POLICIES: Record<ProviderErrorClass, RetryPolicy> = Object.freeze({
  // 总窗口：2s + 4s + 8s + 16s + 30s = 60s。
  // 必须是 6 次而不是 5 次：5 次算出来正好 30s，而实测风暴可以持续 30 秒以上，
  // 那是**临界值**，会刚好耗尽（测试算出了这个边界，才没有留下隐患）。
  capacity: { maxAttempts: 6, baseDelayMs: 2_000, maxDelayMs: 30_000, jitterRatio: 0.2 },
  'rate-limited': { maxAttempts: 4, baseDelayMs: 1_000, maxDelayMs: 15_000, jitterRatio: 0.2 },
  'server-error': { maxAttempts: 3, baseDelayMs: 300, maxDelayMs: 2_000, jitterRatio: 0.25 },
  timeout: { maxAttempts: 3, baseDelayMs: 300, maxDelayMs: 2_000, jitterRatio: 0.25 },
  network: { maxAttempts: 3, baseDelayMs: 300, maxDelayMs: 2_000, jitterRatio: 0.25 },
  // 下面这些不重试，保留条目是为了让调用方无需分支即可查表。
  'invalid-output': { maxAttempts: 1, baseDelayMs: 0, maxDelayMs: 0, jitterRatio: 0 },
  'not-configured': { maxAttempts: 1, baseDelayMs: 0, maxDelayMs: 0, jitterRatio: 0 },
  rejected: { maxAttempts: 1, baseDelayMs: 0, maxDelayMs: 0, jitterRatio: 0 },
  unknown: { maxAttempts: 1, baseDelayMs: 0, maxDelayMs: 0, jitterRatio: 0 },
});

export interface BackoffOptions {
  /** 注入随机源以便测试确定性；默认 Math.random。 */
  random?: () => number;
  /** 半开熔断探测时只允许一次尝试，退避无意义。 */
  halfOpenProbe?: boolean;
}

/**
 * 计算第 `attempt` 次失败后的退避毫秒数。
 * 返回 0 表示不应继续重试。
 */
export function computeBackoff(
  attempt: number,
  classified: Pick<ClassifiedProviderError, 'klass'>,
  options: BackoffOptions = {},
): number {
  const policy = RETRY_POLICIES[classified.klass];
  if (!policy || !Number.isFinite(attempt) || attempt < 1) return 0;
  if (options.halfOpenProbe) return 0;
  if (attempt >= policy.maxAttempts) return 0;

  const exponential = policy.baseDelayMs * 2 ** (attempt - 1);
  const capped = Math.min(exponential, policy.maxDelayMs);
  if (capped <= 0) return 0;

  const random = options.random ?? Math.random;
  // 抖动的目的是打散同时重试的请求，方向只往上加，避免退避过短。
  const jitter = capped * policy.jitterRatio * clamp01(random());
  return Math.round(capped + jitter);
}

/** 该错误在给定尝试次数下是否还应继续重试。 */
export function shouldRetry(
  attempt: number,
  classified: Pick<ClassifiedProviderError, 'klass' | 'retryable'>,
  options: BackoffOptions = {},
): boolean {
  if (!classified.retryable) return false;
  if (options.halfOpenProbe) return false;
  const policy = RETRY_POLICIES[classified.klass];
  if (!policy) return false;
  return attempt < policy.maxAttempts;
}

/**
 * 估算某类错误的**总重试窗口**（不含抖动）。
 *
 * 这个函数存在的意义是让"窗口够不够长"变成可断言的数字，而不是靠读代码
 * 心算 —— 原实现就是在这里出错的（6 秒窗口对 30 秒风暴）。
 */
export function estimateRetryWindowMs(klass: ProviderErrorClass): number {
  const policy = RETRY_POLICIES[klass];
  if (!policy) return 0;
  let total = 0;
  for (let attempt = 1; attempt < policy.maxAttempts; attempt += 1) {
    total += Math.min(policy.baseDelayMs * 2 ** (attempt - 1), policy.maxDelayMs);
  }
  return total;
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}
