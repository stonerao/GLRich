import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
  VersionColumn,
} from 'typeorm';
import {
  AgentAttachmentStatus,
  AgentAttachmentType,
} from '../agent-attachment.types';
import { AgentRun } from './agent-run.entity';

@Entity('agent_attachments')
@Index('uk_agent_attachments_storage_key', ['storageKey'], { unique: true })
@Index('idx_agent_attachments_owner_created', ['userId', 'createdAt'])
@Index('idx_agent_attachments_run', ['runId'])
@Index('idx_agent_attachments_project', ['projectId'])
@Index('idx_agent_attachments_sha256', ['sha256'])
export class AgentAttachment {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 36 })
  userId: string;

  @Column({ type: 'varchar', length: 36, nullable: true })
  projectId: string | null;

  @Column({ type: 'varchar', length: 36, nullable: true })
  conversationId: string | null;

  @Column({ type: 'varchar', length: 36, nullable: true })
  runId: string | null;

  @ManyToOne(() => AgentRun, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({
    name: 'runId',
    foreignKeyConstraintName: 'fk_agent_attachments_run',
  })
  run: AgentRun | null;

  @Column({ type: 'varchar', length: 128 })
  originalName: string;

  @Column({ type: 'varchar', length: 16 })
  extension: string;

  @Column({ type: 'varchar', length: 100 })
  mimeType: string;

  @Column({ type: 'varchar', length: 24 })
  fileType: AgentAttachmentType;

  @Column({ type: 'int', unsigned: true })
  fileSize: number;

  @Column({ type: 'char', length: 64 })
  sha256: string;

  /** 私有相对路径永不通过控制器返回。 */
  @Column({ type: 'varchar', length: 255, select: false })
  storageKey: string;

  @Column({ type: 'longtext', nullable: true })
  extractedText: string | null;

  @Column({ type: 'text', nullable: true })
  parseError: string | null;

  @Column({ type: 'varchar', length: 32, nullable: true })
  parserVersion: string | null;

  @Column({
    type: 'varchar',
    length: 24,
    default: AgentAttachmentStatus.STORED,
  })
  status: AgentAttachmentStatus;

  @VersionColumn({ type: 'int', unsigned: true })
  revision: number;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
