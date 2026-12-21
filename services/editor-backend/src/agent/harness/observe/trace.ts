import { computeCacheHitRate, type AgentMessageUsage } from '@w3d/contracts/schemas';
import { computeCost, type CostBreakdown, type ModelPrice } from '../provider/cost';
import { normalizeUsage } from '../session/message-projection';
import type { FinishReason } from '../loop/termination';

/**
 * Harness 轨迹追踪。
 *
 * ## 为什么必须有这一层
 *
 * 之前项目里**没有任何 token 与成本核算**。而这份方案的三个关键决策全都
 * 依赖可观测数据才能执行与验证：
 *
 * - 缓存命中率（命中与未命中价差 **50 倍**）—— 不测就不知道优化是否生效；
 * - 3 轮预算 —— 不知道每轮实际烧掉多少 token 就调不出合理上限；
 * - `finish_reason` 分布 —— 容量抖动、内容过滤、截断的发生率决定了
 *   Provider 策略是否合理。
 *
 * ## 两个容易做错的地方
 *
 * 1. **缓存字段有两种形状**：OpenAI 的 `prompt_tokens_details.cached_tokens`
 *    与 DeepSeek 的 `prompt_cache_hit_tokens`。只认一种就会把命中率统计成 0，
 *    进而让成本被高估一个数量级。归一化由 `normalizeUsage` 负责（M1 落地）。
 * 2. **聚合命中率必须按 token 量重算**，不能对各次调用的比例取平均 ——
 *    否则一次 10 token 的全命中会把一万 token 的低命中率拉高。
 */

export interface TurnSpan {
  round: number;
  finishReason: FinishReason;
  /** 归一化后的用量。 */
  usage: AgentMessageUsage | null;
  /** 该轮的缓存命中率。 */
  cacheHitRate: number | null;
  cost: CostBreakdown | null;
  /** 该轮内的工具调用名（按发生顺序）。 */
  toolCalls: string[];
  /** 该轮是否走的是容量重试（不消耗预算）。 */
  capacityRetry: boolean;
}

export interface ToolSpan {
  round: number;
  toolName: string;
  outcome: 'allowed' | 'denied' | 'suspended' | 'clarified' | 'replan' | 'dispatched';
  code?: string;
}

export interface TraceSummary {
  turns: number;
  /** 模型决策轮数（不含容量重试）。 */
  rounds: number;
  capacityRetries: number;
  totalTokens: number;
  /** 聚合缓存命中率，按 token 量重算。 */
  cacheHitRate: number | null;
  totalCost: number;
  cost: CostBreakdown | null;
  /** finish_reason 分布，键排序保证确定性。 */
  finishReasonDistribution: Record<string, number>;
  /** 工具调用统计：总次数与按工具的分布。 */
  toolCalls: { total: number; byTool: Record<string, number> };
  /** 无命中的 token 占比，用于判断"前缀是否够稳"。 */
  uncachedTokenRatio: number | null;
}

export interface TracerOptions {
  /** 价目表；不配置则只统计 token 不统计成本。 */
  price?: ModelPrice | null;
}

export class AgentTracer {
  private readonly turns: TurnSpan[] = [];
  private readonly tools: ToolSpan[] = [];
  private readonly price: ModelPrice | null;

  constructor(options: TracerOptions = {}) {
    this.price = options.price ?? null;
  }

  /**
   * 记录一轮模型调用。
   *
   * `usage` 故意接受 **raw provider 形状**（`Record<string, unknown>`），
   * 由本层用 `normalizeUsage` 归一化 —— 这样调用方不必知道两种缓存字段的差异，
   * 也就不可能"只填了一种"。
   */
  recordTurn(input: {
    round: number;
    finishReason: FinishReason;
    usage?: Record<string, unknown> | null;
    toolCalls?: string[];
    capacityRetry?: boolean;
  }): TurnSpan {
    const usage = normalizeUsage(input.usage ?? null);
    const cost = usage && this.price ? computeCost(usage, this.price) : null;

    const span: TurnSpan = {
      round: input.round,
      finishReason: input.finishReason,
      usage,
      cacheHitRate: computeCacheHitRate(usage),
      cost,
      toolCalls: [...(input.toolCalls ?? [])],
      capacityRetry: input.capacityRetry === true,
    };
    this.turns.push(span);
    return span;
  }

