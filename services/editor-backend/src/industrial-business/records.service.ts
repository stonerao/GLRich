import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { In } from 'typeorm';
import {
  assertAlarmActionAllowed,
  assertBusinessWriteAllowed,
  formatBusinessTimestamp,
} from '@w3d/industrial';
import {
  industrialAlarmActionSchema,
  industrialObservationSchema,
} from '@w3d/contracts/schemas';
import { IndustrialStoreService } from './store.service';
import { IndustrialFactsService } from './facts.service';
import { IndustrialTaskRecord } from './entities/task';
import { IndustrialBusinessEvent } from './entities/event';
import { parseInput, record } from './value';

@Injectable()
export class IndustrialRecordsService {
  constructor(
    private readonly store: IndustrialStoreService,
    private readonly facts: IndustrialFactsService,
  ) {}

  alarmAction(projectId: string, userId: string, input: unknown) {
    const request = parseInput(industrialAlarmActionSchema, input);
    return this.store.mutate(
      projectId,
      request.sessionId,
      userId,
      request,
      'alarm.action',
      async (manager, session, nowMs) => {
        const events = await this.facts.events(manager, session);
        const alarm = this.facts.alarm(
          session,
          request.entityRef,
          events,
          nowMs,
        );
        if (!alarm)
          throw new NotFoundException({
            code: 'ALARM_NOT_FOUND',
            message: '当前对象没有工序异常',
          });
        const tasks = await manager.getRepository(IndustrialTaskRecord).find({
          where: {
            businessProjectId: projectId,
            originSessionId: session.id,
          },
        });
        assertAlarmActionAllowed(
          alarm,
          request.action,
          tasks.map((task) => this.facts.taskIdentity(task)),
          this.facts.context(session, 'business', nowMs),
        );
        if (request.action === 'recover') alarm.signalState = 'recovered';
        if (request.action === 'acknowledge')
          alarm.handlingState = 'acknowledged';
        if (request.action === 'process') alarm.handlingState = 'processing';
        if (request.action === 'complete') alarm.handlingState = 'completed';
        const time = formatBusinessTimestamp(
          new Date(nowMs).toISOString(),
          session.source.businessRuntime.businessTimeZone,
        );
        if (request.action === 'recover') alarm.recoveredAt = time;
        alarm.records = [
          ...(Array.isArray(alarm.records) ? alarm.records : []),
          { action: request.action, time, userId },
        ];
        return {
          kind: 'alarm.action',
          domain: 'business',
          entityRef: alarm.entityId,
          payload: { alarm, action: request.action },
          value: { alarm },
        };
      },
    );
  }

  observe(projectId: string, userId: string, input: unknown) {
    const request = parseInput(industrialObservationSchema, input);
    return this.store.mutate(
      projectId,
      request.sessionId,
      userId,
      request,
      'observation.create',
      async (manager, session, nowMs) => {
        assertBusinessWriteAllowed(
          this.facts.context(session, request.origin, nowMs),
          request.origin,
        );
        const events = await this.facts.events(manager, session);
        const profile = this.facts.profile(session);
        const entity =
          request.origin === 'operations'
            ? this.facts.operationsEntity(session, request.entityRef, nowMs)
            : this.facts.businessEntity(
                session,
                request.entityRef,
                events,
                nowMs,
              );
        const inspectorRef = request.inspectorRef ||
          (request.origin === 'operations' && ['drone', 'robot'].includes(String(entity.type)) ? String(entity.id) : undefined);
        let inspection: Record<string, unknown> | undefined;
        if (inspectorRef) {
          if (request.origin !== 'operations') throw new BadRequestException('工序观察不能附加运行巡视身份');
          const snapshot = this.facts.operations(session, nowMs);
          const inspector = snapshot.objects.find((item) => item.id === inspectorRef && ['drone', 'robot'].includes(item.type));
          if (!inspector) throw new BadRequestException('巡视对象不属于会话固定配置');
          const target = record(inspector.inspectionTarget);
          if (entity.id !== inspector.id && String(entity.entityId || entity.id) !== target.entityId)
            throw new BadRequestException('观察对象与巡视设备当前目标不一致');
          inspection = {
            inspectorId: inspector.id,
            routeId: record(inspector.route).id,
            position: structuredClone(inspector.position),
            missionTime: snapshot.operations.seconds,
            waypoint: target.name,
            operator: inspector.name,
            entityId: target.entityId || inspector.id,
          };
        }
        const camera = request.cameraRef
          ? profile.getCameras(session.state.businessScenario).find((item) => item.id === request.cameraRef)
          : undefined;
        if (
          request.cameraRef &&
          !camera
        )
          throw new BadRequestException('摄像头不属于会话固定配置');
        const entityId =
          request.origin === 'operations'
            ? String(entity.entityId || entity.id)
            : String(entity.sourceEntityId || entity.id);
        const observation = {
          id: randomUUID(),
          businessProjectId: projectId,
          originSessionId: session.id,
          origin: request.origin,
          entityId,
          sourceRef: request.origin === 'business' ? entityId : entity.id,
          scenario:
            request.origin === 'operations'
              ? session.state.operationsScenario
              : session.state.businessScenario,
          generation: session.state.generation,
          configVersion: session.state.configVersion,
          policyVersion: session.state.policyVersion,
          time: formatBusinessTimestamp(
            new Date(nowMs).toISOString(),
            session.source.businessRuntime.businessTimeZone,
          ),
          result: request.result,
          note: request.note,
          cameraRef: request.cameraRef ?? null,
          ...(inspection || {}),
          ...(camera ? { cameraContext: { id: camera.id, name: camera.name, position: structuredClone(camera.position) } } : {}),
          userId,
        };
        return {
          kind: 'observation.created',
          domain: request.origin,
          entityRef: String(observation.entityId),
          payload: { observation },
          value: { observation },
        };
      },
    );
  }

