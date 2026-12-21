import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { EntityManager, Repository } from 'typeorm';
import { normalizeAgentEventSeq } from './agent-run-input';
import {
  AgentEventPayload,
  AgentEventType,
  AgentOutboxStatus,
} from './agent.types';
import { AgentEvent } from './entities/agent-event.entity';
import { AgentOutbox } from './entities/agent-outbox.entity';
import { AgentRun } from './entities/agent-run.entity';

/** 集中维护 Event 与 Outbox 的同事务写入，避免运行编排服务承担传输细节。 */
@Injectable()
export class AgentEventStoreService {
  constructor(
    @InjectRepository(AgentEvent)
    private readonly eventRepository: Repository<AgentEvent>,
  ) {}

  listAfter(
    runId: string,
    afterEventSeq = '0',
    limit = 200,
    throughEventSeq?: string,
  ): Promise<AgentEvent[]> {
    const cursor = normalizeAgentEventSeq(afterEventSeq);
    const take = Math.max(1, Math.min(Math.trunc(limit), 500));
    const query = this.eventRepository
      .createQueryBuilder('event')
      .where('event.runId = :runId', { runId })
      .andWhere('event.eventSeq > :cursor', { cursor });
    if (throughEventSeq !== undefined) {
      query.andWhere('event.eventSeq <= :through', {
        through: normalizeAgentEventSeq(throughEventSeq),
      });
    }
    return query
      .orderBy('event.eventSeq', 'ASC')
      .take(take)
      .getMany();
  }

  async appendInTransaction(
    manager: EntityManager,
    run: AgentRun,
    eventType: AgentEventType,
    payloadJson: AgentEventPayload | null,
    stepId: string | null,
  ): Promise<AgentEvent> {
    const eventSeq = (BigInt(run.eventSeq) + 1n).toString();
    run.eventSeq = eventSeq;
    await manager.getRepository(AgentRun).save(run);

    const event = manager.getRepository(AgentEvent).create({
      id: randomUUID(),
      runId: run.id,
      stepId,
      eventSeq,
      eventType,
      payloadJson,
    });
    await manager.getRepository(AgentEvent).save(event);

    const outbox = manager.getRepository(AgentOutbox).create({
      id: randomUUID(),
      runId: run.id,
      eventId: event.id,
      idempotencyKey: `agent-event:${event.id}`,
      topic: 'agent.run.events',
      eventType,
      payloadJson: {
        eventId: event.id,
        runId: run.id,
        stepId,
        eventSeq,
        eventType,
        payload: payloadJson,
      },
      status: AgentOutboxStatus.PENDING,
      attempts: 0,
      availableAt: new Date(),
      lockOwner: null,
      lockedAt: null,
      publishedAt: null,
      lastError: null,
    });
    await manager.getRepository(AgentOutbox).save(outbox);
    return event;
  }
}
