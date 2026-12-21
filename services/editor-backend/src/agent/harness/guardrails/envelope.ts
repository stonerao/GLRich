import type { ToolRisk, ToolTarget } from '../tools/registry';

/**
 * 风险策略与单调能力包络（护栏层，纯函数）。
 *
 * 这一层回答两个不同的问题，必须分开：
 *
 * - **能力包络**：这次重规划是否超出了用户已批准的范围？（越界 → 暂停等审批）
 * - **风险策略**：这个操作本身是否被允许？（违规 → 直接拒绝，**审批也不能放行**）
 *
 * 之所以必须分开：如果把 DESTRUCTIVE 也交给包络判定，那么只要用户在审批时
 * 勾选了更大的包络，删除操作就会被放行 —— 而产品对删除的承诺是"硬拒绝"。
 * 因此**策略是绝对约束，包络是相对约束**。
 */

export const RISK_ORDER: Record<ToolRisk, number> = Object.freeze({
  READ: 0,
  DRAFT: 1,
  WRITE: 2,
  DESTRUCTIVE: 3,
});

/** 包络里允许的最大风险等级。`DESTRUCTIVE` 不出现在任何可批准包络中。 */
export type EnvelopeRisk = 'READ' | 'DRAFT' | 'WRITE';

export interface CapabilityEnvelope {
  /** 允许调用的工具名集合。 */
  tools: string[];
  /** 允许的风险等级上限。 */
  maxRisk: EnvelopeRisk;
  /** 允许作用的实体 / 资源 id 集合。 */
  targets: string[];
  /** 允许的 token 预算上限。 */
  maxTokens: number;
}

export type EnvelopeViolation =
  | { type: 'tool'; tool: string }
  | { type: 'risk'; risk: ToolRisk; allowed: EnvelopeRisk }
  | { type: 'target'; target: string }
  | { type: 'budget'; tokens: number; allowed: number };

export type EnvelopeDecision =
  | { kind: 'continue'; reason: 'narrowed-or-equal' }
  | { kind: 'require-approval'; violations: EnvelopeViolation[] };

/**
 * 判断重规划能否在已批准的包络内自动继续。
 *
 * **规则只有一条：不扩张就放行，一扩张就重新审批。**
 *
 * 这条替代了「预先审批完整计划并按 planHash 锁死步骤」。引入循环后，
 * 第 2 轮的步骤在第 1 轮审批时并不存在，锁步骤必然失效；而把审批对象
 * 上移到「能力包络」并用**单调性**判定，就能同时满足两件事：
 * 计划收窄（少做几步、换等价工具）不打扰用户，能力升级一定拦得住。
 */
export function decideReplan(
  approved: CapabilityEnvelope,
  next: CapabilityEnvelope,
): EnvelopeDecision {
  const violations: EnvelopeViolation[] = [];

  const approvedTools = new Set(approved.tools);
  for (const tool of next.tools) {
    if (!approvedTools.has(tool)) violations.push({ type: 'tool', tool });
  }

  if (RISK_ORDER[next.maxRisk] > RISK_ORDER[approved.maxRisk]) {
    violations.push({ type: 'risk', risk: next.maxRisk, allowed: approved.maxRisk });
  }

  const approvedTargets = new Set(approved.targets);
  for (const target of next.targets) {
    if (!approvedTargets.has(target)) violations.push({ type: 'target', target });
  }

  if (next.maxTokens > approved.maxTokens) {
    violations.push({ type: 'budget', tokens: next.maxTokens, allowed: approved.maxTokens });
  }

  if (violations.length === 0) {
    return { kind: 'continue', reason: 'narrowed-or-equal' };
  }
  return { kind: 'require-approval', violations: sortViolations(violations) };
}

/** 违规项排序，保证输出确定（同输入同输出）。 */
function sortViolations(violations: EnvelopeViolation[]): EnvelopeViolation[] {
  return [...violations].sort((left, right) => {
    if (left.type !== right.type) return left.type.localeCompare(right.type);
    return describeViolation(left).localeCompare(describeViolation(right));
  });
}

