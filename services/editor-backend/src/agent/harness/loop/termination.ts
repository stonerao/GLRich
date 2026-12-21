import type { AgentToolCall } from '@w3d/contracts/schemas';

/**
 * 终止判定：**只读 `finish_reason`，不看有没有 content。**
 *
 * ## 为什么这条必须写死
 *
 * 验证阶段实测到一个假阳性：模型在返回 `200` + **空 content** +
 * `finish_reason:"stop"` 的情况下，若按"有无内容"判断就会误判为失败。
 * 这类错误在正常链路上不常出现，一旦出现就极难复现与定位。
 *
 * 因此本模块把 `finish_reason` 作为**唯一**的决策输入，并配一张显式的
 * 分派表：每一个已知取值都有确定去向，**未知取值一律 escalate 而不是当成完成** ——
 * 把新出现的 finish_reason 静默当作正常结束，是比报错严重得多的失败。
 */

export type FinishReason =
  | 'tool_calls'
  | 'stop'
  | 'length'
  | 'content_filter'
  | 'insufficient_system_resource'
  | string;

export interface ModelTurn {
  finishReason: FinishReason;
  content: string | null;
  toolCalls?: AgentToolCall[];
  /** 思考内容；thinking 模式必须原样回传（M0）。 */
  reasoningContent?: string | null;
  usage?: Record<string, unknown> | null;
}

export type TurnAction =
  /** 有工具调用：逐个走护栏链与 dispatch，不消耗轮次。 */
  | { kind: 'continue-tools'; toolCalls: AgentToolCall[] }
  /** 正常结束且有验证器：交给确定性验证器判定。 */
  | { kind: 'verify' }
  /** 正常结束且无验证器：完成。 */
  | { kind: 'done' }
  /** 输出被截断：压缩上下文后重试（消耗预算）。 */
  | { kind: 'compact-and-retry'; hint: string }
  /** 上游容量不足：退避重试，**不消耗预算、不计失败**。 */
  | { kind: 'capacity-retry'; hint: string }
  /** 内容被过滤：转人工。 */
  | { kind: 'escalate'; reason: string };

export interface TerminationOptions {
  /** 是否配置了验证器（决定 `stop` 之后是验证还是直接完成）。 */
  hasVerifier: boolean;
}

export function decideTurnAction(
  turn: ModelTurn,
  options: TerminationOptions,
): TurnAction {
  const reason = String(turn.finishReason ?? '').trim();

  switch (reason) {
    case 'tool_calls': {
      const calls = turn.toolCalls ?? [];
      if (calls.length === 0) {
        // 声称有工具调用却没给 —— 不能当成完成，也不能空转一轮
        return {
          kind: 'escalate',
          reason:
            'finish_reason 为 tool_calls 但未返回任何 tool_call，无法继续（避免空转）',
        };
      }
      return { kind: 'continue-tools', toolCalls: calls };
    }

    case 'stop':
      // 注意：这里**不检查 content 是否为空** —— 空 content + stop 是合法组合，
      // 实测出现过，按内容判断会误判为失败。
      return options.hasVerifier ? { kind: 'verify' } : { kind: 'done' };

    case 'length':
      return {
        kind: 'compact-and-retry',
        hint: '输出被长度上限截断，已压缩上下文后重试',
      };

    case 'insufficient_system_resource':
      // 上游容量不足，属基础设施问题：不消耗轮次预算、不计失败
      return {
        kind: 'capacity-retry',
        hint: '上游容量不足（insufficient_system_resource），退避后重试',
      };

    case 'content_filter':
      return {
        kind: 'escalate',
        reason: '内容被 provider 安全过滤，需要人工确认后重试',
      };

    default:
      return {
        kind: 'escalate',
        reason: `无法识别的 finish_reason："${reason}"。为避免把异常当作正常结束，已转人工。`,
      };
  }
}

/** 该动作是否消耗轮次预算。 */
export function consumesBudget(action: TurnAction): boolean {
  switch (action.kind) {
    case 'continue-tools':
      // 同一轮内的工具调用不消耗轮次（轮次计的是「模型决策」）
      return false;
    case 'capacity-retry':
      return false;
    case 'compact-and-retry':
      return true;
    case 'verify':
    case 'done':
      return true;
    case 'escalate':
      return false;
  }
}

/** 该动作是否算一次"失败"，用于熔断与错误统计。 */
export function countsAsFailure(action: TurnAction): boolean {
  return action.kind === 'escalate';
}
