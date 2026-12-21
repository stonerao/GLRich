import { recoveryLimit, recoveryText, type RecoveryAttempt } from './recovery/prompt';
import { AgentRunStatus } from './agent.types';
import { AgentRun } from './entities/agent-run.entity';
import type { QueryConversationsDto, UpdateConversationDto } from './dto/agent-conversation.dto';
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { EntityManager, In, IsNull, Repository } from 'typeorm';
import { ProjectsService } from '../projects/projects.service';
import { AgentConversation } from './entities/agent-conversation.entity';
import { AgentMessage } from './entities/agent-message.entity';
import { excerptMessage, excerptText } from './harness/session/compaction';
import { MessageLogService } from './harness/session/message-log.service';
import type {
  AgentMessagePart,
  AgentMessageRole,
  AgentMessageUsage,
  AgentToolCall,
} from './harness/session/message-log.types';

export interface AgentConversationView {
  id: string;
  title: string;
  projectId: string | null;
  archivedAt: string | null;
  messageSeq: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface AgentMessageView {
  id: string;
  seq: string;
  role: AgentMessageRole;
  content: string | null;
  parts: AgentMessagePart[] | null;
  toolCalls: AgentToolCall[] | null;
  toolCallId: string | null;
  reasoningContent: string | null;
  finishReason: string | null;
  usage: AgentMessageUsage | null;
  attachmentIds: string[] | null;
  runId: string | null;
  createdAt: Date;
}

/** Harness 会话的 CRUD 边界；消息读写委托给 MessageLogService。 */
@Injectable()
export class AgentConversationService {
  constructor(
    @InjectRepository(AgentConversation)
    private readonly conversationRepository: Repository<AgentConversation>,
    private readonly messageLog: MessageLogService,
    private readonly projects: ProjectsService,
  ) {}

  async create(
    userId: string,
    input: { title?: string; projectId?: string },
  ): Promise<AgentConversationView> {
    const conversation = this.conversationRepository.create({
      id: randomUUID(),
      userId,
      projectId: input.projectId ?? null,
      title: input.title?.trim() || '新对话',
      metadataJson: null,
      messageSeq: '0',
    });
    return toConversationView(await this.conversationRepository.save(conversation));
  }

  async list(userId: string, query: QueryConversationsDto = { offset: 0 }): Promise<AgentConversationView[]> {
    const archivedAt = "JSON_UNQUOTE(JSON_EXTRACT(c.metadataJson, '$.archivedAt'))";
    const rows = this.conversationRepository.createQueryBuilder('c')
      .where('c.userId = :userId', { userId })
      .andWhere(archivedAt + (query.view === 'archived' ? ' IS NOT NULL' : ' IS NULL'));
    if (query.scope === 'unassigned') rows.andWhere('c.projectId IS NULL');
    else if (query.projectId) rows.andWhere('c.projectId = :projectId', { projectId: query.projectId });
    rows.orderBy(query.view === 'archived' ? archivedAt : 'c.updatedAt', 'DESC').addOrderBy('c.id', 'DESC');
    return (await rows.offset(query.offset).limit(50).getMany()).map(toConversationView);
  }

  private async lockConversation(manager: EntityManager, userId: string, conversationId: string) {
    const conversation = await manager.findOne(AgentConversation, {
      where: { id: conversationId, userId }, lock: { mode: 'pessimistic_write' },
    });
    if (!conversation) throw new NotFoundException('Agent 会话不存在');
    return conversation;
  }

  async recoveryState(userId: string, id: string, root: string) {
    const conversation = await this.conversationRepository.findOne({ where: { id, userId }, select: { id: true, metadataJson: true } });
    if (!conversation) return { attempts: [], stopped: true };
    const { metadataJson } = conversation;
    const ledger = metadataJson?.recoveries as Record<string, RecoveryAttempt[]> | undefined;
    const stopped = metadataJson?.stoppedRecoveries as Record<string, boolean> | undefined;
    return { attempts: ledger?.[root] || [], stopped: Boolean(stopped?.[root]) };
  }

