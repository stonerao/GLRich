import { Injectable, Logger } from '@nestjs/common';
import { AIService } from '../ai/ai.service';
import { SceneContextDto } from '../ai/dto/chat.dto';
import { currentAIRequestSignal, usesPageRecovery } from '../ai/ai-request-context';
import { desktopPlanning } from './desktop-planning';
import { setTimeout as waitForDelay } from 'node:timers/promises';
import type { ProviderMessage } from './harness/session/message-log.types';
import {
  classifyProviderError,
  computeBackoff,
  shouldRetry,
  type ClassifiedProviderError,
  type ProviderErrorClass,
} from './harness/provider';

/** 纯策略层的错误类别 → 对外稳定错误码。 */
function mapErrorClassToCode(klass: ProviderErrorClass): AgentProviderErrorCode {
  switch (klass) {
    case 'capacity':
      return 'AI_PROVIDER_CAPACITY';
    case 'rate-limited':
      return 'AI_PROVIDER_RATE_LIMITED';
    case 'timeout':
      return 'AI_PROVIDER_TIMEOUT';
    case 'server-error':
      return 'AI_PROVIDER_SERVER_ERROR';
    case 'network':
      return 'AI_PROVIDER_NETWORK_ERROR';
    case 'invalid-output':
      return 'AI_PROVIDER_INVALID_RESPONSE';
    case 'not-configured':
      return 'AI_NOT_CONFIGURED';
    case 'rejected':
      return 'AI_PROVIDER_REJECTED';
    default:
      return 'AI_PROVIDER_ERROR';
  }
}

export type AgentProviderResult = Awaited<
  ReturnType<AIService['agentExecute']>
>;

export type AgentProviderErrorCode =
  | 'AI_NOT_CONFIGURED'
  /** 上游网关容量不足（502/503/504）。退避几十秒级，且**不消耗轮次预算**。 */
  | 'AI_PROVIDER_CAPACITY'
  | 'AI_PROVIDER_RATE_LIMITED'
  | 'AI_PROVIDER_TIMEOUT'
  | 'AI_PROVIDER_SERVER_ERROR'
  | 'AI_PROVIDER_NETWORK_ERROR'
  | 'AI_PROVIDER_CIRCUIT_OPEN'
  | 'AI_PROVIDER_REJECTED'
  | 'AI_PROVIDER_INVALID_RESPONSE'
  | 'AI_INPUT_BUDGET_EXCEEDED'
  | 'AI_PROVIDER_ERROR';

/** 规划 Provider 的稳定错误契约，供上层准确区分故障类型。 */
export class AgentProviderGatewayError extends Error {
  constructor(
    readonly code: AgentProviderErrorCode,
    message: string,
    readonly retryable: boolean,
    readonly attempts: number,
    readonly status?: number,
    options?: ErrorOptions,
    /**
     * 是否消耗轮次预算。
     * 容量类故障为 false —— 上游不可用不是 Agent 的决策失败，
     * 不该占掉用户的三轮额度（见计划 §决策三与图 3）。
     */
    readonly consumesBudget: boolean = true,
  ) {
    super(message, options);
    this.name = 'AgentProviderGatewayError';
  }
}

const CIRCUIT_FAILURE_THRESHOLD = 5;
const CIRCUIT_OPEN_MS = 30_000;

@Injectable()
export class AgentProviderGatewayService {
  private readonly logger = new Logger(AgentProviderGatewayService.name);
  private consecutiveRetryableFailures = 0;
  private circuitOpenedAt: number | null = null;
  private halfOpenInFlight = false;

  constructor(private readonly aiService: AIService) {}

  /** 关闭状态最多尝试三次，半开状态只允许一次真实探测。 */
  async plan(
    input: string,
    context?: SceneContextDto,
    imageDataUrls: string[] = [],
    /** 可选：本次任务使用的模型条目 id（Agent 会话的模型选择）。 */
    modelId?: string,
    history: ProviderMessage[] = [],
  ): Promise<AgentProviderResult> {
    return this.executeWithPolicy(() =>
      this.aiService.agentExecute(input, context, imageDataUrls, modelId, history),
    );
  }

