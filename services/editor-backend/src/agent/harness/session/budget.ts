import type { AgentMessageUsage } from '@w3d/contracts/schemas';
import { computeCost, type CostBreakdown, type ModelPrice } from '../provider/cost';

/**
 * 三重预算（轮次 / token / 时间）。
 *
 * 关键规则（图 3 与 §1 不变量 3）：
 * **轮次预算计的是「模型决策次数」，不是尝试次数。**
 * 具体表现为两条：
 * 1. 同一轮内多次工具调用不消耗轮次 —— 只有模型重新决策才 +1；
 * 2. **容量类错误（`consumesBudget: false`）不消耗轮次**，否则一次网关抖动
 *    就会把用户那三轮额度烧掉、把任务判死。
 *
 * 时间与 token 始终累计，不受错误类别影响 —— 上游慢就是真的变慢了。
 */

export interface BudgetLimits {
  /** 开放节点的轮次上限；默认 3（见计划 §决策三）。 */
  maxRounds: number;
  /** 累计 token 上限（输入 + 输出）。 */
  maxTokens: number;
  /** 墙钟上限（毫秒）。 */
  maxWallClockMs: number;
}

export const DEFAULT_BUDGET_LIMITS: BudgetLimits = Object.freeze({
  maxRounds: 3,
  maxTokens: 400_000,
  maxWallClockMs: 10 * 60 * 1000,
});

/** 消耗原因决定是否计入轮次。 */
export type BudgetConsumeReason =
  /** 模型做出一次决策（重新规划）。 */
  | 'decision'
  /** 因容量类错误而重试，不是模型的决策失败。 */
  | 'capacity-retry';

export type ExhaustionCause = 'rounds' | 'tokens' | 'wall-clock';

export interface BudgetSnapshot {
  rounds: number;
  tokens: number;
  elapsedMs: number;
  remainingRounds: number;
  remainingTokens: number;
  remainingMs: number;
  exhausted: boolean;
  cause: ExhaustionCause | null;
  /** 成本明细（未配置价目表时为 null）。 */
  cost: CostBreakdown | null;
}

export interface BudgetOptions {
  limits?: Partial<BudgetLimits>;
  /** 注入时钟以便测试确定性；默认 Date.now。 */
  now?: () => number;
  /** 注入价目表以累计成本。 */
  price?: ModelPrice | null;
}

export class AgentBudget {
  private readonly limits: BudgetLimits;
  private readonly now: () => number;
  private readonly price: ModelPrice | null;
  private readonly startedAt: number;

  private decisions = 0;
  private tokens = 0;
  private costs: CostBreakdown[] = [];

  constructor(options: BudgetOptions = {}) {
    this.limits = { ...DEFAULT_BUDGET_LIMITS, ...options.limits };
    this.now = options.now ?? Date.now;
    this.price = options.price ?? null;
    this.startedAt = this.now();
  }

  /**
   * 记录一次消耗。
   *
   * @returns 是否真的消耗了轮次预算（容量重试返回 false）。
   */
  consume(reason: BudgetConsumeReason): boolean {
    if (reason !== 'decision') return false;
    this.decisions += 1;
    return true;
  }

  /** 累加 token 与成本。时间不受此影响（由墙钟单独计算）。 */
  addUsage(usage: AgentMessageUsage | null | undefined, price?: ModelPrice | null): void {
    if (!usage) return;
    const prompt = positive(usage.promptTokens);
    const completion = positive(usage.completionTokens);
    const total = positive(usage.totalTokens) || prompt + completion;
    this.tokens += total;

    const effectivePrice = price ?? this.price;
    if (effectivePrice) this.costs.push(computeCost(usage, effectivePrice));
  }

  elapsedMs(): number {
    return Math.max(0, this.now() - this.startedAt);
  }

  snapshot(): BudgetSnapshot {
    const elapsed = this.elapsedMs();
    const remainingRounds = Math.max(0, this.limits.maxRounds - this.decisions);
    const remainingTokens = Math.max(0, this.limits.maxTokens - this.tokens);
    const remainingMs = Math.max(0, this.limits.maxWallClockMs - elapsed);

    const cause: ExhaustionCause | null =
      remainingRounds <= 0
        ? 'rounds'
        : remainingTokens <= 0
          ? 'tokens'
          : remainingMs <= 0
            ? 'wall-clock'
            : null;

    return {
      rounds: this.decisions,
      tokens: this.tokens,
      elapsedMs: elapsed,
      remainingRounds,
      remainingTokens,
      remainingMs,
      exhausted: cause !== null,
      cause,
      cost: this.costs.length ? sumCosts(this.costs) : null,
    };
  }

  isExhausted(): boolean {
    return this.snapshot().exhausted;
  }

  /**
   * 预算耗尽时的用户可见说明。
   * 明确说清是哪个维度耗尽 —— 否则用户只看到"失败"，无法判断该放宽什么。
   */
  describeExhaustion(): string {
    const snapshot = this.snapshot();
    switch (snapshot.cause) {
      case 'rounds':
        return `已用完 ${this.limits.maxRounds} 轮行动预算，停止并交由人工确认。`;
      case 'tokens':
        return `已达 token 预算上限（${this.limits.maxTokens}），停止并交由人工确认。`;
      case 'wall-clock':
        return `已超过时间预算（${Math.round(this.limits.maxWallClockMs / 1000)} 秒），停止并交由人工确认。`;
      default:
        return '预算未耗尽。';
    }
  }
}

function sumCosts(costs: CostBreakdown[]): CostBreakdown {
  return costs.reduce<CostBreakdown>(
    (total, cost) => ({
      uncachedInputTokens: total.uncachedInputTokens + cost.uncachedInputTokens,
      cachedInputTokens: total.cachedInputTokens + cost.cachedInputTokens,
      outputTokens: total.outputTokens + cost.outputTokens,
      inputCost: total.inputCost + cost.inputCost,
      cachedInputCost: total.cachedInputCost + cost.cachedInputCost,
      outputCost: total.outputCost + cost.outputCost,
      totalCost: total.totalCost + cost.totalCost,
      cacheHitRate: aggregateCacheHitRate(total, cost),
    }),
    {
      uncachedInputTokens: 0,
      cachedInputTokens: 0,
      outputTokens: 0,
      inputCost: 0,
      cachedInputCost: 0,
      outputCost: 0,
      totalCost: 0,
      cacheHitRate: null,
    },
  );
}

function aggregateCacheHitRate(total: CostBreakdown, cost: CostBreakdown): number | null {
  const cached = total.cachedInputTokens + cost.cachedInputTokens;
  const prompt = cached + total.uncachedInputTokens + cost.uncachedInputTokens;
  return prompt > 0 ? cached / prompt : null;
}

function positive(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;
}
