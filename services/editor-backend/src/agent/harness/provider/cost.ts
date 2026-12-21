import { computeCacheHitRate, type AgentMessageUsage } from '@w3d/contracts/schemas';

/**
 * 成本核算（纯函数）。
 *
 * 之前项目里**没有任何 token 与成本核算**，而这是 Harness 必须有的：
 * 3 轮预算要靠它执行，模型路由要靠它决策，成本异常要靠它发现。
 *
 * 关键点：**缓存命中与未命中的价差是本项目最大的成本杠杆**。
 * 实测 gpt-5.6 上稳定前缀的命中率约 79%；DeepSeek 的档位是
 * 命中 $0.003/1M 对未命中 $0.15/1M，**差 50 倍**。
 * 因此把缓存命中价单列，而不是让所有输入都按全价算 —— 否则成本会被
 * 高估一个数量级，路由决策会跟着错。
 */

export interface ModelPrice {
  /** 每百万 token 的输入价（未命中缓存）。 */
  inputPerMillion: number;
  /** 每百万 token 的输出价。 */
  outputPerMillion: number;
  /** 每百万 token 的缓存命中输入价；缺省表示该模型不区分缓存。 */
  cachedInputPerMillion?: number;
}

export interface CostBreakdown {
  /** 未命中缓存的输入 token。 */
  uncachedInputTokens: number;
  /** 命中缓存的输入 token。 */
  cachedInputTokens: number;
  outputTokens: number;
  inputCost: number;
  cachedInputCost: number;
  outputCost: number;
  totalCost: number;
  /** 缓存命中率；无输入 token 时为 null，不伪装成 0。 */
  cacheHitRate: number | null;
}

const PER_MILLION = 1_000_000;

/**
 * 按用量与价目表计算成本。
 *
 * 容错原则：**宁可少算也不抛错**。用量字段来自 provider，缺失或异常值
 * （负数是常见脏数据）不应该让整条 run 失败，最多是成本记不准。
 */
export function computeCost(
  usage: AgentMessageUsage | null | undefined,
  price: ModelPrice,
): CostBreakdown {
  const promptTokens = nonNegative(usage?.promptTokens);
  const outputTokens = nonNegative(usage?.completionTokens);
  // 缓存 token 不可能超过输入总量；上游偶有给错，这里夹紧而不是信任。
  const cachedRaw = nonNegative(usage?.cachedTokens);
  const cachedInputTokens = Math.min(cachedRaw, promptTokens);
  const uncachedInputTokens = Math.max(0, promptTokens - cachedInputTokens);

  const inputCost = (uncachedInputTokens / PER_MILLION) * price.inputPerMillion;
  // 未声明缓存价时，命中部分仍按全价计 —— 保守，不低估。
  const cachedRate = price.cachedInputPerMillion ?? price.inputPerMillion;
  const cachedInputCost = (cachedInputTokens / PER_MILLION) * cachedRate;
  const outputCost = (outputTokens / PER_MILLION) * price.outputPerMillion;

  return {
    uncachedInputTokens,
    cachedInputTokens,
    outputTokens,
    inputCost,
    cachedInputCost,
    outputCost,
    totalCost: inputCost + cachedInputCost + outputCost,
    cacheHitRate: computeCacheHitRate(usage ?? null),
  };
}

export function addCosts(costs: CostBreakdown[]): CostBreakdown {
  return costs.reduce<CostBreakdown>(
    (total, cost) => ({
      uncachedInputTokens: total.uncachedInputTokens + cost.uncachedInputTokens,
      cachedInputTokens: total.cachedInputTokens + cost.cachedInputTokens,
      outputTokens: total.outputTokens + cost.outputTokens,
      inputCost: total.inputCost + cost.inputCost,
      cachedInputCost: total.cachedInputCost + cost.cachedInputCost,
      outputCost: total.outputCost + cost.outputCost,
      totalCost: total.totalCost + cost.totalCost,
      cacheHitRate: sumCacheHitRate(total, cost),
    }),
    emptyCost(),
  );
}

function emptyCost(): CostBreakdown {
  return {
    uncachedInputTokens: 0,
    cachedInputTokens: 0,
    outputTokens: 0,
    inputCost: 0,
    cachedInputCost: 0,
    outputCost: 0,
    totalCost: 0,
    cacheHitRate: null,
  };
}

/** 聚合后的命中率按 token 量重算，而不是对比例取平均（避免小样本拉偏）。 */
function sumCacheHitRate(total: CostBreakdown, cost: CostBreakdown): number | null {
  const cached = total.cachedInputTokens + cost.cachedInputTokens;
  const prompt = cached + total.uncachedInputTokens + cost.uncachedInputTokens;
  return prompt > 0 ? cached / prompt : null;
}

/**
 * 已知价目表（每百万 token）。
 *
 * 只放**有依据**的数字：DeepSeek 档位来自官方定价，其余标注为占位并在
 * 使用时需核实。价格是易变数据，这里给默认值是为了让成本核算能跑起来，
 * 生产应以配置覆盖。
 */
export const KNOWN_MODEL_PRICES: Record<string, ModelPrice> = Object.freeze({
  // DeepSeek-V4.1-Flash：命中 $0.003 / 未命中 $0.15 / 输出 $0.60
  'deepseek-flash': { inputPerMillion: 0.15, outputPerMillion: 0.6, cachedInputPerMillion: 0.003 },
  'deepseek-v4.1-flash': { inputPerMillion: 0.15, outputPerMillion: 0.6, cachedInputPerMillion: 0.003 },
  // 参考档：gpt-6-astra $10 / $50，缓存输入 $1
  'gpt-6-astra': { inputPerMillion: 10, outputPerMillion: 50, cachedInputPerMillion: 1 },
});

export function lookupModelPrice(modelId: string): ModelPrice | null {
  if (!modelId) return null;
  const normalized = modelId.trim().toLowerCase();
  return KNOWN_MODEL_PRICES[normalized] ?? null;
}

/** 按价差估算"若缓存全部未命中"的倍数，用于说明缓存杠杆有多大。 */
export function cacheLeverageRatio(price: ModelPrice): number | null {
  const cached = price.cachedInputPerMillion;
  if (cached === undefined || cached <= 0 || price.inputPerMillion <= 0) return null;
  return price.inputPerMillion / cached;
}

function nonNegative(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;
}