export function describeViolation(violation: EnvelopeViolation): string {
  switch (violation.type) {
    case 'tool':
      return `新增工具 ${violation.tool}`;
    case 'risk':
      return `风险等级升到 ${violation.risk}（上限 ${violation.allowed}）`;
    case 'target':
      return `新增作用目标 ${violation.target}`;
    case 'budget':
      return `预算扩大到 ${violation.tokens}（上限 ${violation.allowed}）`;
  }
}

/** 用户批准后，把包络**扩张到并集**（只增不减，保持单调）。 */
export function expandEnvelope(
  approved: CapabilityEnvelope,
  granted: CapabilityEnvelope,
): CapabilityEnvelope {
  return {
    tools: uniqueSorted([...approved.tools, ...granted.tools]),
    maxRisk:
      RISK_ORDER[granted.maxRisk] > RISK_ORDER[approved.maxRisk]
        ? granted.maxRisk
        : approved.maxRisk,
    targets: uniqueSorted([...approved.targets, ...granted.targets]),
    maxTokens: Math.max(approved.maxTokens, granted.maxTokens),
  };
}

/**
 * 计划收窄：把包络**收缩**到实际用到的范围。
 *
 * 好处是最小权限：批准一次之后立刻收回到真正需要的范围，
 * 后续重规划只要想多做一点就必须重新问用户，而不是继承一个过宽的授权。
 */
export function narrowEnvelope(
  approved: CapabilityEnvelope,
  used: CapabilityEnvelope,
): CapabilityEnvelope {
  const approvedTools = new Set(approved.tools);
  const approvedTargets = new Set(approved.targets);
  return {
    tools: uniqueSorted(used.tools.filter((tool) => approvedTools.has(tool))),
    maxRisk:
      RISK_ORDER[used.maxRisk] < RISK_ORDER[approved.maxRisk]
        ? used.maxRisk
        : approved.maxRisk,
    targets: uniqueSorted(used.targets.filter((target) => approvedTargets.has(target))),
    maxTokens: Math.min(used.maxTokens, approved.maxTokens),
  };
}

function uniqueSorted(values: string[]): string[] {
  return [...new Set(values)].sort((left, right) => left.localeCompare(right));
}

// ---------------------------------------------------------------------------
// 风险策略（绝对约束）
// ---------------------------------------------------------------------------

export interface RiskPolicyInput {
  toolName: string;
  risk: ToolRisk;
  target: ToolTarget;
  serverGeneratedOnly?: boolean;
  requiresConfirmation: boolean;
  /** 该调用是否已获得人工确认。 */
  approved: boolean;
}

export type RiskPolicyDecision =
  | { kind: 'ok'; requiresConfirmation: boolean }
  | { kind: 'deny'; code: string; message: string };

/**
 * 绝对风险策略。
 *
 * 三条不能让步的规则：
 * 1. **DESTRUCTIVE 硬拒绝** —— 拿到审批也不放行。产品对删除的承诺是"禁用"，
 *    不是"需要确认"。若把它交给包络，用户在审批时勾大包络就绕过去了。
 * 2. **模型不可直接调用 serverGeneratedOnly 工具** —— 那四种 `fill_*_draft`
 *    是权限提升通道，必须结构上堵死。
 * 3. **WRITE 必须确认** —— 且确认绑定的是当前计划指纹（由外层负责绑定）。
 */
export function applyRiskPolicy(input: RiskPolicyInput): RiskPolicyDecision {
  if (input.risk === 'DESTRUCTIVE') {
    return {
      kind: 'deny',
      code: 'AGENT_DESTRUCTIVE_EXECUTION_DISABLED',
      message: `高风险操作 ${input.toolName} 被安全策略阻止，人工确认也不能放行。`,
    };
  }

  if (input.serverGeneratedOnly && input.target !== 'server') {
    return {
      kind: 'deny',
      code: 'AGENT_TOOL_TARGET_MISMATCH',
      message: `${input.toolName} 是服务端生成型工具，不允许下发到编辑器执行。`,
    };
  }

  return {
    kind: 'ok',
    requiresConfirmation: input.requiresConfirmation || input.risk === 'WRITE',
  };
}
