import { toWireJsonSchema } from '@w3d/contracts/schemas';

/**
 * 统一工具表（L2 能力层）。
 *
 * 存在的理由：数字孪生任务天然横跨 2D 大屏、3D 场景与数据接入
 * （「把 A 栋温度传感器的实时数据接到三维模型上，并在大屏做热力图」
 * 一句话就跨三个域）。若工具按域分散成套，模型无法在一次计划里混用它们。
 *
 * 两个关键约定：
 *
 * 1. **`domain` 只是标签，不是权限边界。** 权限由能力包络（M6）与风险等级决定。
 *    把域当权限会把"跨域"变成结构性不可能，而跨域正是数字孪生的常态。
 * 2. **`serverGeneratedOnly` 的工具模型看不到也产不出。** 这类工具
 *    （四种 `fill_*_draft`）是权限提升的通道，必须在检索与提示词两处都过滤掉，
 *    而不是靠模型自律。
 */

export type ToolDomain = '2d' | '3d' | 'data' | 'meta';
export type ToolRisk = 'READ' | 'DRAFT' | 'WRITE' | 'DESTRUCTIVE';
/** `server` 直接执行；`client` 走租约下发到编辑器。 */
export type ToolTarget = 'server' | 'client';

export interface AgentToolDef {
  /** 形如 `w3d.add_component`，前缀必须与 domain 一致。 */
  name: string;
  domain: ToolDomain;
  risk: ToolRisk;
  target: ToolTarget;
  /** 一句话说明，用于检索与提示词。 */
  summary: string;
  keywords: string[];
  /** zod 的 Wire Schema；转换后成为 provider 的 tools 参数。 */
  wire: unknown;
  requiresConfirmation: boolean;
  /** true 表示只允许服务端生成，模型不可直接调用。 */
  serverGeneratedOnly?: boolean;
  aliases?: string[];
}

/** 每个 domain 允许的工具名前缀。 */
export const DOMAIN_PREFIX: Record<ToolDomain, string> = Object.freeze({
  '2d': 'chart.',
  '3d': 'w3d.',
  data: 'data.',
  meta: 'meta.',
});

/**
 * provider 允许的工具名字符集。
 *
 * **这是个实测踩过的坑，不是猜测。** OpenAI 兼容端点对 `tools[].function.name`
 * 有严格约束（`^[a-zA-Z0-9_-]+$`），**点号会被直接拒绝**：
 *
 * ```
 * Invalid 'tools[0].name': string does not match pattern...
 * ```
 *
 * 而本模块早期就用 `${domain}.${name}`（如 `w3d.add_component`）作为下发给模型的
 * 名字 —— 于是**所有真实调用都会失败**。更麻烦的是失败形态不稳定：有的端点返回
 * 校验错误，有的被网关折叠成 502，很容易被误判成"上游不支持 tool calling"。
 *
 * 因此内部保留可读的点号名（便于与动作协议、日志对齐），**下发给 provider 时
 * 转成下划线形式**，方向由本文件统一负责。
 */
export const PROVIDER_TOOL_NAME_PATTERN = /^[a-zA-Z0-9_-]+$/;

/** 内部名 → provider 工具名（点号转下划线）。 */
export function toProviderToolName(internalName: string): string {
  return internalName.trim().replace(/\./g, '_');
}

/** provider 工具名 → 内部名（下划线转回点号）。 */
export function fromProviderToolName(providerName: string): string {
  return providerName.trim().replace(/_/g, '.');
}

/**
 * 按 provider 工具名查找工具。
 *
 * 模型回传的是下划线形式，因此必须能映射回来 —— 否则模型调用了、
 * 但本地查不到，会表现为"模型调了一个不存在的工具"。
 */
export function findToolByProviderName(
  tools: AgentToolDef[],
  providerName: string,
): AgentToolDef | null {
  const normalized = providerName.trim().toLowerCase();
  for (const tool of tools) {
    if (toProviderToolName(tool.name).toLowerCase() === normalized) return tool;
    if ((tool.aliases ?? []).some((alias) => toProviderToolName(alias).toLowerCase() === normalized)) {
      return tool;
    }
  }
  return null;
}

/**
 * 破坏性操作一律需要确认，且**不可被审批绕过**（M6 会在护栏层硬拒）。
 * 这里把规则写进注册校验，避免新增工具时漏标。
 */
export const DESTRUCTIVE_RISK: ToolRisk = 'DESTRUCTIVE';

export interface RegistryIssue {
  tool: string;
  problem: string;
}

/**
 * 校验工具表自洽。
 *
 * 这些检查刻意做成**可执行的验收条件**而不是文档约定 —— 工具表会持续增长，
 * 靠人记住"新增工具要同时给两个 schema"是不现实的。
 */