  /**
   * 让领域型 Agent 工具复用同一套重试、熔断与半开探测策略。
   *
   * 尝试次数与退避**按错误类别决定**（见 retry-policy）：
   * 容量类需要 60 秒级窗口才穿得过实测的 30 秒以上 502 风暴，
   * 而超时/网络类秒级足够。早期实现只有一个固定档（3 次 / 上限 2 秒），
   * 对容量类结构上无解。
   */
  async executeWithPolicy<T>(operation: () => Promise<T>): Promise<T> {
    const signal = currentAIRequestSignal();
    signal?.throwIfAborted();
    if (desktopPlanning()?.ask) return operation();
    const halfOpenProbe = this.acquireCircuitPermission();
    let attempt = 0;

    try {
      // 循环上界由每类错误的 maxAttempts 决定，因此不设固定次数。
      for (;;) {
        attempt += 1;
        try {
          signal?.throwIfAborted();
          const result = await operation();
          signal?.throwIfAborted();
          this.closeCircuit();
          return result;
        } catch (error) {
          signal?.throwIfAborted();
          const classified = classifyProviderError(error);

          if (usesPageRecovery() || !shouldRetry(attempt, classified, { halfOpenProbe })) {
            if (classified.retryable) {
              // 单次规划重试耗尽后才计一次失败，避免内部重试过快触发熔断。
              this.recordRetryableFailure(halfOpenProbe);
            } else {
              this.closeCircuit();
            }
            throw this.toGatewayError(classified, attempt, error);
          }

          const delayMs = computeBackoff(attempt, classified, { halfOpenProbe });
          this.logger.warn(
            `Agent Provider 暂时失败，${delayMs}ms 后进行第 ${attempt + 1} 次尝试：${classified.klass}`,
          );
          await this.delay(delayMs);
        }
      }
    } finally {
      if (halfOpenProbe) {
        this.halfOpenInFlight = false;
      }
    }
  }

  /** 熔断到期后仅放行一个半开探测请求。 */
  private acquireCircuitPermission(): boolean {
    if (this.circuitOpenedAt === null) {
      return false;
    }

    const openDuration = Date.now() - this.circuitOpenedAt;
    if (openDuration < CIRCUIT_OPEN_MS || this.halfOpenInFlight) {
      throw new AgentProviderGatewayError(
        'AI_PROVIDER_CIRCUIT_OPEN',
        'Agent Provider 暂时不可用，请稍后重试',
        true,
        0,
      );
    }

    this.halfOpenInFlight = true;
    return true;
  }

  /** 单次规划重试耗尽后才计一次失败，避免内部重试过快触发熔断。 */
  private recordRetryableFailure(halfOpenProbe: boolean) {
    this.consecutiveRetryableFailures += 1;
    if (
      halfOpenProbe ||
      this.consecutiveRetryableFailures >= CIRCUIT_FAILURE_THRESHOLD
    ) {
      this.circuitOpenedAt = Date.now();
      this.logger.warn('Agent Provider 熔断 30 秒');
    }
  }

  private closeCircuit() {
    this.consecutiveRetryableFailures = 0;
    this.circuitOpenedAt = null;
  }

  private delay(delayMs: number): Promise<void> {
    return waitForDelay(delayMs, undefined, { signal: currentAIRequestSignal() });
  }

private classifyError(error: unknown): ClassifiedProviderError {
    // 分类逻辑已抽到 harness 的纯模块：可脱库单测，且整个循环共用同一套判定。
    // 关键增量是「容量类」—— 502/503/504 与 500 必须分开，前者需要几十秒级退避，
    // 且不消耗轮次预算。
    return classifyProviderError(error);
  }

  private toStatus(value: unknown): number | undefined {
    const status = typeof value === 'number' ? value : Number(value);
    return Number.isInteger(status) && status >= 100 && status <= 599
      ? status
      : undefined;
  }

  private toGatewayError(
    classified: ClassifiedProviderError,
    attempts: number,
    cause: unknown,
  ): AgentProviderGatewayError {
    return new AgentProviderGatewayError(
      classified.code === 'AI_INPUT_BUDGET_EXCEEDED' ? classified.code : mapErrorClassToCode(classified.klass),
      classified.message,
      classified.retryable,
      attempts,
      classified.status,
      cause === undefined ? undefined : { cause },
      // 容量类不消耗轮次预算：上游不可用不是 Agent 的决策失败。
      classified.consumesBudget,
    );
  }
}
