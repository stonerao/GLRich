import type { AgentEntity, AgentEntityKind, AgentEntitySpace } from '@w3d/contracts/schemas';
import { inferSpaceFromName, normalizeComparableText } from './units';

/**
 * 实体图（L1 本体层）。
 *
 * 现实约束：项目里只有组件 `{id,name,type}` 与变量 `{name,value}`，
 * 没有结构化的楼栋/楼层/房间层级。因此空间字段来自**命名推断**并带
 * `inferred: true`；调用方不得把它当成权威结构。
 *
 * 图本身只做索引与查询，不做任何决策 —— 决策在 reference-resolver 里，
 * 便于分别测试与替换。
 */

/** 构建实体图的输入：描述符，由适配器从项目数据填充。 */
export interface EntityGraphDescriptor {
  projectId?: string;
  projectName?: string;
  components?: Array<{
    id: string;
    name: string;
    type?: string;
    visible?: boolean;
    locked?: boolean;
    /** 组件配置里若已带权威空间信息，优先于命名推断。 */
    space?: AgentEntitySpace;
    aliases?: string[];
  }>;
  variables?: Array<{ name: string; aliases?: string[] }>;
  /**
   * 点位。`name` 可缺失 —— 输入边界的契约要诚实反映真实数据
   * （有些点位只有 id），实体侧的 `name` 仍保证非空，缺失时回退为 id。
   */
  buildingPoints?: Array<{ id: string; name?: string; aliases?: string[] }>;
}

export interface EntityGraph {
  entities: AgentEntity[];
  byId: Map<string, AgentEntity>;
  /** 归一化名称 → 实体（同名保留全部，用于判歧义）。 */
  byNormalizedName: Map<string, AgentEntity[]>;
  byKind: Map<AgentEntityKind, AgentEntity[]>;
}

export function buildEntityGraph(descriptor: EntityGraphDescriptor): EntityGraph {
  const entities: AgentEntity[] = [];

  if (descriptor.projectId) {
    entities.push({
      id: descriptor.projectId,
      kind: 'project',
      name: descriptor.projectName || descriptor.projectId,
    });
  }

  for (const component of descriptor.components ?? []) {
    // 权威空间信息优先；没有才退到命名推断，且必带 inferred 标记。
    const space = component.space ?? inferSpaceFromName(component.name);
    entities.push({
      id: component.id,
      kind: 'component',
      name: component.name || component.id,
      typeName: component.type,
      aliases: component.aliases,
      space,
      visible: component.visible,
      locked: component.locked,
    });
  }

  for (const variable of descriptor.variables ?? []) {
    entities.push({
      id: variable.name,
      kind: 'variable',
      name: variable.name,
      aliases: variable.aliases,
    });
  }

  for (const point of descriptor.buildingPoints ?? []) {
    entities.push({
      id: point.id,
      kind: 'building-point',
      name: point.name || point.id,
      aliases: point.aliases,
    });
  }

  return indexEntities(entities);
}

export function indexEntities(entities: AgentEntity[]): EntityGraph {
  const byId = new Map<string, AgentEntity>();
  const byNormalizedName = new Map<string, AgentEntity[]>();
  const byKind = new Map<AgentEntityKind, AgentEntity[]>();

  for (const entity of entities) {
    byId.set(entity.id, entity);

    const kindBucket = byKind.get(entity.kind) ?? [];
    kindBucket.push(entity);
    byKind.set(entity.kind, kindBucket);

    // 名称与别名都进同一张索引：别名与真名在解析时地位相同。
    const keys = new Set<string>([entity.name, ...(entity.aliases ?? [])]);
    for (const key of keys) {
      const normalized = normalizeComparableText(key);
      if (!normalized) continue;
      const bucket = byNormalizedName.get(normalized) ?? [];
      if (!bucket.includes(entity)) bucket.push(entity);
      byNormalizedName.set(normalized, bucket);
    }
  }

  // 桶内按 id 排序，保证后续"取第一个候选"这类操作是确定性的。
  for (const bucket of byNormalizedName.values()) {
    bucket.sort((left, right) => left.id.localeCompare(right.id));
  }

  return { entities, byId, byNormalizedName, byKind };
}

/**
 * 模糊名称匹配：按归一化后的包含 / 编辑距离打分，分数相同按 id 排序。
 *
 * 刻意不做任何"取最优"的决策，只返回**排序后的候选列表** ——
 * 是否可接受由 resolver 判断，这样阈值与歧义策略集中在一处。
 */
export function findByNameCandidates(
  graph: EntityGraph,
  query: string,
  limit = 10,
): Array<{ entity: AgentEntity; score: number }> {
  const normalizedQuery = normalizeComparableText(query);
  if (!normalizedQuery) return [];

  const scored: Array<{ entity: AgentEntity; score: number }> = [];
  for (const entity of graph.entities) {
    const score = scoreName(normalizedQuery, entity);
    if (score > 0) scored.push({ entity, score });
  }

  scored.sort((left, right) => {
    if (right.score !== left.score) return right.score - left.score;
    return left.entity.id.localeCompare(right.entity.id);
  });
  return scored.slice(0, limit);
}

function scoreName(normalizedQuery: string, entity: AgentEntity): number {
  const keys = [entity.name, ...(entity.aliases ?? [])].map(normalizeComparableText);
  let best = 0;
  for (const key of keys) {
    if (!key) continue;
    if (key === normalizedQuery) best = Math.max(best, 1);
    else if (key.includes(normalizedQuery)) {
      // 越接近整体越可信："空调"命中"a栋3层空调01"不如命中"空调1"
      best = Math.max(best, 0.6 + 0.3 * (normalizedQuery.length / key.length));
    } else if (normalizedQuery.includes(key)) {
      best = Math.max(best, 0.5 + 0.3 * (key.length / normalizedQuery.length));
    } else {
      const similarity = 1 - normalizedEditDistance(key, normalizedQuery) / Math.max(key.length, normalizedQuery.length);
      if (similarity > 0.6) best = Math.max(best, similarity * 0.7);
    }
  }
  return best;
}

/** 归一化编辑距离（0-1）。用于容忍错别字与顺序差异。 */
function normalizedEditDistance(left: string, right: string): number {
  const rows = left.length + 1;
  const cols = right.length + 1;
  let previous = Array.from({ length: cols }, (_, index) => index);
  let current = new Array<number>(cols);

  for (let row = 1; row < rows; row += 1) {
    current[0] = row;
    for (let col = 1; col < cols; col += 1) {
      const substitution = previous[col - 1] + (left[row - 1] === right[col - 1] ? 0 : 1);
      current[col] = Math.min(previous[col] + 1, current[col - 1] + 1, substitution);
    }
    [previous, current] = [current, previous];
  }
  return previous[cols - 1];
}

/** 空间条件过滤。空条件视为不限制。 */
export function matchesSpace(
  entity: AgentEntity,
  filter: AgentEntitySpace | undefined,
): boolean {
  if (!filter) return true;
  const own = entity.space;
  if (!own) return false;

  const checks: Array<[string | undefined, string | undefined]> = [
    [filter.building, own.building],
    [filter.floor, own.floor],
    [filter.room, own.room],
  ];

  for (const [expected, actual] of checks) {
    if (!expected) continue;
    if (!actual) return false;
    if (normalizeComparableText(expected) !== normalizeComparableText(actual)) return false;
  }
  return true;
}
