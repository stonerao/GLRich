import { Injectable, NotFoundException } from '@nestjs/common';
import {
  sampleSession,
  assertBusinessWriteAllowed,
  assertTaskCreateAllowed,
  linkedBusinessAlarmId,
} from '@w3d/industrial';
import type {
  AlarmState,
  BusinessWriteContext,
  IndustrialTask,
  SampledEntity,
  TaskOrigin,
} from '@w3d/industrial';
import { compileIndustrialProfile } from '@w3d/industrial/alumina';
import type { EntityManager } from 'typeorm';
import type { IndustrialRuntimeSession } from './entities/session';
import { IndustrialTaskRecord } from './entities/task';
import { IndustrialBusinessEvent } from './entities/event';
import { businessToday, record } from './value';

export type BusinessAlarm = AlarmState &
  Record<string, unknown> & { entityId: string };

@Injectable()
export class IndustrialFactsService {
  profile(session: IndustrialRuntimeSession) {
    return compileIndustrialProfile(session.source.businessRuntime);
  }

  context(
    session: IndustrialRuntimeSession,
    origin: TaskOrigin,
    nowMs: number,
  ): BusinessWriteContext {
    return {
      session: session.state,
      today: businessToday(
        nowMs,
        session.source.businessRuntime.businessTimeZone,
      ),
      entryDomain: origin,
    };
  }

  taskIdentity(task: IndustrialTaskRecord): IndustrialTask {
    return { ...task, alarmId: task.alarmId ?? undefined };
  }

  taskProcessId(session: IndustrialRuntimeSession, task: IndustrialTaskRecord) {
    const config = session.source.businessRuntime;
    const resolved = new Set<string>();
    for (const ref of [task.sourceRef, task.entityId]) {
      const object = config.objects.find((item) => item.ref === ref);
      const candidate =
        object?.kind === 'area'
          ? object.source?.targetProcess
          : object?.source?.processId;
      const memberships = config.processes.filter((process) =>
        process.entityRefs.includes(ref),
      );
      if (memberships.length > 1) return undefined;
      if (
        typeof candidate === 'string' &&
        config.processes.some((process) => process.ref === candidate)
      )
        resolved.add(candidate);
      else if (memberships.length === 1) resolved.add(memberships[0].ref);
    }
    return resolved.size === 1 ? [...resolved][0] : undefined;
  }

  async events(
    manager: EntityManager,
    session: IndustrialRuntimeSession,
  ): Promise<IndustrialBusinessEvent[]> {
    return manager.getRepository(IndustrialBusinessEvent).find({
      where: {
        businessProjectId: session.businessProjectId,
        sessionId: session.id,
      },
      order: { sessionVersion: 'ASC' },
    });
  }

  operations(session: IndustrialRuntimeSession, nowMs: number) {
    return sampleSession(session.state, nowMs, this.profile(session));
  }

  operationsEntity(
    session: IndustrialRuntimeSession,
    entityRef: string,
    nowMs: number,
  ): SampledEntity {
    const entity = this.operations(session, nowMs).objects.find(
      (item) => item.id === entityRef,
    );
    if (!entity)
      throw new NotFoundException({
        code: 'OPERATIONS_ENTITY_NOT_FOUND',
        message: '该对象不属于会话固定配置的运行对象',
      });
    return entity;
  }

  operationsTaskEntity(session: IndustrialRuntimeSession, entityRef: string, nowMs: number, recordedTarget?: string, objects?: SampledEntity[]): SampledEntity {
    const rows = objects || this.operations(session, nowMs).objects;
    const entity = rows.find(item => item.id === entityRef);
    if (!entity) throw new NotFoundException('运行任务对象不存在');
    if (!['drone', 'robot'].includes(entity.type)) return entity;
    const targetId = recordedTarget || String(record(entity.inspectionTarget).entityId || '');
    if (!targetId || targetId === entity.id) return entity;
    const matches = rows.filter(item => !['drone', 'robot'].includes(item.type) && String(item.entityId || item.id) === targetId);
    if (matches.length !== 1) throw new NotFoundException('巡视目标不能唯一映射到运行任务对象，请选择具体对象');
    return matches[0];
  }

