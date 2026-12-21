import { ConflictException } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { IndustrialBusinessEvent } from '../../industrial-business/entities/event';
import { hashValue } from '../../industrial-business/value';
import { businessTimestampMs } from '@w3d/industrial';
import type { AgentRun } from '../entities/agent-run.entity';
import type { AgentStep } from '../entities/agent-step.entity';

const actions = new Set(['create_task', 'advance_task', 'update_alarm', 'recover_signal', 'save_inspection_record']);
export function industrialWriteAction(toolName: string): string | null {
  const match = /^(?:chart|w3d)\.industrial_(.+)$/.exec(toolName);
  return match && actions.has(match[1]) ? match[1] : null;
}

export async function verifyIndustrialWriteReceipt(manager: EntityManager, userId: string, run: AgentRun, step: AgentStep, result?: Record<string, unknown>) {
  const action = industrialWriteAction(step.toolName);
  const fail = () => { throw new ConflictException({ code: 'AGENT_INDUSTRIAL_WRITE_NOT_COMMITTED', message: '工业写入回执与已提交业务事件不一致' }); };
  if (!action || !run.projectId || !step.clientCallId) return fail();
  const receipt = result?.data as Record<string, unknown> | undefined;
  if (!receipt || receipt.applied !== true || receipt.clientRequestId !== step.clientCallId || !receipt.result || typeof receipt.result !== 'object') return fail();
  const event = await manager.getRepository(IndustrialBusinessEvent).findOne({ where: {
    businessProjectId: run.projectId, userId, clientRequestId: step.clientCallId,
  } });
  if (!event || event.businessProjectId !== run.projectId || event.userId !== userId || event.clientRequestId !== step.clientCallId) return fail();
  const args = (step.inputJson?.args || {}) as Record<string, unknown>;
  const payload = event.payload as Record<string, any>;
  const session = (event.result.session || {}) as Record<string, unknown>;
  if (session.id !== event.sessionId || session.businessProjectId !== run.projectId || session.version !== event.sessionVersion) return fail();
  if ('resultHash' in receipt) {
    const compact = { ...event.result, session: { id: session.id, businessProjectId: session.businessProjectId, version: session.version } };
    if (typeof receipt.resultHash !== 'string' || receipt.resultHash !== hashValue(event.result) || hashValue(receipt.result) !== hashValue(compact)) return fail();
  } else if (hashValue(receipt.result) !== hashValue(event.result)) return fail();
  if (action === 'create_task') {
    if (event.kind !== 'task.created' || !payload.task || ['title', 'owner', 'note'].some(key => payload.task[key] !== args[key])) return fail();
    const timeZone = (session.businessRuntime as { businessTimeZone?: string })?.businessTimeZone;
    if (!timeZone || typeof args.dueAt !== 'string' || new Date(payload.task.dueAt).getTime() !== businessTimestampMs(args.dueAt, timeZone)) return fail();
    if (args.inspectionRecordRef && (!payload.task.inspectionRecordId || !payload.task.inspectionContext
        || ![payload.task.inspectionRecordId, `${payload.task.inspectionContext.time} ${payload.task.inspectionContext.result}`].includes(args.inspectionRecordRef))) return fail();
  } else if (action === 'advance_task') {
    if (event.kind !== 'task.transitioned' || payload.action !== (args.action || 'advance') || payload.note !== args.note || ![payload.task?.id, payload.task?.title].includes(args.taskRef)) return fail();
  } else if (action === 'save_inspection_record') {
    if (event.kind !== 'observation.created' || payload.observation?.result !== args.result || payload.observation?.note !== args.note) return fail();
  } else if (action === 'update_alarm') {
    if (event.kind !== 'alarm.action' || payload.action !== args.action) return fail();
  } else if (!((event.kind === 'alarm.action' && payload.action === 'recover') || (event.kind === 'operations.recover' && payload.command?.type === 'operations.recover'))) return fail();
  return event;
}