export function validateRegistry(tools: AgentToolDef[]): RegistryIssue[] {
  const issues: RegistryIssue[] = [];
  const seen = new Map<string, number>();

  for (const tool of tools) {
    const push = (problem: string) => issues.push({ tool: tool.name, problem });

    seen.set(tool.name, (seen.get(tool.name) ?? 0) + 1);

    if (!tool.name.includes('.')) {
      push('工具名必须带 domain 前缀（如 w3d.add_component）');
    } else if (!tool.name.startsWith(DOMAIN_PREFIX[tool.domain])) {
      push(`前缀与 domain 不一致：期望 ${DOMAIN_PREFIX[tool.domain]}，实际 ${tool.name}`);
    }

    // 下发给 provider 的名字必须合法。这条曾经缺失，导致所有真实调用
    // 被端点以 "Invalid 'tools[0].name'" 拒绝（有的被折叠成 502，容易被误判成
    // 上游不支持 tool calling）。这里显式守住。
    const providerName = toProviderToolName(tool.name);
    if (!PROVIDER_TOOL_NAME_PATTERN.test(providerName)) {
      push(
        `下发给 provider 的工具名非法：${providerName}（只允许 [a-zA-Z0-9_-]，且点号已自动转为下划线，请检查是否还有其它字符）`,
      );
    }

    if (tool.risk === DESTRUCTIVE_RISK && !tool.requiresConfirmation) {
      push('破坏性操作必须 requiresConfirmation=true');
    }

    if (tool.serverGeneratedOnly && tool.target !== 'server') {
      push('serverGeneratedOnly 的工具必须 target=server');
    }

    if (!tool.summary.trim()) {
      push('缺少 summary，检索会失效');
    }

    if (!tool.keywords.length) {
      push('缺少 keywords，检索会失效');
    }

    // Wire Schema 必须能下发给模型：转换失败说明作者把约束写进了 Wire Schema
    // （refine/min/regex 会被 JSON Schema 静默丢弃）。这是 M1 的纪律在工具层的落地。
    try {
      toWireJsonSchema(tool.wire, { strict: true });
    } catch (error) {
      push(`Wire Schema 无法下发：${error instanceof Error ? error.message : String(error)}`);
    }
  }

  for (const [name, count] of seen) {
    if (count > 1) issues.push({ tool: name, problem: `工具名重复 ${count} 次` });
  }

  return issues.sort(
    (left, right) =>
      left.tool.localeCompare(right.tool) || left.problem.localeCompare(right.problem),
  );
}

/** 模型可见的工具：过滤掉 serverGeneratedOnly。 */
export function visibleTools(tools: AgentToolDef[]): AgentToolDef[] {
  return tools.filter((tool) => !tool.serverGeneratedOnly);
}

export function findTool(
  tools: AgentToolDef[],
  name: string,
): AgentToolDef | null {
  const normalized = name.trim();
  for (const tool of tools) {
    if (tool.name === normalized) return tool;
    if (tool.aliases?.includes(normalized)) return tool;
  }
  return null;
}

// ---------------------------------------------------------------------------
// 路由：server 直执 / client 租约
// ---------------------------------------------------------------------------

export interface RouteDecision {
  target: ToolTarget;
  /** 需要人工确认（由能力包络与风险等级共同决定，这里只反映工具自身声明）。 */
  requiresConfirmation: boolean;
  /** 路由理由，便于审计与排查。 */
  reason: string;
}

/**
 * 决定一次工具调用如何执行。
 *
 * **server-target 通路在本里程碑打开**：早期实现把所有 server 工具挡在
 * `AGENT_CLIENT_ADAPTER_UNAVAILABLE` 后面，导致实体查询、数据聚合这类
 * 纯服务端能力完全不可用（而它们正是数字孪生最需要的一类读操作）。
 */
export function routeToolCall(tool: AgentToolDef): RouteDecision {
  if (tool.serverGeneratedOnly) {
    return {
      target: 'server',
      requiresConfirmation: false,
      reason: '服务端生成的草稿工具，模型不可直接调用',
    };
  }
  if (tool.target === 'server') {
    return {
      target: 'server',
      requiresConfirmation: tool.requiresConfirmation,
      reason: '纯服务端能力（查询/聚合），无需下发到编辑器',
    };
  }
  return {
    target: 'client',
    requiresConfirmation: tool.requiresConfirmation,
    reason: '需要操作编辑器状态，走租约下发',
  };
}

/** 某 domain 是否可与其他 domain 在同一计划里混用（数字孪生依赖跨域）。 */
export function canMixDomains(tools: AgentToolDef[]): boolean {
  return new Set(tools.map((tool) => tool.domain)).size > 1;
}
