/**
 * 确定性视觉验证器。
 *
 * ## 为什么必须由确定性判据决定终止
 *
 * 如果让模型自己判断"看起来差不多了"，它会在局部区域来回震荡直到把预算烧光 ——
 * 这是实测与文献都反复指出的失败模式。因此验收的**主判据是确定性度量**
 * （像素差异比例、结构断言），模型自评被压缩到一个极窄的出口：
 * **只有度量本身无法判定时（`ambiguous`）才允许它介入。**
 *
 * 这条约束在本模块里做成函数级保证：`canModelSelfAssess(verdict)` 只在
 * `ambiguous` 时返回 true。pass 与 fail 都不允许 —— 否则"确定性优先"就是空话。
 */

export type Comparator = 'lt' | 'lte' | 'gt' | 'gte' | 'eq';

export interface VisualMetric {
  /** 度量名，例如 `pixel-diff-ratio` / `visible-entity-count`。 */
  name: string;
  value: number;
  threshold: number;
  comparator: Comparator;
  /**
   * 模糊带宽度（相对阈值的比例）。落在带宽内视为 `ambiguous` ——
   * 例如像素差异 4.8% 对阈值 5%，差得太近，机械判 pass 不诚实。
   */
  ambiguousBand?: number;
}

export type Verdict = 'pass' | 'fail' | 'ambiguous';

export interface VerificationOutcome {
  verdict: Verdict;
  failed: VisualMetric[];
  ambiguous: VisualMetric[];
  /** 通过率，用于观测与调参。 */
  passRatio: number;
  /** 人类可读结论，可直接作为反馈回灌给模型。 */
  describe: string;
}

/**
 * 评估度量集合。
 *
 * 判定顺序：**任一 fail → fail；否则任一 ambiguous → ambiguous；否则 pass。**
 * 之所以 fail 优先，是因为"明确不达标"比"拿不准"更确定 ——
 * 拿不准时若先判 ambiguous，会把明确的失败降级成需要模型介入，反而更慢。
 */
export function evaluateMetrics(metrics: VisualMetric[]): VerificationOutcome {
  if (metrics.length === 0) {
    // 没有度量就没有验收依据，不能默认为通过
    return {
      verdict: 'ambiguous',
      failed: [],
      ambiguous: [],
      passRatio: 0,
      describe: '没有任何验证度量，无法判定，需人工确认',
    };
  }

  const failed: VisualMetric[] = [];
  const ambiguous: VisualMetric[] = [];
  let passed = 0;

  for (const metric of metrics) {
    const status = evaluateMetric(metric);
    if (status === 'pass') passed += 1;
    else if (status === 'fail') failed.push(metric);
    else ambiguous.push(metric);
  }

  const passRatio = passed / metrics.length;
  const sortedFailed = sortMetrics(failed);
  const sortedAmbiguous = sortMetrics(ambiguous);

  if (sortedFailed.length) {
    return {
      verdict: 'fail',
      failed: sortedFailed,
      ambiguous: sortedAmbiguous,
      passRatio,
      describe: `未通过：${sortedFailed.map(describeMetric).join('；')}`,
    };
  }
  if (sortedAmbiguous.length) {
    return {
      verdict: 'ambiguous',
      failed: [],
      ambiguous: sortedAmbiguous,
      passRatio,
      describe: `无法确定：${sortedAmbiguous.map(describeMetric).join('；')}`,
    };
  }
  return {
    verdict: 'pass',
    failed: [],
    ambiguous: [],
    passRatio,
    describe: `全部 ${metrics.length} 项度量通过`,
  };
}

/** 单个度量的三态判定。 */
export function evaluateMetric(metric: VisualMetric): Verdict {
  const { value, threshold, comparator, ambiguousBand = 0 } = metric;
  if (!Number.isFinite(value) || !Number.isFinite(threshold)) return 'ambiguous';

  const actual = compare(value, threshold, comparator);
  if (!actual) return 'fail';

  // 通过但贴着阈值 → ambiguous，避免机械判 pass
  if (ambiguousBand > 0) {
    const band = Math.abs(threshold) * ambiguousBand;
    if (Math.abs(value - threshold) <= band) return 'ambiguous';
  }
  return 'pass';
}

