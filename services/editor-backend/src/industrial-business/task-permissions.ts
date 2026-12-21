import { assertTaskTransitionAllowed } from '@w3d/industrial';
import type { IndustrialFactsService } from './facts.service';
import type { IndustrialRuntimeSession } from './entities/session';
import type { IndustrialTaskRecord } from './entities/task';

export function taskPermissions(
  facts: IndustrialFactsService,
  session: IndustrialRuntimeSession,
  task: IndustrialTaskRecord,
  nowMs: number,
  canWrite: boolean,
) {
  const availableActions: Array<'advance' | 'return'> = [];
  let readonlyReason = canWrite ? '' : '当前用户无权写入该会话';
  if (!readonlyReason) {
    for (const action of ['advance', 'return'] as const) {
      try {
        const issue = task.origin === 'operations'
          ? (facts.operationsEntity(session, task.sourceRef, nowMs).issue ?? '')
          : undefined;
        assertTaskTransitionAllowed(
          facts.taskIdentity(task), action, '查询可用操作',
          facts.context(session, task.origin, nowMs), issue,
        );
        availableActions.push(action);
      } catch (error) {
        if (!readonlyReason && error instanceof Error) readonlyReason = error.message;
      }
    }
  }
  return { availableActions, readonlyReason: availableActions.length ? null : readonlyReason };
}
