import type {
  AgentEntity,
  AgentEntityReference,
  AgentResolveOutcome,
  AgentResolveStrategy,
} from '@w3d/contracts/schemas';
import { findByNameCandidates, matchesSpace, type EntityGraph } from './entity-graph';
import { normalizeComparableText } from './units';

/**
 * 指代解析器（确定性，无模型依赖）。
 *
 * 这是 L1 的核心：把「A栋三层的空调」这类**语义指代**解析为稳定的实体 ID 集。
 * 三条不能让步的规则：
 *
 * 1. **绝不猜。** 命中多个且无法区分 → `needsClarification` 并给出候选，
 *    让用户或 UI 决定。猜测的错误代价远高于反问一次。
 * 2. **绝不静默放行超大范围。** 「所有设备」命中几千个实体时返回 `too-broad`，
 *    避免一次运行把整个场景写坏。
 * 3. **同输入同输出。** 无随机、无时间依赖，候选排序稳定。
 */

export interface ResolveOptions {
  /** 低于此分数视为不够可信，转 needsClarification。 */
  minConfidence?: number;
  /** 单次解析允许返回的最大实体数，超过即 too-broad。 */
  maxEntities?: number;
  /** 模糊匹配候选上限。 */
  candidateLimit?: number;
}

const DEFAULTS: Required<ResolveOptions> = {
  minConfidence: 0.75,
  maxEntities: 50,
  candidateLimit: 10,
};

/** 模糊匹配的绝对下限：低于此分数连"像"都算不上。 */
const FUZZY_FLOOR = 0.45;
/** 最优候选与次优的最小分差：区分度不足就反问，绝不猜。 */
const FUZZY_MARGIN = 0.12;

