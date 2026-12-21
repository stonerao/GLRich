import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
  VersionColumn,
} from 'typeorm';
import type { ConversationExcerpt } from '../harness/session/compaction';

/**
 * Harness 会话容器。
 *
 * 与历史 `conversations` 表刻意分离：后者是旧 AI 聊天的实体，
 * 形状是纯文本且被 `cascade: true` 耦合；Harness 需要 append-only、
 * 可逐字回放的消息日志，两者约束不同，混用会互相拖累。
 *
 * `messageSeq` 是本会话的消息发号器，与 `agent_runs.eventSeq` 同构：
 * 发号在会话行上做悲观锁自增，避免 `count(*)` 并发竞态。
 */
@Entity('agent_conversations')
@Index('idx_agent_conversations_user_updated', ['userId', 'updatedAt'])
@Index('idx_agent_conversations_project', ['projectId', 'updatedAt'])
export class AgentConversation {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 36 })
  userId: string;

  @Column({ type: 'varchar', length: 36, nullable: true })
  projectId: string | null;

  @Column({ type: 'varchar', length: 255, default: '新对话' })
  title: string;

  @Column({ type: 'json', nullable: true })
  metadataJson: (Record<string, unknown> & { excerpt?: ConversationExcerpt }) | null;

  /** 当前会话已分配的最大消息序号。 */
  @Column({ type: 'bigint', unsigned: true, default: 0 })
  messageSeq: string;

  @VersionColumn({ type: 'int', unsigned: true })
  revision: number;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
