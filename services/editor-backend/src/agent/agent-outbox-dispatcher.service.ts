import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { DataSource, Repository } from 'typeorm';
import { AgentEventStreamService } from './agent-event-stream.service';
import { AgentOutboxStatus } from './agent.types';
import { AgentOutbox } from './entities/agent-outbox.entity';

/**
 * MySQL transactional outbox 的轻量投递器。未来接入 Redis/BullMQ 时只替换 publishOne。
 */
@Injectable()
export class AgentOutboxDispatcherService
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(AgentOutboxDispatcherService.name);
  private readonly instanceId = randomUUID();
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  private lastWarningAt = 0;

  constructor(
    @InjectRepository(AgentOutbox)
    private readonly outboxRepository: Repository<AgentOutbox>,
    private readonly dataSource: DataSource,
    private readonly eventStreamService: AgentEventStreamService,
  ) {}

  onModuleInit() {
    this.timer = setInterval(() => void this.dispatchBatch(), 1_000);
    this.timer.unref();
    void this.dispatchBatch();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  private async dispatchBatch() {
    if (this.running) return;
    this.running = true;
    try {
      const claimed = await this.claimBatch();
      for (const item of claimed) {
        await this.publishOne(item);
      }
    } catch (error) {
      this.warnThrottled(error);
    } finally {
      this.running = false;
    }
  }

  private claimBatch(): Promise<AgentOutbox[]> {
    return this.dataSource.transaction(async (manager) => {
      const repository = manager.getRepository(AgentOutbox);
      const staleBefore = new Date(Date.now() - 2 * 60_000);
      await repository
        .createQueryBuilder()
        .update(AgentOutbox)
        .set({
          status: AgentOutboxStatus.PENDING,
          lockOwner: null,
          lockedAt: null,
        })
        .where('status = :status', { status: AgentOutboxStatus.PROCESSING })
        .andWhere('lockedAt < :staleBefore', { staleBefore })
        .execute();

      const items = await repository
        .createQueryBuilder('outbox')
        .setLock('pessimistic_write')
        .setOnLocked('skip_locked')
        .where('outbox.status = :status', {
          status: AgentOutboxStatus.PENDING,
        })
        .andWhere('outbox.availableAt <= :now', { now: new Date() })
        .orderBy('outbox.availableAt', 'ASC')
        .addOrderBy('outbox.createdAt', 'ASC')
        .take(20)
        .getMany();
      const lockedAt = new Date();
      for (const item of items) {
        item.status = AgentOutboxStatus.PROCESSING;
        item.attempts += 1;
        item.lockOwner = this.instanceId;
        item.lockedAt = lockedAt;
      }
      if (items.length) await repository.save(items);
      return items;
    });
  }

  private async publishOne(item: AgentOutbox) {
    try {
      this.eventStreamService.notify(item.runId);
      await this.outboxRepository.update(
        {
          id: item.id,
          status: AgentOutboxStatus.PROCESSING,
          lockOwner: this.instanceId,
        },
        {
          status: AgentOutboxStatus.PUBLISHED,
          publishedAt: new Date(),
          lockOwner: null,
          lockedAt: null,
          lastError: null,
        },
      );
    } catch (error) {
      const deadLetter = item.attempts >= 10;
      await this.outboxRepository.update(
        {
          id: item.id,
          status: AgentOutboxStatus.PROCESSING,
          lockOwner: this.instanceId,
        },
        {
          status: deadLetter
            ? AgentOutboxStatus.DEAD_LETTER
            : AgentOutboxStatus.PENDING,
          availableAt: new Date(
            Date.now() + Math.min(60_000, 2 ** item.attempts * 500),
          ),
          lockOwner: null,
          lockedAt: null,
          lastError: (error instanceof Error ? error.message : 'unknown').slice(
            0,
            2000,
          ),
        },
      );
    }
  }

  private warnThrottled(error: unknown) {
    const now = Date.now();
    if (now - this.lastWarningAt < 60_000) return;
    this.lastWarningAt = now;
    this.logger.warn(
      `Agent Outbox 暂不可用：${error instanceof Error ? error.message : 'unknown'}`,
    );
  }
}