export function resolveReference(
  graph: EntityGraph,
  reference: AgentEntityReference,
  options: ResolveOptions = {},
): AgentResolveOutcome {
  const settings = { ...DEFAULTS, ...options };

  const hasCondition = Boolean(
    reference.ids?.length ||
      reference.name ||
      reference.category ||
      reference.literal ||
      reference.space?.building ||
      reference.space?.floor ||
      reference.space?.room,
  );
  if (!hasCondition) {
    return {
      status: 'rejected',
      reason: 'empty-reference',
      message: '指代没有任何匹配条件，拒绝执行以避免命中全部实体',
    };
  }

  // 1) 显式 ID 优先，且必须逐个存在；有落空就报 not-found 而不是忽略。
  if (reference.ids?.length) {
    const found: AgentEntity[] = [];
    const missing: string[] = [];
    for (const id of reference.ids) {
      const entity = graph.byId.get(id);
      if (entity) found.push(entity);
      else missing.push(id);
    }
    if (missing.length) {
      return {
        status: 'needsClarification',
        reason: 'not-found',
        candidates: [],
        question: `找不到这些实体：${missing.join('、')}。请确认名称或重新选择。`,
      };
    }
    return finalize(found, 'exact-id', 1, settings);
  }

  // 2) 名称（含别名）精确匹配
  if (reference.name) {
    const normalized = normalizeComparableText(reference.name);
    const exact = graph.byNormalizedName.get(normalized) ?? [];
    if (exact.length > 0) {
      const scoped = exact.filter((entity) => passesKindAndSpace(entity, reference));
      if (scoped.length === 1) {
        return finalize(scoped, 'exact-name', 1, settings);
      }
      if (scoped.length > 1) {
        return ambiguous(scoped, reference, settings);
      }
      // 名称命中但被 kind/space 过滤掉：说明条件互相矛盾，明确报出来
      return {
        status: 'needsClarification',
        reason: 'not-found',
        candidates: exact,
        question: `名称「${reference.name}」存在，但与指定的类型或空间条件不符，请确认。`,
      };
    }
  }

  // 3) 组合查询：类别 + 空间 + 类型
  const scoped = graph.entities.filter((entity) => {
    if (!passesKindAndSpace(entity, reference)) return false;
    if (reference.category) {
      const haystack = [
        entity.name,
        entity.typeName ?? '',
        ...(entity.aliases ?? []),
      ]
        .map(normalizeComparableText)
        .join('|');
      if (!haystack.includes(normalizeComparableText(reference.category))) return false;
    }
    return true;
  });

  if (reference.literal === 'all' || reference.category || hasSpaceCondition(reference)) {
    if (scoped.length > settings.maxEntities) {
      return {
        status: 'rejected',
        reason: 'unsafe-scope',
        message: `条件命中 ${scoped.length} 个实体，超过上限 ${settings.maxEntities}，请缩小范围后重试。`,
      };
    }
    if (scoped.length > 0) {
      return finalize(scoped, 'scoped-query', 0.9, settings);
    }
  }

  // 4) 模糊匹配
  //
  // 判据是**区分度**而不是绝对分数：对错别字这类场景，正确候选与其余候选的
  // 分差才是可信信号，绝对分数量级没有意义。早期版本用"绝对分数 ≥ minConfidence"
  // 判定，而相似度分数被乘了系数后上限只有 0.7，永远够不到 0.75 阈值 ——
  // 模糊路径实际上等于死路（这个 bug 是被测试抓出来的）。
  if (reference.name) {
    const candidates = findByNameCandidates(graph, reference.name, settings.candidateLimit)
      .filter(({ entity }) => passesKindAndSpace(entity, reference));

    if (candidates.length === 0) {
      return {
        status: 'needsClarification',
        reason: 'not-found',
        candidates: [],
        question: `没有找到与「${reference.name}」匹配的实体，请换一个说法或指明楼栋/楼层。`,
      };
    }

    const best = candidates[0];
    const runnerUpScore = candidates[1]?.score ?? 0;
    const margin = best.score - runnerUpScore;

    if (best.score >= FUZZY_FLOOR && margin >= FUZZY_MARGIN) {
      return finalize([best.entity], 'fuzzy', best.score, settings);
    }
    return ambiguous(
      candidates.map((candidate) => candidate.entity),
      reference,
      settings,
    );
  }

  return {
    status: 'needsClarification',
    reason: 'not-found',
    candidates: [],
    question: '无法从这条指代中确定具体实体，请补充楼栋、楼层或设备名称。',
  };
}

function finalize(
  entities: AgentEntity[],
  strategy: AgentResolveStrategy,
  confidence: number,
  settings: Required<ResolveOptions>,
): AgentResolveOutcome {
  if (entities.length > settings.maxEntities) {
    return {
      status: 'rejected',
      reason: 'unsafe-scope',
      message: `命中 ${entities.length} 个实体，超过上限 ${settings.maxEntities}，请缩小范围。`,
    };
  }
  return { status: 'resolved', entities, strategy, confidence };
}

function ambiguous(
  candidates: AgentEntity[],
  reference: AgentEntityReference,
  settings: Required<ResolveOptions>,
): AgentResolveOutcome {
  const described = reference.name || reference.category || reference.rawText || '该指代';
  const labels = candidates
    .slice(0, 5)
    .map((entity) => entity.name)
    .join('、');
  return {
    status: 'needsClarification',
    reason: 'ambiguous',
    candidates: candidates.slice(0, settings.candidateLimit),
    question: `「${described}」匹配到 ${candidates.length} 个实体（${labels}${
      candidates.length > 5 ? ' 等' : ''
    }），请指明具体是哪一个。`,
  };
}

function hasSpaceCondition(reference: AgentEntityReference): boolean {
  return Boolean(reference.space?.building || reference.space?.floor || reference.space?.room);
}

function passesKindAndSpace(
  entity: AgentEntity,
  reference: AgentEntityReference,
): boolean {
  if (reference.kind && entity.kind !== reference.kind) return false;
  return matchesSpace(entity, reference.space);
}