  entrypoints(
    session: IndustrialRuntimeSession,
    events: IndustrialBusinessEvent[],
    tasks: IndustrialTaskRecord[],
    nowMs: number,
    canWrite: boolean,
  ) {
    const profile = this.profile(session);
    const query = this.businessQuery(session, events, nowMs);
    const operations = this.operations(session, nowMs).objects;
    const entries = [
      ...operations.map((entity) => ({
        origin: 'operations' as const,
        ref: entity.id,
        entityId: String(entity.entityId || entity.id),
        name: String(entity.name || entity.id),
        alarmId: undefined as string | undefined,
      })),
      ...session.source.businessRuntime.objects
        .filter((item) => ['process', 'area', 'camera'].includes(item.kind))
        .flatMap((item) => {
          const entity = profile.getBusinessEntity(item.ref, query);
          return entity
            ? [
                {
                  origin: 'business' as const,
                  ref: item.ref,
                  entityId: String(entity.sourceEntityId || entity.id),
                  name: String(entity.name || item.ref),
                  alarmId: linkedBusinessAlarmId(
                    entity.alarm
                      ? {
                          ...entity.alarm,
                          businessProjectId: session.businessProjectId,
                          originSessionId: session.id,
                        }
                      : undefined,
                  ),
                },
              ]
            : [];
        }),
    ];
    return entries.map((entry) => {
      let taskTarget: SampledEntity | undefined;
      const availableActions: string[] = [];
      const actionReasons: Record<string, string> = {};
      for (const action of ['task.create', 'observation.create']) {
        try {
          if (!canWrite)
            throw new Error('当前会话仅供演示，正式业务记录不可写');
          const context = this.context(session, entry.origin, nowMs);
          assertBusinessWriteAllowed(context, entry.origin);
          if (action === 'task.create') {
            if (entry.origin === 'operations') taskTarget = this.operationsTaskEntity(session, entry.ref, nowMs, undefined, operations);
            assertTaskCreateAllowed(
              {
                businessProjectId: session.businessProjectId,
                originSessionId: session.id,
                entityId: taskTarget ? String(taskTarget.entityId || taskTarget.id) : entry.entityId,
                alarmId: entry.alarmId,
                origin: entry.origin,
                scenario:
                  entry.origin === 'operations'
                    ? session.state.operationsScenario
                    : session.state.businessScenario,
                configVersion: session.state.configVersion,
                policyVersion: session.state.policyVersion,
                generation: session.state.generation,
              },
              tasks.map((task) => this.taskIdentity(task)),
              context,
            );
          }
          availableActions.push(action);
        } catch (error) {
          actionReasons[action] =
            error instanceof Error ? error.message : '当前不可操作';
        }
      }
      return { ...entry, ...(taskTarget ? { taskEntityRef: taskTarget.id, taskEntityId: String(taskTarget.entityId || taskTarget.id) } : {}), availableActions, actionReasons };
    });
  }

  businessQuery(
    session: IndustrialRuntimeSession,
    events: IndustrialBusinessEvent[],
    nowMs: number,
  ) {
    const alarms: Record<string, Record<string, unknown>> = {};
    const inspections: Array<{
      entityId: string;
      time: string;
      result?: string;
      [key: string]: unknown;
    }> = [];
    for (const event of events) {
      if (event.businessDate > session.state.businessDate) continue;
      if (event.kind === 'alarm.action') {
        const alarm = record(event.payload.alarm);
        if (typeof alarm.id === 'string') alarms[alarm.id] = alarm;
      }
      if (
        event.kind === 'observation.created' &&
        (event.domain === 'business' || event.domain === 'operations')
      ) {
        const observation = record(event.payload.observation);
        if (
          typeof observation.entityId === 'string' &&
          typeof observation.time === 'string'
        )
          inspections.push(observation as (typeof inspections)[number]);
      }
    }
    return {
      scenario: session.state.businessScenario,
      date: session.state.businessDate,
      today: businessToday(
        nowMs,
        session.source.businessRuntime.businessTimeZone,
      ),
      timeZone: session.source.businessRuntime.businessTimeZone,
      alarms,
      inspections,
    };
  }

  businessEntity(
    session: IndustrialRuntimeSession,
    entityRef: string,
    events: IndustrialBusinessEvent[],
    nowMs: number,
  ) {
    const entity = this.profile(session).getBusinessEntity(
      entityRef,
      this.businessQuery(session, events, nowMs),
    );
    if (!entity)
      throw new NotFoundException({
        code: 'BUSINESS_ENTITY_NOT_FOUND',
        message: '该对象不属于会话固定配置的工序对象',
      });
    return entity;
  }

  alarm(
    session: IndustrialRuntimeSession,
    entityRef: string,
    events: IndustrialBusinessEvent[],
    nowMs: number,
  ): BusinessAlarm | null {
    const entity = this.businessEntity(session, entityRef, events, nowMs);
    if (!entity.alarm) return null;
    return {
      ...entity.alarm,
      entityId: entity.sourceEntityId || entity.id,
      businessProjectId: session.businessProjectId,
      originSessionId: session.id,
    } as BusinessAlarm;
  }
}
