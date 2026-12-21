/**
 * 跨端事务协调器（M11）。
 *
 * ## 为什么需要它
 *
 * 数字孪生任务天然横跨 2D 大屏、3D 场景与数据接入。一个真实任务
 * （「把 A 栋传感器的实时数据接到三维模型上，并在大屏做热力图」）
 * 会**同时**写多个目标。而这些目标各有自己的快照与版本号，
 * 不存在数据库级的两阶段提交。
 *
 * ## 它守住的到底是什么
 *
 * 不是"保证全部成功"（做不到），而是**绝不出现静默的部分成功**。
 * 旧实现失败时只报一个笼统错误，用户看到"失败了"，但 3D 场景其实已经改了一半 ——
 * 这种状态比明确失败危险得多，因为它既没回滚也没告知。
 *
 * 因此本模块的核心产出是**准确的最终状态**：
 * 「3D 已提交且无法回滚、大屏已补偿」必须能被原样报出来。
 *
 * ## 三层递进的状态
 *
 * - `committed`：全部成功；
 * - `rolled-back`：失败且**所有**已提交步骤都成功补偿；
 * - `partially-committed`：失败，且存在**已提交但没有补偿**的步骤 ——
 *   这是唯一需要人工介入的状态，必须精确列出究竟是哪些；
 * - `uncertain`：补偿本身失败，结果不可知 —— 绝不假装已回滚。
 */

export type TransactionTargetKind = '2d-page' | '3d-scene' | 'data-access';

export interface TransactionTarget {
  /** 稳定标识：`page:home` / `scene:proj-1` / `data:access-9`。 */
  key: string;
  kind: TransactionTargetKind;
  /** 规划时观察到的版本，用于 CAS。 */
  revision: string;
}

export interface TransactionStep {
  id: string;
  /** 作用于哪个目标（`TransactionTarget.key`）。 */
  targetKey: string;
  toolName: string;
  /**
   * 逆操作。缺省表示**不可回滚** —— 这类步骤一旦提交就无法撤销，
   * 协调器必须把它如实体现在最终报告里。
   */
  compensation?: { toolName: string; args: Record<string, unknown> };
}

export interface StepResult {
  stepId: string;
  ok: boolean;
  /** 写操作回执是否确定；`false` 表示可能已提交也可能没有。 */
  confirmed: boolean;
  revisionAfter?: string;
  errorCode?: string;
  errorMessage?: string;
}

export type TransactionStatus =
  | 'committed'
  | 'rolled-back'
  | 'partially-committed'
  | 'uncertain';

export interface TransactionReport {
  status: TransactionStatus;
  /** 已成功提交且**未被补偿**的步骤。 */
  committed: string[];
  /** 已成功补偿的步骤（逆序执行）。 */
  compensated: string[];
  /** 结果不可确定的步骤（回执丢失或补偿失败）。 */
  uncertain: string[];
  /** 失败的那一步。 */
  failed: { stepId: string; code: string; message: string } | null;
  /** 人类可读的准确状态，可直接展示给用户。 */
  describe: string;
}

export interface TransactionChannel {
  /**
   * 执行一步。**任何异常都必须转成 `StepResult` 返回**，
   * 不允许把异常抛给协调器 —— 否则协调器无法区分"失败"与"结果未知"。
   */
  execute(step: TransactionStep, target: TransactionTarget): Promise<StepResult>;
  /** 执行补偿。返回是否补偿成功。 */
  compensate(step: TransactionStep, target: TransactionTarget): Promise<boolean>;
  /**
   * 读取目标当前版本（CAS 预检）。
   * 返回 null 表示目标已不存在。
   */
  readRevision(targetKey: string): Promise<string | null>;
}

export interface TransactionOptions {
  /**
   * 是否在开始前对所有目标做版本预检。
   * 默认开启：**预检能挡掉大部分冲突，且不产生任何写入** ——
   * 比"写到一半才发现版本不对"便宜得多。
   */
  preflight?: boolean;
}

/**
 * 执行跨端事务。
 *
 * 顺序保证：
 * 1. 对所有目标做 CAS 预检（任一不符立即整体放弃，零写入）；
 * 2. 按声明顺序执行步骤；
 * 3. 失败时**逆序**补偿已提交且有补偿的步骤。
 */
