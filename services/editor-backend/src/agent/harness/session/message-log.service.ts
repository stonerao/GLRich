import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { DataSource, EntityManager, Repository } from 'typeorm';
import { AgentConversation } from '../../entities/agent-conversation.entity';
import { AgentMessage } from '../../entities/agent-message.entity';
import { normalizeToolCalls, normalizeUsage, projectToProviderMessages } from './message-projection';
import type {
  AgentMessageRole,
  AppendAgentMessageInput,
  MessageLogRow,
  ProviderMessage,
} from './message-log.types';

/** 单次回放的默认与上限，避免一次把整个会话读进内存。 */
const DEFAULT_REPLAY_LIMIT = 200;
const MAX_REPLAY_LIMIT = 500;
const MAX_RECENT_CONTEXT_BYTES = 96 * 1024;

/**
 * Harness 消息日志：append-only 的读写入口。
 *
 * 两条设计要点：
 * 1. **发号用会话行悲观锁自增**（`agent_conversations.messageSeq`），与
 *    `agent-event-store` 在 `agent_runs.eventSeq` 上的做法同构，避免
 *    `count(*) + 1` 的并发竞态。
 * 2. **写入后不更新**，回放即原始载荷；投影逻辑全在纯函数里，便于脱库单测。
 */
@Injectable()
export class MessageLogService {
  constructor(
    @InjectRepository(AgentMessage)
    private readonly messageRepository: Repository<AgentMessage>,
    @InjectDataSource()
    private readonly dataSource: DataSource,
  ) {}

  /**
   * 追加一条消息。带 `idempotencyKey` 时重复调用返回既有行，不新增、不烧号。
   */
  async append(
    input: AppendAgentMessageInput,
    manager?: EntityManager,
  ): Promise<AgentMessage> {
    assertRole(input.role);

    if (input.idempotencyKey) {
      const existing = await this.findByIdempotencyKey(input.idempotencyKey, manager);
      if (existing) return existing;
    }

    if (manager) {
      return this.appendWithin(manager, input);
    }
    return this.dataSource.transaction((tx) => this.appendWithin(tx, input));
  }

  /** 按会话游标回放消息，供"每轮从消息日志重建上下文"使用。 */
  async listAfter(
    conversationId: string,
    afterSeq = '0',
    limit = DEFAULT_REPLAY_LIMIT,
  ): Promise<AgentMessage[]> {
    const cursor = normalizeSeq(afterSeq);
    const take = clampLimit(limit);
    return this.messageRepository
      .createQueryBuilder('message')
      .where('message.conversationId = :conversationId', { conversationId })
      .andWhere('message.seq > :cursor', { cursor })
      .orderBy('message.seq', 'ASC')
      .take(take)
      .getMany();
  }

  /** 向前翻页读取最近消息，返回值仍按 seq 升序，消息载荷保持原样。 */
  async listBefore(
    conversationId: string,
    beforeSeq?: string,
    limit = DEFAULT_REPLAY_LIMIT,
  ): Promise<AgentMessage[]> {
    const query = this.messageRepository
      .createQueryBuilder('message')
      .where('message.conversationId = :conversationId', { conversationId });
    if (beforeSeq !== undefined) {
      query.andWhere('message.seq < :cursor', { cursor: normalizeSeq(beforeSeq) });
    }
    const rows = await query
      .orderBy('message.seq', 'DESC')
      .take(clampLimit(limit))
      .getMany();
    return rows.reverse();
  }

  /** 读取整个会话（受上限截断，按 seq 升序）。 */
  async listByConversation(
    conversationId: string,
    limit = MAX_REPLAY_LIMIT,
  ): Promise<AgentMessage[]> {
    return this.messageRepository
      .createQueryBuilder('message')
      .where('message.conversationId = :conversationId', { conversationId })
      .orderBy('message.seq', 'ASC')
      .take(clampLimit(limit))
      .getMany();
  }

  /**
   * 投影为 provider 消息数组。
   * 这是回放给模型的唯一出口，保真规则见 message-projection.ts。
   */
  toProviderMessages(rows: MessageLogRow[]): ProviderMessage[] {
    return projectToProviderMessages(rows);
  }

  /** 只复制可见的文本记录。保留原序号，分支从同一位置继续，绝不关联原运行和工具。 */
  async copyDialogue(
    manager: EntityManager,
    sourceId: string,
    branchId: string,
    through: string,
  ) {
    await manager.query(
      `INSERT INTO agent_messages (id, conversationId, seq, role, content, finishReason, createdAt)
       SELECT UUID(), ?, seq, role, content, finishReason, createdAt
       FROM agent_messages
       WHERE conversationId = ? AND seq <= CAST(? AS UNSIGNED)
         AND role IN ('user', 'assistant')
         AND toolCalls IS NULL AND content IS NOT NULL`,
      [branchId, sourceId, through],
    );
  }

