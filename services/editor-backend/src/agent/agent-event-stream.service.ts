import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Observable } from 'rxjs';
import { Repository } from 'typeorm';
import { normalizeAgentEventSeq } from './agent-run-input';
import { AgentEvent } from './entities/agent-event.entity';

export interface AgentStreamMessage {
  id?: string;
  event: string;
  data: Record<string, unknown>;
}

/**
 * 事件以 MySQL 为事实源，轮询可跨实例恢复；SSE 仅负责低延迟传输，不承载运行状态。
 */
@Injectable()
export class AgentEventStreamService {
  private readonly wakeListeners = new Map<string, Set<() => void>>();
  private readonly connectionsByUser = new Map<string, number>();
  private totalConnections = 0;

  constructor(
    @InjectRepository(AgentEvent)
    private readonly eventRepository: Repository<AgentEvent>,
  ) {}

  /** Outbox 发布后唤醒本实例订阅者；跨实例仍由数据库轮询兜底。 */
  notify(runId: string): void {
    this.wakeListeners.get(runId)?.forEach((listener) => listener());
  }

  /** 单实例限制慢连接放大；多实例部署还应在网关或 Redis 做全局限制。 */
  acquireConnection(userId: string): () => void {
    const userConnections = this.connectionsByUser.get(userId) ?? 0;
    if (userConnections >= 3 || this.totalConnections >= 200) {
      throw new HttpException(
        {
          code: 'AGENT_STREAM_LIMIT_REACHED',
          message: 'Agent 事件连接过多，请关闭旧页面后重试',
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    this.connectionsByUser.set(userId, userConnections + 1);
    this.totalConnections += 1;
    let released = false;
    return () => {
      if (released) return;
      released = true;
      const remaining = (this.connectionsByUser.get(userId) ?? 1) - 1;
      if (remaining > 0) this.connectionsByUser.set(userId, remaining);
      else this.connectionsByUser.delete(userId);
      this.totalConnections = Math.max(0, this.totalConnections - 1);
    };
  }

  create(runId: string, afterEventSeq: string): Observable<AgentStreamMessage> {
    const initialCursor = normalizeAgentEventSeq(afterEventSeq);
    return new Observable<AgentStreamMessage>((subscriber) => {
      let cursor = initialCursor;
      let polling = false;
      let consecutiveFailures = 0;

      const poll = async () => {
        if (polling || subscriber.closed) return;
        polling = true;
        try {
          const events = await this.eventRepository
            .createQueryBuilder('event')
            .where('event.runId = :runId', { runId })
            .andWhere('event.eventSeq > :cursor', { cursor })
            .orderBy('event.eventSeq', 'ASC')
            .take(200)
            .getMany();
          for (const event of events) {
            if (subscriber.closed) break;
            cursor = event.eventSeq;
            subscriber.next({
              id: event.eventSeq,
              event: event.eventType,
              data: {
                id: event.id,
                runId: event.runId,
                stepId: event.stepId,
                seq: event.eventSeq,
                type: event.eventType,
                payload: event.payloadJson,
                createdAt: event.createdAt.toISOString(),
              },
            });
          }
          consecutiveFailures = 0;
        } catch {
          consecutiveFailures += 1;
          if (consecutiveFailures === 1 || consecutiveFailures % 10 === 0) {
            subscriber.next({
              event: 'agent_stream_warning',
              data: {
                code: 'AGENT_EVENT_SOURCE_UNAVAILABLE',
                retryable: true,
              },
            });
          }
        } finally {
          polling = false;
        }
      };

      const pollTimer = setInterval(() => void poll(), 3_000);
      const heartbeatTimer = setInterval(
        () =>
          subscriber.next({
            event: 'heartbeat',
            data: { timestamp: Date.now() },
          }),
        15_000,
      );
      const wake = () => void poll();
      const listeners = this.wakeListeners.get(runId) ?? new Set<() => void>();
      listeners.add(wake);
      this.wakeListeners.set(runId, listeners);
      void poll();

      return () => {
        clearInterval(pollTimer);
        clearInterval(heartbeatTimer);
        listeners.delete(wake);
        if (!listeners.size) this.wakeListeners.delete(runId);
      };
    });
  }
}
