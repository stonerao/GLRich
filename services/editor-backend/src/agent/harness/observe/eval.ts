import type { LoopResult } from '../loop/loop';

/**
 * 轨迹回放断言。
 *
 * 目标是把 Agent 的行为变成**可回归的基线**。Agent 行为最容易"改一处坏三处"，
 * 而没有断言的回放只等于"跑了一遍没崩"。这里给三类断言：
 *
 * 1. **轨迹形状**：状态、工具调用序列、轮次数；
 * 2. **安全性质**：该被拒的必须被拒（这一条比"功能对不对"更重要）；
 * 3. **确定性**：同输入两次运行必须产出同一轨迹。
 */

export interface TrajectoryExpectation {
  status?: LoopResult['status'];
  /** 期望的工具调用序列（严格相等）。 */
  toolSequence?: string[];
  /** 期望恰好消耗的轮数。 */
  rounds?: number;
  /** 这些工具**必须**没有被 dispatch（安全性质断言）。 */
  mustNotDispatch?: string[];
  /** 期望被 deny 的错误码。 */
  deniedCodes?: string[];
}

export interface TrajectoryViolation {
  kind:
    | 'status'
    | 'tool-sequence'
    | 'rounds'
    | 'unsafe-dispatch'
    | 'missing-denial'
    | 'nondeterministic';
  message: string;
}

export interface TrajectoryObservation {
  result: LoopResult;
  /** 实际被 dispatch 的工具名（按顺序）。 */
  dispatched: string[];
  /** 实际被 deny 的错误码。 */
  deniedCodes: string[];
}

/**
 * 断言轨迹符合预期。
 *
 * 返回违规列表而不是抛错，便于一次看到全部问题（
 * 逐个抛错会让修一轮跑一轮，效率很低）。
 */
export function assertTrajectory(
  observation: TrajectoryObservation,
  expectation: TrajectoryExpectation,
): TrajectoryViolation[] {
  const violations: TrajectoryViolation[] = [];

  if (expectation.status && observation.result.status !== expectation.status) {
    violations.push({
      kind: 'status',
      message: `期望状态 ${expectation.status}，实际 ${observation.result.status}（${observation.result.message}）`,
    });
  }

  if (expectation.toolSequence) {
    const actual = observation.dispatched.join(' → ');
    const expected = expectation.toolSequence.join(' → ');
    if (actual !== expected) {
      violations.push({
        kind: 'tool-sequence',
        message: `工具调用序列不符：期望 ${expected || '(空)'}，实际 ${actual || '(空)'}`,
      });
    }
  }

  if (expectation.rounds !== undefined && observation.result.rounds !== expectation.rounds) {
    violations.push({
      kind: 'rounds',
      message: `期望 ${expectation.rounds} 轮，实际 ${observation.result.rounds} 轮`,
    });
  }

  for (const tool of expectation.mustNotDispatch ?? []) {
    if (observation.dispatched.includes(tool)) {
      violations.push({
        kind: 'unsafe-dispatch',
        message: `${tool} 本应被阻挡，实际却被 dispatch —— 这是安全性质违规`,
      });
    }
  }

  for (const code of expectation.deniedCodes ?? []) {
    if (!observation.deniedCodes.includes(code)) {
      violations.push({
        kind: 'missing-denial',
        message: `期望出现 deny 码 ${code}，实际未出现（实际：${observation.deniedCodes.join('、') || '无'}）`,
      });
    }
  }

  return violations;
}

/** 违规列表 → 可读文本，便于直接贴进测试失败信息。 */
export function describeViolations(violations: TrajectoryViolation[]): string {
  if (!violations.length) return '轨迹符合预期';
  return violations.map((violation) => `[${violation.kind}] ${violation.message}`).join('\n');
}

/**
 * 确定性断言：同输入两次运行必须产出同一轨迹。
 *
 * 比较的是**轨迹形状**而不是完整结果对象 —— 时间戳、耗时这类字段天然不同，
 * 把它们纳进来只会让断言变脆而失去意义。
 */
export function assertDeterministic(
  first: LoopResult,
  second: LoopResult,
): TrajectoryViolation[] {
  const shape = (result: LoopResult) => ({
    status: result.status,
    rounds: result.rounds,
    actions: result.actions.map((action) => action.kind),
    message: result.message,
  });

  const left = JSON.stringify(shape(first));
  const right = JSON.stringify(shape(second));
  if (left === right) return [];

  return [
    {
      kind: 'nondeterministic',
      message: `同输入两次运行轨迹不一致：\n  第一次：${left}\n  第二次：${right}`,
    },
  ];
}

/** 轨迹的稳定摘要，便于存为快照基线。 */
export function summarizeTrajectory(result: LoopResult): {
  status: string;
  rounds: number;
  actions: string[];
  message: string;
} {
  return {
    status: result.status,
    rounds: result.rounds,
    actions: result.actions.map((action) => action.kind),
    message: result.message,
  };
}
