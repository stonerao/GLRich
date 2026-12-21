import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import type {
  AgentMessagePart,
  AgentMessageRole,
  AgentMessageUsage,
  AgentToolCall,
} from '../harness/session/message-log.types';
import { AgentConversation } from './agent-conversation.entity';

/**
 * Harness 消息日志（append-only）。
 *
 * 本表是「消息原样保留、绝不重建」不变量的落地载体，因此：
 * - 写入后不做任何原地更新（只追加），回放即原始载荷；
 * - `toolCalls` / `reasoningContent` 逐字保存，thinking 模式下漏传会 400；
 * - `parts` 承载图像等分段，保证多模态内容不被压成纯文本。
 *
 * 注：`json` 列在 MySQL 中会重排对象键序（语义等价）；数组顺序、
 * 键集合与全部字符串值逐字保留。
 */
@Entity('agent_messages')
@Index('uk_agent_messages_conversation_seq', ['conversationId', 'seq'], {
  unique: true,
})
@Index('uk_agent_messages_idempotency', ['idempotencyKey'], { unique: true })
@Index('idx_agent_messages_run_created', ['runId', 'createdAt'])
export class AgentMessage {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 36 })
  conversationId: string;

  @ManyToOne(() => AgentConversation, { onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'conversationId',
    foreignKeyConstraintName: 'fk_agent_messages_conversation',
  })
  conversation: AgentConversation;

  @Column({ type: 'varchar', length: 36, nullable: true })
  runId: string | null;

  /** 会话内单调递增，用作回放游标。 */
  @Column({ type: 'bigint', unsigned: true })
  seq: string;

  @Column({ type: 'varchar', length: 20 })
  role: AgentMessageRole;

  @Column({ type: 'longtext', nullable: true })
  content: string | null;

  /** 原样内容分段（文本 / 图像），用于多模态回放。 */
  @Column({ type: 'json', nullable: true })
  parts: AgentMessagePart[] | null;

  /** assistant 的原始 tool_calls，逐字保存，不重新序列化。 */
  @Column({ type: 'json', nullable: true })
  toolCalls: AgentToolCall[] | null;

  /** role='tool' 时与 assistant tool_call.id 配对。 */
  @Column({ type: 'varchar', length: 64, nullable: true })
  toolCallId: string | null;

  /** 思考内容，thinking 模式必须回传。 */
  @Column({ type: 'longtext', nullable: true })
  reasoningContent: string | null;

  @Column({ type: 'varchar', length: 32, nullable: true })
  finishReason: string | null;

  @Column({ type: 'json', nullable: true })
  usage: AgentMessageUsage | null;

  @Column({ type: 'json', nullable: true })
  attachmentIds: string[] | null;

  /** 客户端重试时保持不变，用于 append 幂等。 */
  @Column({ type: 'varchar', length: 128, nullable: true })
  idempotencyKey: string | null;

  @CreateDateColumn()
  createdAt: Date;
}