/**
 * 模型是否可以对本次结果做自评。
 *
 * **只有 `ambiguous` 允许。** pass 不需要（已有确定性依据），
 * fail 不允许（否则模型会说"差不多可以了"从而绕过验收）。
 */
export function canModelSelfAssess(verdict: Verdict): boolean {
  return verdict === 'ambiguous';
}

function compare(value: number, threshold: number, comparator: Comparator): boolean {
  switch (comparator) {
    case 'lt':
      return value < threshold;
    case 'lte':
      return value <= threshold;
    case 'gt':
      return value > threshold;
    case 'gte':
      return value >= threshold;
    case 'eq':
      return value === threshold;
    default:
      return false;
  }
}

function sortMetrics(metrics: VisualMetric[]): VisualMetric[] {
  return [...metrics].sort((left, right) => left.name.localeCompare(right.name));
}

export function describeMetric(metric: VisualMetric): string {
  const symbol: Record<Comparator, string> = {
    lt: '<',
    lte: '≤',
    gt: '>',
    gte: '≥',
    eq: '=',
  };
  return `${metric.name}=${formatNumber(metric.value)}（要求 ${symbol[metric.comparator]} ${formatNumber(metric.threshold)}）`;
}

function formatNumber(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(3);
}

/**
 * 比较两份相同格式的像素缓冲，给出差异比例。
 *
 * 客户端把视口渲染解码成 RGBA 后传入（本层不引入图像解码依赖）。
 * 这是视觉验收的**主判据** —— 比让模型看两张图说"像不像"可靠得多，
 * 而且免费、确定、可复现。
 */
export function comparePixelBuffers(
  previous: Uint8Array,
  next: Uint8Array,
  options: { channelTolerance?: number } = {},
): { diffRatio: number; changedPixels: number; totalPixels: number } {
  if (previous.length !== next.length) {
    throw new Error(
      `像素缓冲长度不一致：${previous.length} vs ${next.length}，无法比较（尺寸不同应先统一）`,
    );
  }
  if (previous.length % 4 !== 0) {
    throw new Error(`像素缓冲应为 RGBA 四通道，长度 ${previous.length} 不是 4 的倍数`);
  }

  const tolerance = options.channelTolerance ?? 0;
  const totalPixels = previous.length / 4;
  let changedPixels = 0;

  for (let offset = 0; offset < previous.length; offset += 4) {
    let changed = false;
    for (let channel = 0; channel < 4; channel += 1) {
      if (Math.abs(previous[offset + channel] - next[offset + channel]) > tolerance) {
        changed = true;
        break;
      }
    }
    if (changed) changedPixels += 1;
  }

  return { diffRatio: changedPixels / totalPixels, changedPixels, totalPixels };
}

/**
 * 结构断言：把"必须成立的事实"变成度量。
 *
 * 与像素差异互补：像素差异管"看起来像不像"，结构断言管"该在的在不在"。
 * 只有像素差异会出现"画面几乎没变但实体被删了"这类漏判。
 */
export const structuralAsserts = {
  entityCount(expected: number): Omit<VisualMetric, 'value'> {
    return { name: 'entity-count', threshold: expected, comparator: 'eq' };
  },
  noMissingEntities(missing: number): Omit<VisualMetric, 'value'> {
    return { name: 'missing-entities', threshold: missing, comparator: 'lte' };
  },
  bindingResolved(unresolved: number): Omit<VisualMetric, 'value'> {
    return { name: 'unresolved-bindings', threshold: unresolved, comparator: 'lte' };
  },
  dataSeriesNonEmpty(emptySeries: number): Omit<VisualMetric, 'value'> {
    return { name: 'empty-data-series', threshold: emptySeries, comparator: 'lte' };
  },
};
