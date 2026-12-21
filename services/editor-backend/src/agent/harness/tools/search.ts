import { buildCatalogBlock } from '../context/blocks';
import { normalizeComparableText } from '../resolve/units';
import { toProviderToolName, type AgentToolDef, type ToolDomain, type ToolRisk } from './registry';

/**
 * 工具检索。
 *
 * 工具表会随功能增长（当前已有 70+ 项），不可能全塞进提示词 ——
 * 既贵又会让模型注意力分散。因此按意图召回 top-K。
 *
 * **但排序必须稳定**：这是 M4 那条纪律在工具层的延续。
 * 按相关度分数排序会让顺序每轮漂移，内容一字未改却击穿缓存，
 * 而缓存命中与未命中价差 50 倍。所以这里的分工是：
 *
 *   按相关度**筛选** → 按名称**稳定排序** → 交给 buildCatalogBlock
 *
 * 筛选决定"谁进来"（相关度生效），排序决定"什么顺序"（稳定不漂移）。
 */

export interface ToolSearchOptions {
  /** 返回数量上限。 */
  limit?: number;
  /** 限定域；不传表示全部（跨域混用是常态）。 */
  domains?: ToolDomain[];
  /** 限定最高风险等级，用于收窄到只读场景。 */
  maxRisk?: ToolRisk;
}

const RISK_ORDER: Record<ToolRisk, number> = {
  READ: 0,
  DRAFT: 1,
  WRITE: 2,
  DESTRUCTIVE: 3,
};

export interface ScoredTool {
  tool: AgentToolDef;
  score: number;
  /** 命中的关键词，便于解释"为什么召回它"。 */
  matched: string[];
}

/**
 * 按意图检索工具。
 *
 * 返回结果**按名称字典序**排列而非按分数 —— 分数只用于筛选与截断，
 * 不进入输出顺序。需要看排序理由时用 `scoreTools`。
 */
export function searchTools(
  tools: AgentToolDef[],
  query: string,
  options: ToolSearchOptions = {},
): AgentToolDef[] {
  const scored = scoreTools(tools, query, options);
  return scored
    .map((entry) => entry.tool)
    .sort((left, right) => left.name.localeCompare(right.name));
}

/**
 * 带分数的检索，供解释与调试使用。
 *
 * 未给出 query 时按 `serverGeneratedOnly` 过滤后取全部（仍按名称排序）。
 */
export function scoreTools(
  tools: AgentToolDef[],
  query: string,
  options: ToolSearchOptions = {},
): ScoredTool[] {
  const limit = options.limit ?? 24;
  const pool = tools.filter((tool) => {
    if (tool.serverGeneratedOnly) return false;
    if (options.domains && !options.domains.includes(tool.domain)) return false;
    if (options.maxRisk && RISK_ORDER[tool.risk] > RISK_ORDER[options.maxRisk]) return false;
    return true;
  });

  const normalizedQuery = normalizeComparableText(query);
  if (!normalizedQuery) {
    return pool
      .map((tool) => ({ tool, score: 0, matched: [] }))
      .sort((left, right) => left.tool.name.localeCompare(right.tool.name))
      .slice(0, limit);
  }

  const scored = pool
    .map((tool) => scoreTool(tool, normalizedQuery))
    .filter((entry) => entry.score > 0);

  scored.sort((left, right) => {
    // 分数只用于挑选；同分时按名称，保证确定性
    if (right.score !== left.score) return right.score - left.score;
    return left.tool.name.localeCompare(right.tool.name);
  });

  return scored.slice(0, limit);
}

function scoreTool(tool: AgentToolDef, normalizedQuery: string): ScoredTool {
  const matched: string[] = [];
  let score = 0;

  for (const keyword of [tool.name, ...(tool.aliases ?? []), ...tool.keywords]) {
    const normalizedKeyword = normalizeComparableText(keyword);
    if (!normalizedKeyword) continue;

    if (normalizedKeyword === normalizedQuery) {
      score += 120;
      matched.push(keyword);
    } else if (normalizedKeyword.includes(normalizedQuery)) {
      // 关键词越接近查询长度，相关性越高
      score += 60 + Math.round(30 * (normalizedQuery.length / normalizedKeyword.length));
      matched.push(keyword);
    } else if (normalizedQuery.includes(normalizedKeyword)) {
      score += 40;
      matched.push(keyword);
    }
  }

  const summary = normalizeComparableText(tool.summary);
  if (summary.includes(normalizedQuery)) score += 25;

  return { tool, score, matched };
}

/**
 * 渲染成提示词里的工具目录块。
 *
 * 交给 `buildCatalogBlock` 做最终排序：即使上游顺序被打乱，
 * 输出仍然稳定，缓存不会被顺序漂移击穿。
 */
export function toToolCatalogBlock(tools: AgentToolDef[]) {
  return buildCatalogBlock({
    key: 'tool-catalog',
    items: tools,
    sortKey: (tool) => tool.name,
    render: (tool) => `${tool.name} [${tool.risk}] ${tool.summary}`,
  });
}

/**
 * 模型侧的工具参数定义。
 *
 * 用 M1 的 `toWireJsonSchema` 转换，strict 模式做 DeepSeek 兼容清洗。
 * 之所以能直接转，是因为 Wire Schema 不允许放 refine/min/regex ——
 * 那条纪律由 `validateRegistry` 在注册时强制。
 */
export function toProviderTools(
  tools: AgentToolDef[],
  convert: (schema: unknown, options: { strict: boolean }) => unknown,
): Array<{ type: 'function'; function: { name: string; description: string; parameters: unknown } }> {
  return tools
    .filter((tool) => !tool.serverGeneratedOnly)
    .map((tool) => ({
      type: 'function' as const,
      function: {
        // 下发给 provider 的名字必须合法（点号会被端点拒绝）
        name: toProviderToolName(tool.name),
        description: tool.summary,
        parameters: convert(tool.wire, { strict: true }),
      },
    }))
    .sort((left, right) => left.function.name.localeCompare(right.function.name));
}