  async alarms(projectId: string, sessionId: string, userId: string) {
    return this.store.domain(async () =>
      this.store.database.transaction(async (manager) => {
        const session = await this.store.session(
          manager,
          projectId,
          sessionId,
          userId,
          false,
        );
        const serverNowMs = Date.now();
        const events = await this.facts.events(manager, session);
        const profile = this.facts.profile(session);
        const query = this.facts.businessQuery(session, events, serverNowMs);
        const tasks = await manager
          .getRepository(IndustrialTaskRecord)
          .find({
            where: { businessProjectId: projectId, originSessionId: sessionId },
          });
        const canWrite = await this.store.canWrite(manager, session, userId);
        const references = session.source.businessRuntime.objects
          .filter(
            (item) =>
              item.kind === 'process' ||
              item.kind === 'area' ||
              item.kind === 'camera',
          )
          .map((item) => item.ref);
        const alarms = new Map<string, Record<string, unknown>>();
        for (const ref of references) {
          const entity = profile.getBusinessEntity(ref, query);
          if (!entity?.alarm) continue;
          const alarm = {
            ...entity.alarm,
            entityId: entity.sourceEntityId || entity.id,
            businessProjectId: projectId,
            originSessionId: sessionId,
          };
          const availableActions: string[] = [];
          const actionReasons: Record<string, string> = {};
          for (const action of [
            'acknowledge',
            'process',
            'recover',
            'complete',
          ] as const) {
            try {
              if (!canWrite)
                throw new Error('当前会话仅供演示，正式业务记录不可写');
              assertAlarmActionAllowed(
                alarm,
                action,
                tasks.map((task) => this.facts.taskIdentity(task)),
                this.facts.context(session, 'business', serverNowMs),
              );
              availableActions.push(`alarm.${action}`);
            } catch (error) {
              actionReasons[`alarm.${action}`] =
                error instanceof Error ? error.message : '当前不可操作';
            }
          }
          alarms.set(alarm.id, { ...alarm, availableActions, actionReasons });
        }
        return {
          session: this.store.response(session),
          serverNowMs,
          alarms: [...alarms.values()],
        };
      }),
    );
  }

  async observations(projectId: string, sessionId: string, userId: string) {
    return this.store.domain(async () =>
      this.store.database.transaction(async (manager) => {
        const session = await this.store.session(
          manager,
          projectId,
          sessionId,
          userId,
          false,
        );
        const events = await manager.getRepository(IndustrialBusinessEvent).find({
          where: { businessProjectId: projectId, sessionId, kind: In(['alarm.action', 'observation.created']) },
          select: { id: true, kind: true, domain: true, businessDate: true, sessionVersion: true, payload: true },
          order: { sessionVersion: 'ASC' },
        });
        const nowMs = Date.now();
        const tasks = await manager
          .getRepository(IndustrialTaskRecord)
          .find({
            where: { businessProjectId: projectId, originSessionId: sessionId },
          });
        const canWrite = await this.store.canWrite(manager, session, userId);
        return {
          session: this.store.response(session),
          serverNowMs: nowMs,
          entities: this.facts.entrypoints(
            session,
            events,
            tasks,
            nowMs,
            canWrite,
          ),
          cameras: this.facts
            .profile(session)
            .getCameras(session.state.businessScenario)
            .map((camera) => ({ id: camera.id, name: camera.name })),
          observations: events
            .filter(
              (event) =>
                event.kind === 'observation.created' &&
                (event.domain === 'operations' ||
                  event.businessDate <= session.state.businessDate),
            )
            .map((event) => record(event.payload.observation))
            .reverse(),
        };
      }),
    );
  }
}
