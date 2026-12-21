import { createHash } from 'node:crypto';

/**
 * 上下文装配（L3 编排层）。
 *
 * 本模块唯一的使命是把「**稳定前缀 + 易变后缀**」从一句约定变成**可验证的性质**。
 *
 * 为什么值得单独一层（实测依据）：
 * 缓存命中输入价与未命中价相差 **50 倍**（DeepSeek：命中 $0.003/1M 对未命中
 * $0.15/1M），实测稳定前缀命中率可达 79%。而击穿缓存最常见的做法不是"忘了
 * 缓存"，而是**顺序漂移** —— 按相关度分数排序的工具列表每轮顺序都不同，
 * 内容一字没改，缓存却全丢。这种失败**不报错**，只体现在账单上。
 *
 * 因此这里用两点结构性保证堵住它：
 * 1. `assembleContext` **总是按规范顺序 + 稳定 key 重排**，输入顺序完全不参与
 *    结果 —— 调用方即使传进来一个按相关度排好的列表，也无法影响输出；
 * 2. 单独导出 `computePrefixHash`，让"只有易变内容变化时前缀哈希必须不变"
 *    成为可以断言的数字。
 */

export type CacheClass = 'stable' | 'volatile';

export interface ContextBlock {
  /** 稳定排序键。相同内容必须产生相同键。 */
  key: string;
  cacheClass: CacheClass;
  content: string;
}

/**
 * 稳定区的规范顺序（写死，顺序变化即击穿缓存）。
 * 系统指令 → 工具表 → 实体目录。越靠前越不容易变。
 */
export const STABLE_BLOCK_ORDER = ['system', 'tool-catalog', 'entity-catalog'] as const;

/** 易变区的规范顺序。越靠后越易变，帧放最后。 */
export const VOLATILE_BLOCK_ORDER = ['state', 'history', 'frames'] as const;

export interface AssembledContext {
  /** 已按规范顺序排好的块（稳定区在前）。 */
  blocks: ContextBlock[];
  prefix: ContextBlock[];
  suffix: ContextBlock[];
  /** 稳定区内容的哈希。只随稳定区变化。 */
  prefixHash: string;
  /** 拼好的完整文本，便于直接下发或断言。 */
  text: string;
}

/**
 * 装配上下文。
 *
 * **输入顺序不影响输出**：本函数按 `cacheClass` 分区后，各自按规范顺序数组的
 * 下标、再按 `key` 字典序重排。这条是硬保证 —— 相关度排序、并发返回顺序、
 * Map 迭代顺序都不会泄漏到结果里。
 */
export function assembleContext(blocks: ContextBlock[]): AssembledContext {
  const stable = canonicalize(blocks, 'stable', STABLE_BLOCK_ORDER);
  const volatile = canonicalize(blocks, 'volatile', VOLATILE_BLOCK_ORDER);
  const ordered = [...stable, ...volatile];

  return {
    blocks: ordered,
    prefix: stable,
    suffix: volatile,
    prefixHash: computePrefixHash(stable),
    text: ordered.map((block) => block.content).join('\n\n'),
  };
}

function canonicalize(
  blocks: ContextBlock[],
  cacheClass: CacheClass,
  order: readonly string[],
): ContextBlock[] {
  const filtered = blocks.filter((block) => block.cacheClass === cacheClass);
  return [...filtered].sort((left, right) => {
    const rankDiff = orderRank(left.key, order) - orderRank(right.key, order);
    if (rankDiff !== 0) return rankDiff;
    return left.key.localeCompare(right.key);
  });
}

/** 不在规范顺序里的块排在已知块之后，仍保持确定性。 */
function orderRank(key: string, order: readonly string[]): number {
  const index = order.indexOf(key);
  return index >= 0 ? index : order.length;
}

/**
 * 计算稳定区哈希（缓存键）。
 *
 * 只吃稳定区内容，**不含易变区** —— 这正是它有意义的原因：只要它没变，
 * 上游就算缓存命中。任何易变字段混进稳定区都会让这个哈希每轮都变，
 * 而那正是要避免的故障。
 */
export function computePrefixHash(stableBlocks: ContextBlock[]): string {
  const canonical = [...stableBlocks]
    .sort((left, right) => left.key.localeCompare(right.key))
    .map((block) => `${block.key}\u0000${block.content}`)
    .join('\u0001');
  return createHash('sha256').update(canonical, 'utf8').digest('hex');
}

/**
 * 把条目列表渲染成**顺序稳定**的目录块。
 *
 * 关键：`items` 的传入顺序被完全忽略，一律按 `sortKey` 归一化后的字典序排列。
 * 需要"按相关度取 top-K"时，**先用相关度筛选，再交给本函数重排** ——
 * 这样筛选结果的内容相关度仍然生效，但顺序不会漂移。
 */
export function buildCatalogBlock<Item>(options: {
  key: string;
  cacheClass?: CacheClass;
  items: Item[];
  render: (item: Item) => string;
  sortKey?: (item: Item) => string;
}): ContextBlock {
  const { key, items, render, sortKey } = options;
  const withKeys = items.map((item) => ({
    item,
    sortKey: sortKey ? sortKey(item) : render(item),
  }));
  withKeys.sort((left, right) => left.sortKey.localeCompare(right.sortKey));

  return {
    key,
    cacheClass: options.cacheClass ?? 'stable',
    content: withKeys.map((entry) => render(entry.item)).join('\n'),
  };
}

/** 稳定区 / 易变区的调试视图，便于排查"谁把缓存弄丢了"。 */
export interface PrefixDrift {
  changed: boolean;
  keys: string[];
}

/**
 * 比较两次装配的前缀是否漂移。
 *
 * 存在的意义：当缓存命中率异常时，需要立刻回答"稳定区到底哪一块变了"。
 * 不提供这个函数的话，排查就得靠逐块 diff 文本。
 */
export function diffPrefix(
  previous: AssembledContext,
  next: AssembledContext,
): PrefixDrift {
  const previousMap = new Map(previous.prefix.map((block) => [block.key, block.content]));
  const nextMap = new Map(next.prefix.map((block) => [block.key, block.content]));

  const keys = new Set([...previousMap.keys(), ...nextMap.keys()]);
  const changedKeys = [...keys]
    .filter((key) => previousMap.get(key) !== nextMap.get(key))
    .sort((left, right) => left.localeCompare(right));

  return {
    changed: previous.prefixHash !== next.prefixHash,
    keys: changedKeys,
  };
}