  /** 取本轮之前的最近上下文，截断时从完整 user 轮次开始，避免孤立的工具回执。 */
  async recentBefore(
    conversationId: string,
    beforeSeq: string,
    afterSeq?: string,
    manager?: EntityManager,
  ): Promise<ProviderMessage[]> {
    const repository = manager?.getRepository(AgentMessage) ?? this.messageRepository;
    const query = repository
      .createQueryBuilder('message')
      .where('message.conversationId = :conversationId', { conversationId })
      .andWhere('message.seq < :beforeSeq', { beforeSeq: normalizeSeq(beforeSeq) });
    if (afterSeq !== undefined) {
      query.andWhere('message.seq > :afterSeq', { afterSeq: normalizeSeq(afterSeq) });
    }
    const rows = await query
      .orderBy('message.seq', 'DESC')
      .take(100)
      .getMany();
    rows.reverse();
    let start = rows.length;
    let bytes = 0;
    let roundBytes = 0;
    for (let index = rows.length - 1; index >= 0; index--) {
      const row = rows[index];
      roundBytes += Buffer.byteLength(JSON.stringify({
        content: row.content, parts: row.parts, toolCalls: row.toolCalls,
        reasoningContent: row.reasoningContent, toolCallId: row.toolCallId,
      }), 'utf8');
      if (row.role !== 'user') continue;
      // 按完整轮次裁掉旧历史；最近一轮即使超预算也原样保留。
      if (start < rows.length && bytes + roundBytes > MAX_RECENT_CONTEXT_BYTES) break;
      start = index;
      bytes += roundBytes;
      roundBytes = 0;
    }
    return this.toProviderMessages(rows.slice(start));
  }

  /** 未找到会话时抛 404，避免把业务错误伪装成空结果。 */
  async assertConversationExists(
    conversationId: string,
    manager?: EntityManager,
  ): Promise<void> {
    const repository = (manager ?? this.dataSource.manager).getRepository(
      AgentConversation,
    );
    const exists = await repository.exists({ where: { id: conversationId } });
    if (!exists) throw new NotFoundException('Agent 会话不存在');
  }

  private async appendWithin(
    manager: EntityManager,
    input: AppendAgentMessageInput,
  ): Promise<AgentMessage> {
    const conversationRepository = manager.getRepository(AgentConversation);
    const messageRepository = manager.getRepository(AgentMessage);

    // 悲观锁住会话行：既串行化发号，也顺带校验会话存在。
    const conversation = await conversationRepository.findOne({
      where: { id: input.conversationId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!conversation) throw new NotFoundException('Agent 会话不存在');

    // 锁内复查幂等键：并发的两个同键请求只有一个能走到这里。
    if (input.idempotencyKey) {
      const existing = await messageRepository.findOne({
        where: { idempotencyKey: input.idempotencyKey },
      });
      if (existing) return existing;
    }

    const seq = (BigInt(conversation.messageSeq) + 1n).toString();
    conversation.messageSeq = seq;
    await conversationRepository.save(conversation);

    const message = messageRepository.create({
      id: randomUUID(),
      conversationId: input.conversationId,
      runId: input.runId ?? null,
      seq,
      role: input.role,
      content: input.content ?? null,
      parts: input.parts ?? null,
      toolCalls: normalizeToolCalls(input.toolCalls),
      toolCallId: input.toolCallId ?? null,
      reasoningContent: input.reasoningContent ?? null,
      finishReason: input.finishReason ?? null,
      usage: input.usage ?? null,
      attachmentIds: input.attachmentIds ?? null,
      idempotencyKey: input.idempotencyKey ?? null,
    });
    return messageRepository.save(message);
  }

  private async findByIdempotencyKey(
    idempotencyKey: string,
    manager?: EntityManager,
  ): Promise<AgentMessage | null> {
    const repository = (manager ?? this.dataSource.manager).getRepository(AgentMessage);
    return repository.findOne({ where: { idempotencyKey } });
  }
}

function assertRole(role: AgentMessageRole): void {
  const allowed: AgentMessageRole[] = ['system', 'user', 'assistant', 'tool'];
  if (!allowed.includes(role)) {
    throw new Error(`不支持的消息角色：${String(role)}`);
  }
}

function normalizeSeq(value: string): string {
  const trimmed = String(value ?? '').trim();
  if (!/^\d+$/.test(trimmed)) return '0';
  return trimmed;
}

function clampLimit(limit: number): number {
  if (!Number.isFinite(limit)) return DEFAULT_REPLAY_LIMIT;
  return Math.max(1, Math.min(Math.trunc(limit), MAX_REPLAY_LIMIT));
}

export { normalizeUsage };
