import type { AgentMessageUsage, AgentToolCall } from '@w3d/contracts/schemas';
import type { GuardOutcome } from '../guardrails/chain';
import type { AgentBudget } from '../session/budget';
import type { VerificationOutcome } from '../perceive/verifier';
import {
  decideTurnAction,
  type ModelTurn,
  type TerminationOptions,
  type TurnAction,
} from './termination';
import {
  isNoProgress,
  signToolCalls,
  type CallSignature,
  type NoProgressOptions,
} from './no-progress';

/**
 * 有界 Agent 循环（图 3 的实现）。
 *
 * ## 这是整个 Harness 的汇合点
 *
 * 前面七个模块（消息日志 / 契约 / 解析 / Provider / 上下文 / 工具 / 护栏 / 感知）
 * 各自可独立测试，但都还没被真实调用路径接上。本模块就是那条路径。
 *
 * ## 为什么所有依赖都注入
 *
 * 循环本身只负责**编排与终止判定**：装配上下文、调模型、按 `finish_reason`
 * 分派、跑护栏链、下发工具、验证、记账。真正的实现通过 `LoopDeps` 注入，
 * 因此整条循环可以在**零 API 调用**下完整测试（含失败与超时路径）。
 *
 * ## 三条硬规则
 *
 * 1. **终止只看 `finish_reason`**（`termination.ts`），不看有无 content；
 * 2. **容量类错误与同轮工具调用不消耗轮次预算** —— 轮次计的是「模型决策」；
 * 3. **每个 tool_call 都必须有配对的结果**（含错误结果），否则回放会 400。
 */

export interface ToolDispatchResult {
  callId: string;
  /** 供模型阅读的结果文本。 */
  content: string;
  /** 是否为错误结果（错误也必须回填，不能凭空推进）。 */
  isError?: boolean;
}

export interface LoopDeps {
  /** 装配上下文（M4）。每轮重建，前缀走缓存。 */
  assembleContext(): Promise<{ text: string; prefixHash: string }>;
  /** 调用模型。返回原始 turn，由本模块判定终止。 */
  callModel(input: {
    contextText: string;
    round: number;
  }): Promise<ModelTurn>;
  /** 跑护栏责任链（M6）。deny / suspend / clarify 都会中止本轮。 */
  runGuards(call: AgentToolCall): Promise<GuardOutcome>;
  /** 下发工具（M5 的 server 直执 / client 租约）。 */
  dispatch(call: AgentToolCall): Promise<ToolDispatchResult>;
  /** 把消息原样写入日志（M0）。tool_calls 与结果都必须落库。 */
  append(message: {
    role: 'assistant' | 'tool';
    content: string | null;
    toolCalls?: AgentToolCall[];
    toolCallId?: string;
    reasoningContent?: string | null;
    finishReason?: string;
  }): Promise<void>;
  /**
   * 记录一轮模型调用（用量 + `finish_reason`）。
   *
   * 之所以一次传入两者而不是只传 usage：`finish_reason` 分布是核心观测指标之一
   * （容量抖动、内容过滤、截断的发生率都靠它），而只有循环知道它。
   * 早期版本只传 usage，导致 trace 里 finish_reason 只能记成占位值。
   */
  recordTurn(turn: { finishReason: string; usage: AgentMessageUsage | null }): void;
  /** 预算（M3）。 */
  budget: AgentBudget;
  /** 确定性验证器（M7）；不配置则 stop 即完成。 */
  verify?(): Promise<VerificationOutcome>;
  /** 压缩上下文（M4），`length` 时调用。 */
  compactContext?(): Promise<void>;
}

export type LoopStatus =
  | 'completed'
  | 'escalated'
  /** 等人工审批（护栏 suspend:approval）。 */
  | 'awaiting-approval'
  /** 等客户端工具回执（护栏 suspend:client-tool）。 */
  | 'awaiting-client'
  /** 指代不唯一，需反问用户（不算错误）。 */
  | 'needs-clarification'
  /** 输出结构非法，带提示重试（由调用方决定是否再跑一次）。 */
  | 'replan'
  /** 无进展早停。 */
  | 'stalled';

export interface LoopResult {
  status: LoopStatus;
  /** 模型决策轮数（不含同轮内的工具调用）。 */
  rounds: number;
  /** 执行过的动作序列，便于审计与排查。 */
  actions: TurnAction[];
  /** 模型可见的收尾说明。 */
  message: string;
  /** 需要反问用户时的措辞（status 为 needs-clarification 时有值）。 */
  question?: string;
  /** 无进展 / 失败时的诊断信息，可作 retryHint 回灌。 */
  hint?: string;
  verification?: VerificationOutcome;
}

export interface LoopOptions extends TerminationOptions {
  /** 最大模型决策轮数；默认取预算里的设置。 */
  maxRounds?: number;
  noProgress?: NoProgressOptions;
  /** 同一轮内允许的最大工具调用次数，防止单轮失控。 */
  maxToolCallsPerTurn?: number;
  /**
   * 连续容量类重试的上限。
   *
   * 容量类不消耗轮次预算，因此**必须另设上限**，否则上游持续返回
   * `insufficient_system_resource` 时循环会无限空转（不消耗预算 = 永不终止）。
   * 这是"不消耗预算"这条规则的必要配套。
   */
  maxConsecutiveCapacityRetries?: number;
}

const DEFAULT_MAX_TOOL_CALLS_PER_TURN = 12;
const DEFAULT_MAX_CAPACITY_RETRIES = 3;