export async function runCrossTargetTransaction(
  targets: TransactionTarget[],
  steps: TransactionStep[],
  channel: TransactionChannel,
  options: TransactionOptions = {},
): Promise<TransactionReport> {
  const targetByKey = new Map(targets.map((target) => [target.key, target]));

  const missing = steps
    .map((step) => step.targetKey)
    .filter((key) => !targetByKey.has(key));
  if (missing.length) {
    return {
      status: 'rolled-back',
      committed: [],
      compensated: [],
      uncertain: [],
      failed: null,
      describe: `事务声明了不存在的目标：${[...new Set(missing)].sort().join('、')}，未执行任何写入。`,
    };
  }

  if (options.preflight !== false) {
    const conflicts: string[] = [];
    for (const target of targets) {
      const current = await channel.readRevision(target.key);
      if (current === null) {
        conflicts.push(`${target.key}（目标不存在）`);
      } else if (current !== target.revision) {
        conflicts.push(`${target.key}（期望 ${target.revision}，实际 ${current}）`);
      }
    }
    if (conflicts.length) {
      return {
        status: 'rolled-back',
        committed: [],
        compensated: [],
        uncertain: [],
        failed: null,
        // 零写入就挡下来，是这里最有价值的行为
        describe: `版本预检未通过，未执行任何写入：${conflicts.join('；')}`,
      };
    }
  }

  const succeeded: TransactionStep[] = [];
  const uncertain: string[] = [];
  let failed: TransactionReport['failed'] = null;

  for (const step of steps) {
    const target = targetByKey.get(step.targetKey)!;
    const result = await channel.execute(step, target);

    if (!result.confirmed) {
      // 回执不确定：不当作成功，也不当作失败 —— 必须留给人工核对
      uncertain.push(step.id);
      failed = {
        stepId: step.id,
        code: result.errorCode ?? 'AGENT_WRITE_OUTCOME_UNCERTAIN',
        message: result.errorMessage ?? '写操作回执不确定，已停止后续步骤',
      };
      break;
    }

    if (!result.ok) {
      failed = {
        stepId: step.id,
        code: result.errorCode ?? 'AGENT_STEP_FAILED',
        message: result.errorMessage ?? `${step.toolName} 执行失败`,
      };
      break;
    }

    succeeded.push(step);
  }

  if (!failed) {
    return {
      status: 'committed',
      committed: steps.map((step) => step.id),
      compensated: [],
      uncertain: [],
      failed: null,
      describe: `跨 ${targets.length} 个目标的 ${steps.length} 步已全部提交。`,
    };
  }

  // --- 逆序补偿 ---
  const compensated: string[] = [];
  const notCompensated: string[] = [];
  const compensationFailed: string[] = [];

  for (const step of [...succeeded].reverse()) {
    if (!step.compensation) {
      // 不可回滚：必须留在 committed 里并如实报出
      notCompensated.push(step.id);
      continue;
    }
    const target = targetByKey.get(step.targetKey)!;
    const ok = await channel.compensate(step, target);
    if (ok) compensated.push(step.id);
    else compensationFailed.push(step.id);
  }

  const committed = notCompensated;
  const uncertainAll = [...uncertain, ...compensationFailed];

  return {
    status: resolveStatus({ committed, uncertain: uncertainAll }),
    committed,
    compensated,
    uncertain: uncertainAll,
    failed,
    describe: describeReport({ committed, compensated, uncertain: uncertainAll, failed, targetByKey }),
  };
}

function resolveStatus(input: {
  committed: string[];
  uncertain: string[];
}): TransactionStatus {
  if (input.uncertain.length) return 'uncertain';
  if (input.committed.length) return 'partially-committed';
  return 'rolled-back';
}

/**
 * 生成准确的最终状态描述。
 *
 * 措辞是刻意具体的：**必须点名哪些目标已提交且无法回滚**。
 * 「操作失败」这种笼统说法会让用户以为什么都没发生。
 */
function describeReport(input: {
  committed: string[];
  compensated: string[];
  uncertain: string[];
  failed: TransactionReport['failed'];
  targetByKey: Map<string, TransactionTarget>;
}): string {
  const parts: string[] = [];
  if (input.failed) {
    parts.push(`步骤 ${input.failed.stepId} 失败：${input.failed.message}`);
  }
  if (input.compensated.length) {
    parts.push(`已回滚 ${input.compensated.length} 步（${input.compensated.join('、')}）`);
  }
  if (input.committed.length) {
    parts.push(
      `**已提交且无法回滚**：${input.committed.join('、')} —— 请人工核对这些目标的当前状态`,
    );
  }
  if (input.uncertain.length) {
    parts.push(`结果不确定：${input.uncertain.join('、')} —— 可能已提交也可能未提交，请刷新核对`);
  }
  if (!parts.length) return '事务已回滚，无残留改动。';
  return parts.join('；');
}

/**
 * 从一组步骤推导需要参与事务的目标集合。
 *
 * 用于调用方不必手工维护目标列表 —— 漏一个目标就可能漏掉一次预检。
 */
export function collectTransactionTargets(
  steps: TransactionStep[],
  resolve: (targetKey: string) => TransactionTarget | null,
): { targets: TransactionTarget[]; unresolved: string[] } {
  const targets: TransactionTarget[] = [];
  const unresolved: string[] = [];
  const seen = new Set<string>();

  for (const step of steps) {
    if (seen.has(step.targetKey)) continue;
    seen.add(step.targetKey);
    const target = resolve(step.targetKey);
    if (target) targets.push(target);
    else unresolved.push(step.targetKey);
  }

  return {
    targets: targets.sort((left, right) => left.key.localeCompare(right.key)),
    unresolved: unresolved.sort((left, right) => left.localeCompare(right)),
  };
}