  recordTool(input: Omit<ToolSpan, 'round'> & { round: number }): void {
    this.tools.push({ ...input });
  }

  get turnSpans(): readonly TurnSpan[] {
    return this.turns;
  }

  get toolSpans(): readonly ToolSpan[] {
    return this.tools;
  }

  summary(): TraceSummary {
    const cost = sumCosts(this.turns.map((turn) => turn.cost));
    const tokens = this.turns.reduce((total, turn) => total + tokenTotal(turn.usage), 0);

    const finishReasonDistribution: Record<string, number> = {};
    for (const turn of this.turns) {
      const key = String(turn.finishReason);
      finishReasonDistribution[key] = (finishReasonDistribution[key] ?? 0) + 1;
    }

    const byTool: Record<string, number> = {};
    for (const span of this.tools) {
      byTool[span.toolName] = (byTool[span.toolName] ?? 0) + 1;
    }

    const cachedTokens = cost?.cachedInputTokens ?? 0;
    const promptTokens = cachedTokens + (cost?.uncachedInputTokens ?? 0);

    return {
      turns: this.turns.length,
      rounds: this.turns.filter((turn) => !turn.capacityRetry).length,
      capacityRetries: this.turns.filter((turn) => turn.capacityRetry).length,
      totalTokens: tokens,
      cacheHitRate: promptTokens > 0 ? cachedTokens / promptTokens : null,
      totalCost: cost?.totalCost ?? 0,
      cost,
      finishReasonDistribution: sortRecord(finishReasonDistribution),
      toolCalls: { total: this.tools.length, byTool: sortRecord(byTool) },
      uncachedTokenRatio: promptTokens > 0 ? 1 - cachedTokens / promptTokens : null,
    };
  }

  /** 人类可读的骨架报告，便于贴进 issue 或日志。 */
  describe(): string {
    const summary = this.summary();
    const lines = [
      `轮次 ${summary.rounds}（容量重试 ${summary.capacityRetries}）`,
      `token ${summary.totalTokens}`,
      summary.cacheHitRate === null
        ? '缓存命中率 未知（未记录用量）'
        : `缓存命中率 ${(summary.cacheHitRate * 100).toFixed(1)}%`,
      this.price ? `成本 $${summary.totalCost.toFixed(6)}` : '成本 未配置价目表',
      `finish_reason ${Object.entries(summary.finishReasonDistribution)
        .map(([key, value]) => `${key}×${value}`)
        .join(' ')}`,
      `工具调用 ${summary.toolCalls.total} 次`,
    ];
    return lines.join('\n');
  }
}

function tokenTotal(usage: AgentMessageUsage | null): number {
  if (!usage) return 0;
  const prompt = usage.promptTokens ?? 0;
  const completion = usage.completionTokens ?? 0;
  return usage.totalTokens ?? prompt + completion;
}

function sumCosts(costs: Array<CostBreakdown | null>): CostBreakdown | null {
  const present = costs.filter((cost): cost is CostBreakdown => cost !== null);
  if (!present.length) return null;

  return present.reduce<CostBreakdown>(
    (total, cost) => ({
      uncachedInputTokens: total.uncachedInputTokens + cost.uncachedInputTokens,
      cachedInputTokens: total.cachedInputTokens + cost.cachedInputTokens,
      outputTokens: total.outputTokens + cost.outputTokens,
      inputCost: total.inputCost + cost.inputCost,
      cachedInputCost: total.cachedInputCost + cost.cachedInputCost,
      outputCost: total.outputCost + cost.outputCost,
      totalCost: total.totalCost + cost.totalCost,
      // 聚合命中率按 token 量重算，而不是对比例取平均
      cacheHitRate: (() => {
        const cached = total.cachedInputTokens + cost.cachedInputTokens;
        const prompt = cached + total.uncachedInputTokens + cost.uncachedInputTokens;
        return prompt > 0 ? cached / prompt : null;
      })(),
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

/** 键排序，保证同输入同输出（便于快照断言）。 */
function sortRecord(record: Record<string, number>): Record<string, number> {
  return Object.fromEntries(
    Object.entries(record).sort(([left], [right]) => left.localeCompare(right)),
  );
}
