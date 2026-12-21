import { applyRiskPolicy, type RiskPolicyInput } from './envelope';

/**
 * 护栏责任链（图 4）。
 *
 * ## 为什么要有这一层
 *
 * 早期实现把护栏散落在 `normalizeDraftPlan`、`validateInput`、`claimClientStep`、
 * `ensureBeforeSnapshot` 四个地方，每处各写一半。结果是没有一个位置能回答
 * 「这次调用到底经过了哪些检查」。收口成一条链之后，**顺序本身就是契约**。
 *
 * ## 顺序为什么不能调换
 *
 * 步骤次序承载语义，不是风格问题。最关键的两处：
 *
 * - **风险策略必须在包络之后**：包络先判"是否越界"（越界 → 暂停等审批），
 *   策略再判"是否绝对禁止"（禁止 → 直接拒绝）。若把策略放前面，
 *   DESTRUCTIVE 会在包络判定之前就被拒，用户拿不到"你越界了"的准确原因；
 *   反过来若把策略放到包络判定之外的可跳过位置，删除操作就可能被审批放行。
 * - **引用解析必须在 Domain 校验之前**：`DomainSchema` 校验的是解析后的 ID，
 *   未解析的语义引用根本进不了 Domain 校验。
 *
 * 因此这里**按 `GUARD_ORDER` 常量重排**，而不是沿用传入数组的顺序 ——
 * 调用方即使打乱数组也无法改变执行次序。这与 M4 的目录块、M5 的检索是同一套纪律。
 */

export type GuardName =
  | 'wire-schema'
  | 'reference-resolve'
  | 'domain-schema'
  | 'envelope'
  | 'risk-policy'
  | 'write-snapshot'
  | 'budget';

/** 固定的执行次序。**顺序即契约，改动需同步更新单测与文档图 4。** */
export const GUARD_ORDER: readonly GuardName[] = Object.freeze([
  'wire-schema',
  'reference-resolve',
  'domain-schema',
  'envelope',
  'risk-policy',
  'write-snapshot',
  'budget',
]);

export type GuardOutcome =
  /** 通过，继续下一步。 */
  | { kind: 'allow' }
  /** 绝对禁止：拿到审批也不放行。 */
  | { kind: 'deny'; code: string; message: string }
  /** 相对越界：暂停等人工审批。 */
  | { kind: 'suspend'; reason: 'approval'; message: string }
  /** 等待客户端工具回执（走租约）。 */
  | { kind: 'suspend'; reason: 'client-tool'; message: string }
  /**
   * 指代不唯一：**反问用户，不算错误**。
   * 与 deny 的区别很重要 —— 它不该出现在错误统计里，也不该消耗预算。
   */
  | { kind: 'clarify'; question: string; candidates: unknown[] }
  /** 输出结构非法但可修复：带提示重试。 */
  | { kind: 'replan'; hint: string; attemptsLeft: number }
  /** 预算耗尽或无法继续：转人工。 */
  | { kind: 'escalate'; message: string };

export interface Guard {
  name: GuardName;
  run(context: GuardContext): Promise<GuardOutcome> | GuardOutcome;
}

/**
 * 护栏执行上下文。
 *
 * 之所以要传进来而不是让每个护栏闭包捕获：链是**一个步骤一次**执行的，
 * 而一个步骤里可能有多个工具调用。需要"当前调用"的护栏（如写前快照）
 * 必须能从上下文拿到它，否则只能在闭包里捕获某个固定调用 —— 那样
 * 多调用步骤里只有第一个会被检查。
 */
export interface GuardContext {
  /** 正在检查的工具调用；计划阶段或非调用阶段为 undefined。 */
  call?: import('@w3d/contracts/schemas').AgentToolCall;
  /** 当前轮次，便于追踪。 */
  round?: number;
}

export interface ChainResult {
  outcome: GuardOutcome;
  /** 实际执行到的护栏（按执行顺序）。 */
  executed: GuardName[];
  /** 中止在哪一步；全部通过则为 null。 */
  stoppedAt: GuardName | null;
}

export class GuardChainError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GuardChainError';
  }
}

/**
 * 执行责任链。
 *
 * 唯一非 `allow` 的结果都会中止后续步骤 —— 因为后续步骤的前提是前面已成立。
 * 例如未通过引用解析就去做 Domain 校验，只会得到一个无意义的类型错误。
 */
export async function runGuardChain(
  guards: Guard[],
  context: GuardContext = {},
): Promise<ChainResult> {
  const ordered = resolveGuardOrder(guards);
  const executed: GuardName[] = [];

  for (const guard of ordered) {
    executed.push(guard.name);
    const outcome = await guard.run(context);
    if (outcome.kind !== 'allow') {
      return { outcome, executed, stoppedAt: guard.name };
    }
  }

  return { outcome: { kind: 'allow' }, executed, stoppedAt: null };
}

/**
 * 按 `GUARD_ORDER` 重排护栏，并校验名称合法且不重复。
 *
 * 把"顺序"和"完整性"都做成运行时校验：新增护栏时忘了加进 `GUARD_ORDER`、
 * 或同一个护栏被注册两次，都会立刻失败，而不是悄悄改变行为。
 */
export function resolveGuardOrder(guards: Guard[]): Guard[] {
  if (guards.length === 0) {
    throw new GuardChainError('护栏链为空：不允许无检查地执行任何调用');
  }

  const seen = new Set<GuardName>();
  for (const guard of guards) {
    if (!GUARD_ORDER.includes(guard.name)) {
      throw new GuardChainError(
        `未知护栏 ${guard.name}：新增护栏必须登记进 GUARD_ORDER，否则顺序无定义`,
      );
    }
    if (seen.has(guard.name)) {
      throw new GuardChainError(`护栏 ${guard.name} 被重复注册`);
    }
    seen.add(guard.name);
  }

  return [...guards].sort(
    (left, right) => GUARD_ORDER.indexOf(left.name) - GUARD_ORDER.indexOf(right.name),
  );
}

/** 缺了哪些护栏。用于在循环启动时做一次完整性自检。 */
export function missingGuards(guards: Guard[]): GuardName[] {
  const present = new Set(guards.map((guard) => guard.name));
  return GUARD_ORDER.filter((name) => !present.has(name));
}

// ---------------------------------------------------------------------------
// 可直接复用的护栏：风险策略
// ---------------------------------------------------------------------------

/**
 * 把绝对风险策略包成护栏。
 *
 * 放在链中的 `risk-policy` 位置，**位于包络检查之后** ——
 * 界内调用在这里做最后的绝对判定（DESTRUCTIVE 硬拒），
 * 界外调用则更早地在包络那一步就暂停等审批了。
 */
export function createRiskPolicyGuard(
  input: () => RiskPolicyInput,
): Guard {
  return {
    name: 'risk-policy',
    run(): GuardOutcome {
      const decision = applyRiskPolicy(input());
      if (decision.kind === 'deny') {
        return { kind: 'deny', code: decision.code, message: decision.message };
      }
      return { kind: 'allow' };
    },
  };
}

/**
 * 预算护栏：耗尽即转人工。
 *
 * 明确区分"哪一维耗尽"——用户需要知道该放宽轮次还是时间，
 * 只报"失败"等于没给信息。
 */
export function createBudgetGuard(
  check: () => { exhausted: boolean; describe: () => string },
): Guard {
  return {
    name: 'budget',
    run(): GuardOutcome {
      const state = check();
      if (!state.exhausted) return { kind: 'allow' };
      return { kind: 'escalate', message: state.describe() };
    },
  };
}