export async function runAgentLoop(
  deps: LoopDeps,
  options: LoopOptions,
): Promise<LoopResult> {
  const actions: TurnAction[] = [];
  const maxToolCallsPerTurn = options.maxToolCallsPerTurn ?? DEFAULT_MAX_TOOL_CALLS_PER_TURN;
  const maxCapacityRetries =
    options.maxConsecutiveCapacityRetries ?? DEFAULT_MAX_CAPACITY_RETRIES;
  let previousSignatures: CallSignature[] = [];
  let capacityRetries = 0;
  let round = 0;
  let lastMessage = '';

  // 轮次循环：每一轮 = 一次模型决策。轮次预算由循环显式记账，
  // 因为「同轮工具调用不消耗轮次」这条只有循环自己知道边界在哪。
  for (;;) {
    const budget = deps.budget.snapshot();
    if (budget.exhausted) {
      return {
        status: 'escalated',
        rounds: round,
        actions,
        message: deps.budget.describeExhaustion(),
      };
    }

    round += 1;
    const context = await deps.assembleContext();
    const turn = await deps.callModel({ contextText: context.text, round });

    const action = decideTurnAction(turn, options);
    actions.push(action);

    deps.recordTurn({
      finishReason: String(turn.finishReason),
      usage: (turn.usage ?? null) as AgentMessageUsage | null,
    });

    // --- 同轮内的工具调用：不消耗轮次，原地继续 ---
    if (action.kind === 'continue-tools') {
      deps.budget.consume('decision'); // 这一轮的决策已发生
      lastMessage = turn.content ?? lastMessage;

      if (action.toolCalls.length > maxToolCallsPerTurn) {
        return {
          status: 'escalated',
          rounds: round,
          actions,
          message: `单轮工具调用数 ${action.toolCalls.length} 超过上限 ${maxToolCallsPerTurn}，已中止以避免失控。`,
        };
      }

      // 无进展检测：与上一轮（或上一次同轮调用）比对
      const signatures = signToolCalls(action.toolCalls, options.noProgress);
      const progress = isNoProgress(previousSignatures, signatures, options.noProgress);
      if (progress.stuck) {
        return {
          status: 'stalled',
          rounds: round,
          actions,
          message: '连续两次调用了等价的工具与参数，判定为无进展并早停。',
          hint: progress.reason,
        };
      }
      previousSignatures = signatures;

      // assistant 的 tool_call 必须原样落库，否则回放 400（M0 不变量）
      await deps.append({
        role: 'assistant',
        content: turn.content ?? null,
        toolCalls: action.toolCalls,
        reasoningContent: turn.reasoningContent ?? null,
        finishReason: turn.finishReason,
      });

      for (const call of action.toolCalls) {
        const guarded = await deps.runGuards(call);

        if (guarded.kind === 'deny') {
          return {
            status: 'escalated',
            rounds: round,
            actions,
            message: guarded.message,
            hint: guarded.code,
          };
        }
        if (guarded.kind === 'suspend') {
          return {
            status: guarded.reason === 'approval' ? 'awaiting-approval' : 'awaiting-client',
            rounds: round,
            actions,
            message: guarded.message,
          };
        }
        if (guarded.kind === 'clarify') {
          return {
            status: 'needs-clarification',
            rounds: round,
            actions,
            message: guarded.question,
            question: guarded.question,
          };
        }
        if (guarded.kind === 'replan') {
          return {
            status: 'replan',
            rounds: round,
            actions,
            message: guarded.hint,
            hint: guarded.hint,
          };
        }
        if (guarded.kind === 'escalate') {
          return { status: 'escalated', rounds: round, actions, message: guarded.message };
        }

        // 工具结果必须成对回填 —— 即便失败也要回填，否则配对断裂
        const result = await deps.dispatch(call);
        await deps.append({
          role: 'tool',
          content: result.content,
          toolCallId: call.id,
        });
      }

      // 回到"读 finish_reason"，不递增轮次
      continue;
    }

    // --- 正常结束 ---
    if (action.kind === 'done') {
      deps.budget.consume('decision');
      return {
        status: 'completed',
        rounds: round,
        actions,
        message: turn.content ?? lastMessage ?? '已完成',
      };
    }

    if (action.kind === 'verify') {
      deps.budget.consume('decision');
      const verification = await deps.verify!();
      if (verification.verdict === 'pass') {
        return {
          status: 'completed',
          rounds: round,
          actions,
          message: turn.content ?? '已通过验证',
          verification,
        };
      }
      // fail 直接把确定性结论回灌，进入下一轮；不消耗额外轮次（本轮已计）
      lastMessage = verification.describe;
      if (verification.verdict === 'fail') {
        previousSignatures = []; // 画面确实变了，重置无进展基线
        continue;
      }
      return {
        status: 'escalated',
        rounds: round,
        actions,
        message: `无法确定是否达标：${verification.describe}`,
        verification,
      };
    }

    // --- 需要重试 ---
    if (action.kind === 'capacity-retry') {
      // 容量类不消耗轮次预算；轮次回退，因为这一轮没有真正的决策产出。
      round -= 1;
      deps.budget.consume('capacity-retry');
      capacityRetries += 1;
      if (capacityRetries > maxCapacityRetries) {
        // 不消耗预算就意味着不会自然终止，必须显式兜底
        return {
          status: 'escalated',
          rounds: round,
          actions,
          message: `上游连续 ${maxCapacityRetries} 次容量不足（insufficient_system_resource），已转人工。`,
          hint: action.hint,
        };
      }
      continue;
    }

    if (action.kind === 'compact-and-retry') {
      deps.budget.consume('decision');
      await deps.compactContext?.();
      continue;
    }

    // --- escalate ---
    return {
      status: 'escalated',
      rounds: round,
      actions,
      message: action.reason,
    };
  }
}