  async reserveRecovery(userId: string, id: string, root: string, key: string, reason: string) {
    return this.conversationRepository.manager.transaction(async manager => {
      const conversation = await this.lockConversation(manager, userId, id);
      if (conversation.metadataJson?.archivedAt) throw new ConflictException('会话已归档，请恢复后继续');
      const stopped = conversation.metadataJson?.stoppedRecoveries as Record<string, boolean> | undefined;
      if (stopped?.[root]) throw new ConflictException('用户已停止自动修复');
      const ledger = (conversation.metadataJson?.recoveries || {}) as Record<string, RecoveryAttempt[]>;
      const attempts = ledger[root] || [];
      const previous = attempts.findIndex(attempt => attempt.key === key);
      if (previous >= 0) return { allowed: true, attempts: attempts.slice(0, previous + 1) };
      if (attempts.length >= recoveryLimit) return { allowed: false, attempts };
      const next = [...attempts, { key, reason: recoveryText(reason) }];
      conversation.metadataJson = { ...conversation.metadataJson, recoveries: { ...ledger, [root]: next } };
      await manager.save(conversation);
      return { allowed: true, attempts: next };
    });
  }

  async stopRecovery(userId: string, id: string, root: string) {
    await this.conversationRepository.manager.transaction(async manager => {
      const conversation = await this.lockConversation(manager, userId, id);
      const stopped = conversation.metadataJson?.stoppedRecoveries as Record<string, boolean> | undefined;
      conversation.metadataJson = { ...conversation.metadataJson, stoppedRecoveries: { ...stopped, [root]: true } };
      await manager.save(conversation);
    });
  }

  private async assertIdle(manager: EntityManager, conversationId: string) {
    const running = await this.activeRun(manager, conversationId);
    if (running) throw new ConflictException('该会话有未完成的任务，请查看任务，完成或停止后重试');
  }

  private async lockDialogue(manager: EntityManager, userId: string, id: string) {
    const conversation = await this.lockConversation(manager, userId, id);
    if (conversation.projectId) {
      await this.projects.findOneAccessibleByUser(conversation.projectId, userId, manager);
    }
    if (conversation.metadataJson?.archivedAt) {
      throw new ConflictException('会话已归档，请恢复后继续');
    }
    await this.assertIdle(manager, id);
    // 运行状态可能已经完成，但最后一条助手消息尚未写入。
    const latest = await manager.findOne(AgentMessage, {
      where: { conversationId: id, seq: conversation.messageSeq },
      select: { role: true, toolCalls: true },
    });
    if (latest?.role !== 'assistant' || latest.toolCalls?.length) {
      throw new ConflictException('请先完成一轮对话');
    }
    return conversation;
  }

  async branch(
    userId: string,
    id: string,
    throughMessageId?: string,
  ): Promise<AgentConversationView> {
    return this.conversationRepository.manager.transaction(async (manager) => {
      const source = await this.lockDialogue(manager, userId, id);
      let through = source.messageSeq;
      if (throughMessageId !== undefined) {
        const target = await manager.findOne(AgentMessage, {
          where: {
            conversationId: id,
            id: throughMessageId,
            role: 'assistant',
            toolCalls: IsNull(),
            toolCallId: IsNull(),
            finishReason: In(['stop', 'error']),
          },
          select: { seq: true, content: true },
        });
        if (!target?.content?.trim()) {
          throw new BadRequestException('请选择当前会话中已结束的助手回复');
        }
        through = target.seq;
      }
      // 摘录可能已覆盖所选消息之后的对话，不能把未来轮次带入分支。
      const excerpt = source.metadataJson?.excerpt;
      const branch = manager.create(AgentConversation, {
        id: randomUUID(),
        userId,
        projectId: source.projectId,
        title: Array.from('分支 · ' + source.title).slice(0, 255).join(''),
        messageSeq: through,
        metadataJson: {
          branchedFrom: { id, through },
          excerpt:
            excerpt && BigInt(excerpt.through) <= BigInt(through)
              ? excerpt
              : undefined,
        },
      });
      const saved = await manager.save(branch);
      await this.messageLog.copyDialogue(manager, id, saved.id, through);
      return toConversationView(saved);
    });
  }

  async compact(userId: string, id: string) {
    return this.conversationRepository.manager.transaction(async manager => {
      const conversation = await this.lockDialogue(manager, userId, id);
      const previous = conversation.metadataJson?.excerpt;
      const through = conversation.messageSeq;
      const recent = await this.messageLog.recentBefore(
        id, (BigInt(through) + 1n).toString(), previous?.through, manager,
      );
      const history = previous ? [excerptMessage(previous), ...recent] : recent;
      const before = JSON.stringify(history).length;
      const excerpt = { through, text: excerptText(recent, previous) };
      const after = JSON.stringify([excerptMessage(excerpt)]).length;
      if (!excerpt.text || after >= before) return { before, after: before };
      conversation.metadataJson = { ...conversation.metadataJson, excerpt };
      await manager.save(conversation);
      return { before, after };
    });
  }

