import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { EntityManager } from 'typeorm';
import { randomUUID } from 'node:crypto';
import {
  IndustrialDomainError,
  INDUSTRIAL_POLICY_VERSION,
  sampleClock,
} from '@w3d/industrial';
import { IndustrialSession } from './entities/session';
import type { IndustrialRuntimeSession } from './entities/session';
import { IndustrialBusinessEvent } from './entities/event';
import { IndustrialSourceService } from './source.service';
import { businessToday, hashValue } from './value';

export interface IndustrialMutation {
  kind: string;
  domain: IndustrialBusinessEvent['domain'];
  entityRef?: string;
  payload: Record<string, unknown>;
  value?: Record<string, unknown>;
}

@Injectable()
export class IndustrialStoreService {
  constructor(
    readonly database: DataSource,
    readonly sources: IndustrialSourceService,
  ) {}

  response(session: IndustrialSession): Record<string, unknown> {
    const { scene, businessRuntime, ...source } = session.source;
    const renderScene = { ...scene };
    delete renderScene.businessRuntime;
    return {
      id: session.id,
      businessProjectId: session.businessProjectId,
      version: session.version,
      state: session.state,
      source: { ...source, renderHash: hashValue(renderScene) },
      businessRuntime,
    };
  }

  async session(
    manager: EntityManager,
    projectId: string,
    sessionId: string,
    userId: string,
    write: boolean,
  ): Promise<IndustrialSession> {
    await this.sources.authorize(manager, projectId, userId, write, write);
    const session = await manager.getRepository(IndustrialSession).findOne({
      where: { id: sessionId, businessProjectId: projectId },
      ...(write ? { lock: { mode: 'pessimistic_write' as const } } : {}),
    });
    if (!session) throw new NotFoundException('业务会话不存在');
    if (write && session.userId !== userId)
      throw new ForbiddenException({
        code: 'SESSION_CONTROL_FORBIDDEN',
        message: '不能控制其他用户的演示会话',
      });
    this.assertSessionPolicy(session);
    return session;
  }

  assertSessionPolicy(session: Pick<IndustrialRuntimeSession, 'state' | 'source'>) {
    if (
      session.state.policyVersion !== INDUSTRIAL_POLICY_VERSION ||
      session.source.businessRuntime.profile !== 'alumina'
    )
      throw new UnprocessableEntityException({
        code: 'SESSION_POLICY_UNAVAILABLE',
        message: '会话固定的业务规则版本不可用',
      });
  }

  async canWrite(
    manager: EntityManager,
    session: IndustrialSession,
    userId: string,
  ): Promise<boolean> {
    if (session.userId !== userId) return false;
    try {
      await this.sources.authorize(
        manager,
        session.businessProjectId,
        userId,
        true,
      );
      return true;
    } catch (error) {
      if (error instanceof ForbiddenException) return false;
      throw error;
    }
  }

  async replay(
    manager: EntityManager,
    projectId: string,
    userId: string,
    clientRequestId: string,
    requestHash: string,
  ): Promise<Record<string, unknown> | null> {
    const event = await manager.getRepository(IndustrialBusinessEvent).findOne({
      where: { businessProjectId: projectId, userId, clientRequestId },
    });
    if (!event) return null;
    if (event.requestHash !== requestHash)
      throw new ConflictException({
        code: 'IDEMPOTENCY_KEY_REUSED',
        message: '请求标识已用于不同内容',
      });
    return event.result;
  }

  async append(
    manager: EntityManager,
    session: IndustrialSession,
    userId: string,
    clientRequestId: string,
    requestHash: string,
    mutation: IndustrialMutation,
    nowMs: number,
  ): Promise<Record<string, unknown>> {
    const result = {
      session: this.response(session),
      serverNowMs: nowMs,
      ...mutation.value,
    };
    const event = manager.getRepository(IndustrialBusinessEvent).create({
      id: randomUUID(),
      businessProjectId: session.businessProjectId,
      sessionId: session.id,
      userId,
      clientRequestId,
      requestHash,
      kind: mutation.kind,
      entityRef: mutation.entityRef ?? null,
      domain: mutation.domain,
      businessDate: businessToday(
        nowMs,
        session.source.businessRuntime.businessTimeZone,
      ),
      generation: session.state.generation,
      sessionVersion: session.version,
      logicalSeconds: sampleClock(
        mutation.domain === 'production'
          ? session.state.production
          : session.state.operations,
        nowMs,
      ),
      payload: mutation.payload,
      result,
      createdAt: new Date(nowMs),
    });
    await manager
      .getRepository(IndustrialBusinessEvent)
      .createQueryBuilder()
      .insert()
      .values({
        ...event,
        payload: () => ':eventPayload',
        result: () => ':eventResult',
      })
      .setParameters({
        eventPayload: JSON.stringify(event.payload),
        eventResult: JSON.stringify(event.result),
      })
      .execute();
    return result;
  }

  async mutate(
    projectId: string,
    sessionId: string,
    userId: string,
    request: { clientRequestId: string; expectedVersion: number },
    action: string,
    run: (
      manager: EntityManager,
      session: IndustrialSession,
      nowMs: number,
    ) => Promise<IndustrialMutation> | IndustrialMutation,
  ): Promise<Record<string, unknown>> {
    return this.domain(async () =>
      this.database.transaction(async (manager) => {
        const session = await this.session(
          manager,
          projectId,
          sessionId,
          userId,
          true,
        );
        const requestHash = hashValue({ action, sessionId, request });
        const replay = await this.replay(
          manager,
          projectId,
          userId,
          request.clientRequestId,
          requestHash,
        );
        if (replay) return replay;
        if (session.version !== request.expectedVersion)
          throw new ConflictException({
            code: 'INDUSTRIAL_VERSION_CONFLICT',
            message: '会话已更新，请重新读取后操作',
            expectedVersion: request.expectedVersion,
            currentVersion: session.version,
          });
        const nowMs = Date.now();
        const mutation = await run(manager, session, nowMs);
        session.version += 1;
        await manager.getRepository(IndustrialSession).save(session);
        return this.append(
          manager,
          session,
          userId,
          request.clientRequestId,
          requestHash,
          mutation,
          nowMs,
        );
      }),
    );
  }

  async domain<T>(run: () => Promise<T>): Promise<T> {
    try {
      return await run();
    } catch (error) {
      if (error instanceof IndustrialDomainError)
        throw new ConflictException({
          code: error.code,
          message: error.message,
        });
      throw error;
    }
  }
}
