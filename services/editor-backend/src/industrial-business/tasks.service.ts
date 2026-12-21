import { Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import {
  assertTaskContext,
  assertTaskCreateAllowed,
  assertTaskTransitionAllowed,
  linkedBusinessAlarmId,
} from '@w3d/industrial';
import {
  industrialCreateTaskSchema,
  industrialTaskTransitionSchema,
} from '@w3d/contracts/schemas';
import { IndustrialStoreService } from './store.service';
import { IndustrialFactsService } from './facts.service';
import { IndustrialTaskRecord } from './entities/task';
import { dueDate, parseInput, record } from './value';
import { taskObservation, taskInspectionLink, storedTaskInspection } from './task-inspection';
import { groupTaskEvents, taskRecordPreview } from './task-records';
import { taskPermissions } from './task-permissions';

@Injectable()
export class IndustrialTasksService {
  constructor(
    private readonly store: IndustrialStoreService,
    private readonly facts: IndustrialFactsService,
  ) {}

  create(projectId: string, userId: string, input: unknown) {
    const request = parseInput(industrialCreateTaskSchema, input);
    return this.store.mutate(
      projectId,
      request.sessionId,
      userId,
      request,
      'task.create',
      async (manager, session, nowMs) => {
        const events = await this.facts.events(manager, session);
        const observation = taskObservation(session, request, events);
        const entity =
          request.origin === 'operations'
            ? this.facts.operationsTaskEntity(session, request.entityRef, nowMs, typeof observation?.entityId === 'string' ? observation.entityId : undefined)
            : this.facts.businessEntity(
                session,
                request.entityRef,
                events,
                nowMs,
              );
        const sourceInspector = request.origin === 'operations'
          ? this.facts.operationsEntity(session, request.entityRef, nowMs)
          : null;
        const link = taskInspectionLink(this.facts, session, {
          ...request,
          inspectorRef: request.inspectorRef || (sourceInspector && ['drone', 'robot'].includes(sourceInspector.type) ? sourceInspector.id : undefined),
        }, entity, observation, nowMs);
        const entityId =
          request.origin === 'operations'
            ? String(entity.entityId || entity.id)
            : String(entity.sourceEntityId || entity.id);
        const alarm =
          request.origin === 'business'
            ? this.facts.alarm(session, request.entityRef, events, nowMs)
            : null;
        const task = manager.getRepository(IndustrialTaskRecord).create({
          id: randomUUID(),
          businessProjectId: projectId,
          originSessionId: session.id,
          entityId,
          sourceRef: request.origin === 'business' ? entityId : entity.id,
          origin: request.origin,
          alarmId: linkedBusinessAlarmId(alarm ?? undefined) ?? null,
          scenario:
            request.origin === 'operations'
              ? session.state.operationsScenario
              : session.state.businessScenario,
          businessDate:
            request.origin === 'business'
              ? session.state.businessDate
              : this.facts.context(session, request.origin, nowMs).today,
          configVersion: session.state.configVersion,
          policyVersion: session.state.policyVersion,
          generation: session.state.generation,
          status: 'pending',
          version: 1,
          title: request.draft.title,
          owner: request.draft.owner,
          dueAt: dueDate(
            request.draft.dueAt,
            session.source.businessRuntime.businessTimeZone,
            nowMs,
          ),
          note: request.draft.note,
          createdBy: userId,
          createdAt: new Date(nowMs),
          updatedAt: new Date(nowMs),
        });
        const existing = await manager
          .getRepository(IndustrialTaskRecord)
          .find({
            where: {
              businessProjectId: projectId,
              originSessionId: session.id,
            },
          });
        assertTaskCreateAllowed(
          this.facts.taskIdentity(task),
          existing.map((item) => this.facts.taskIdentity(item)),
          this.facts.context(session, request.origin, nowMs),
        );
        await manager.getRepository(IndustrialTaskRecord).insert(task);
        const view = { ...task, ...link, entityName: entity.name };
        return {
          kind: 'task.created',
          domain: request.origin,
          entityRef: entityId,
          payload: { task: view },
          value: { task: view },
        };
      },
    );
  }

  transition(
    projectId: string,
    taskId: string,
    userId: string,
    input: unknown,
  ) {
    const request = parseInput(industrialTaskTransitionSchema, input);
    return this.store.mutate(
      projectId,
      request.sessionId,
      userId,
      request,
      `task.transition:${taskId}`,
      async (manager, session, nowMs) => {
        const repository = manager.getRepository(IndustrialTaskRecord);
        const task = await repository.findOne({
          where: { id: taskId, businessProjectId: projectId },
          lock: { mode: 'pessimistic_write' },
        });
        if (!task) throw new NotFoundException('任务不存在');
        assertTaskContext(
          this.facts.taskIdentity(task),
          this.facts.context(session, task.origin, nowMs),
        );
        const issue =
          task.origin === 'operations'
            ? (this.facts.operationsEntity(session, task.sourceRef, nowMs)
                .issue ?? '')
            : undefined;
        task.status = assertTaskTransitionAllowed(
          this.facts.taskIdentity(task),
          request.action,
          request.note,
          this.facts.context(session, task.origin, nowMs),
          issue,
        );
        task.note = request.note;
        task.version += 1;
        task.updatedAt = new Date(nowMs);
        await repository.save(task);
        const view = { ...task, ...storedTaskInspection(task, await this.facts.events(manager, session)) };
        return {
          kind: 'task.transitioned',
          domain: task.origin,
          entityRef: task.entityId,
          payload: { task: view, action: request.action, note: request.note },
          value: { task: view },
        };
      },
    );
  }

  async list(projectId: string, sessionId: string, userId: string, recordLimit?: number) {
    return this.store.domain(async () =>
      this.store.database.transaction(async (manager) => {
        const session = await this.store.session(
          manager,
          projectId,
          sessionId,
          userId,
          false,
        );
        const nowMs = Date.now();
        const events = await this.facts.events(manager, session);
        const taskEvents = groupTaskEvents(events);
        const tasks = await manager.getRepository(IndustrialTaskRecord).find({
          where: { businessProjectId: projectId, originSessionId: sessionId },
          order: { createdAt: 'DESC' },
        });
        const today = this.facts.context(session, 'business', nowMs).today;
        const canWrite = await this.store.canWrite(manager, session, userId);
        const result = tasks.flatMap((task) => {
          // 工序历史重建状态；运行回放仍显示当前任务，避免模拟游标改写处理历史。
          const records = (taskEvents.get(task.id) || []).filter(
            (event) =>
              (task.origin === 'operations' ||
                event.businessDate <= session.state.businessDate),
          );
          if (!records.length) return [];
          const visible =
            task.origin === 'business' && session.state.businessDate !== today
              ? ({
                  ...task,
                  ...record(records.at(-1)?.payload.task),
                } as IndustrialTaskRecord)
              : task;
          const permissions = taskPermissions(this.facts, session, visible, nowMs, canWrite);
          return [
            {
              ...visible,
              ...storedTaskInspection(task, taskEvents.get(task.id) || []),
              processId: this.facts.taskProcessId(session, visible),
              ...taskRecordPreview(records, recordLimit, false),
              ...permissions,
            },
          ];
        });
        return {
          session: this.store.response(session),
          serverNowMs: nowMs,
          tasks: result,
          entities: this.facts.entrypoints(
            session,
            events,
            tasks,
            nowMs,
            canWrite,
          ),
        };
      }),
    );
  }
}