  private activeRun(manager: EntityManager, conversationId: string) {
    return manager.findOne(AgentRun, { select: { id: true }, where: { conversationId, status: In([
      AgentRunStatus.CREATED, AgentRunStatus.PLANNING, AgentRunStatus.AWAITING_CONFIRMATION,
      AgentRunStatus.READY, AgentRunStatus.EXECUTING, AgentRunStatus.VERIFYING,
    ]) }, order: { createdAt: 'DESC', id: 'DESC' } });
  }

  async update(userId: string, conversationId: string, input: UpdateConversationDto) {
    return this.conversationRepository.manager.transaction(async manager => {
      const conversation = await this.lockConversation(manager, userId, conversationId);
      if (input.title !== undefined) {
        const title = input.title?.trim();
        if (!title) throw new BadRequestException('请输入会话名称');
        conversation.title = title;
      }
      if (typeof input.archived === 'boolean') {
        if (input.archived) await this.assertIdle(manager, conversationId);
        const metadata = { ...conversation.metadataJson };
        if (input.archived) metadata.archivedAt ??= new Date().toISOString();
        else delete metadata.archivedAt;
        conversation.metadataJson = Object.keys(metadata).length ? metadata : null;
      }
      return toConversationView(await manager.save(conversation));
    });
  }

  async get(userId: string, conversationId: string) {
    const conversation = toConversationView(await this.getOwned(userId, conversationId));
    const run = await this.activeRun(this.conversationRepository.manager, conversationId);
    return { ...conversation, activeRunId: run?.id || null };
  }

  async remove(userId: string, conversationId: string): Promise<{ id: string }> {
    return this.conversationRepository.manager.transaction(async manager => {
      const conversation = await this.lockConversation(manager, userId, conversationId);
      await this.assertIdle(manager, conversationId);
      await manager.remove(conversation);
      return { id: conversationId };
    });
  }

  async listMessages(
    userId: string,
    conversationId: string,
    options: { after?: string; before?: string; limit?: number } = {},
  ): Promise<AgentMessageView[]> {
    await this.getOwned(userId, conversationId);
    const rows = options.before === undefined
      ? await this.messageLog.listAfter(
        conversationId,
        options.after ?? '0',
        options.limit,
      )
      : await this.messageLog.listBefore(
        conversationId,
        options.before === 'latest' ? undefined : options.before,
        options.limit,
      );
    return rows.map(toMessageView);
  }

  /** 会话归属校验：跨用户访问一律按不存在处理，不泄漏存在性。 */
  async getOwned(userId: string, conversationId: string): Promise<AgentConversation> {
    const conversation = await this.conversationRepository.findOne({
      where: { id: conversationId, userId },
    });
    if (!conversation) throw new NotFoundException('Agent 会话不存在');
    return conversation;
  }

  /** 首条用户消息用于回填标题，只在标题仍是默认值时生效。 */
  async fillTitleFromFirstUserMessage(
    conversationId: string,
    text: string,
  ): Promise<void> {
    const title = text.trim().slice(0, 60);
    if (title) await this.conversationRepository.update({ id: conversationId, title: '新对话' }, { title });
  }
}

function toConversationView(conversation: AgentConversation): AgentConversationView {
  return {
    id: conversation.id,
    title: conversation.title,
    projectId: conversation.projectId,
    archivedAt: typeof conversation.metadataJson?.archivedAt === 'string' ? conversation.metadataJson.archivedAt : null,
    messageSeq: conversation.messageSeq,
    createdAt: conversation.createdAt,
    updatedAt: conversation.updatedAt,
  };
}

function toMessageView(message: AgentMessage): AgentMessageView {
  return {
    id: message.id,
    seq: message.seq,
    role: message.role,
    content: message.content,
    parts: message.parts,
    toolCalls: message.toolCalls,
    toolCallId: message.toolCallId,
    reasoningContent: message.reasoningContent,
    finishReason: message.finishReason,
    usage: message.usage,
    attachmentIds: message.attachmentIds,
    runId: message.runId,
    createdAt: message.createdAt,
  };
}
