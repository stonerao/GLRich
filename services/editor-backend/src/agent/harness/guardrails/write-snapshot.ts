import type { AgentToolCall } from '@w3d/contracts/schemas';
import type { Guard, GuardOutcome } from './chain';

/**
 * 写前快照护栏（护栏链的 `write-snapshot` 步）。
 *
 * ## 为什么是薄适配层而不是重新实现
 *
 * 快照逻辑（悲观锁项目行、比对 `draftRevision`、幂等写入 BEFORE 快照）
 * 已经在 `AgentSnapshotService.ensureBeforeSnapshot` 里实现并被既有链路使用。
 * 护栏层的职责是**把持久化层的失败翻译成链上的判定结果**，而不是再写一遍 ——
 * 两套快照实现必然会分叉。
 *
 * ## 它守住的是什么
 *
 * 写操作在「规划时观察到的版本」和「实际提交时的版本」之间可能被别处改动。
 * 没有这一步，Agent 会基于过期视图覆盖别人的修改，而且**不会报错**。
 * 因此这里失败必须是 deny（而不是 suspend）—— 重试同一个计划没有意义，
 * 必须重新规划。
 */

export interface WriteSnapshotGuardOptions {
  /**
   * 该调用是否需要写前快照。
   * 通常由工具的 risk/target 决定：只有 WRITE 且作用到页面/项目的调用才需要。
   */
  needsSnapshot(call: AgentToolCall): boolean;
  /** 实际建立快照。抛错即视为拒绝。 */
  ensure(call: AgentToolCall): Promise<void>;
  name?: Guard['name'];
}

export function createWriteSnapshotGuard(
  options: WriteSnapshotGuardOptions,
): Guard {
  return {
    name: options.name ?? 'write-snapshot',
    async run(context): Promise<GuardOutcome> {
      const call = context.call;
      // 没有调用上下文（计划阶段）时不触发：快照只在真正要写之前建立
      if (!call) return { kind: 'allow' };
      return ensureWriteSnapshot(call, options);
    },
  };
}

/**
 * 对**单个**工具调用执行写前快照检查。
 *
 * 独立导出是因为一个步骤里可能有多个工具调用，而链是"一个步骤一次"执行的。
 * 逐调用阶段的检查由循环直接调用本函数；链上的 `write-snapshot` 节点则
 * 通过上下文取当前调用，两者共用同一实现。
 */
export async function ensureWriteSnapshot(
  call: AgentToolCall,
  options: WriteSnapshotGuardOptions,
): Promise<GuardOutcome> {
  if (!options.needsSnapshot(call)) {
    return { kind: 'allow' };
  }

  try {
    await options.ensure(call);
    return { kind: 'allow' };
  } catch (error) {
    const code = extractErrorCode(error);
    const message = extractErrorMessage(error);

    // 版本冲突必须重新规划，重试同一计划没有意义
    if (code === 'AGENT_TARGET_REVISION_CHANGED') {
      return {
        kind: 'deny',
        code,
        message: `${message}（目标版本已变化，必须重新规划而不是重试）`,
      };
    }

    return {
      kind: 'deny',
      code: code ?? 'AGENT_SNAPSHOT_FAILED',
      message: message || `写前快照失败：${call.function.name}`,
    };
  }
}

/**
 * 从多种错误形状里取出业务错误码。
 *
 * NestJS 的 `HttpException` 把错误码放在 `getResponse()` 返回的对象里，
 * 而普通 Error 放在 `code` 上 —— 两种都要认，否则前端拿不到可提示的码。
 */
export function extractErrorCode(error: unknown): string | null {
  if (!error || typeof error !== 'object') return null;

  const direct = (error as { code?: unknown }).code;
  if (typeof direct === 'string' && direct.startsWith('AGENT_')) return direct;

  const getResponse = (error as { getResponse?: () => unknown }).getResponse;
  if (typeof getResponse === 'function') {
    const response = getResponse.call(error);
    if (response && typeof response === 'object') {
      const nested = (response as { code?: unknown }).code;
      if (typeof nested === 'string') return nested;
    }
  }

  const response = (error as { response?: unknown }).response;
  if (response && typeof response === 'object') {
    const nested = (response as { code?: unknown }).code;
    if (typeof nested === 'string') return nested;
  }

  return null;
}

export function extractErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;

  const getResponse = (error as { getResponse?: () => unknown })?.getResponse;
  if (typeof getResponse === 'function') {
    const response = getResponse.call(error);
    if (response && typeof response === 'object') {
      const message = (response as { message?: unknown }).message;
      if (typeof message === 'string' && message) return message;
    }
  }
  if (typeof error === 'string') return error;
  return '写前快照失败';
}
