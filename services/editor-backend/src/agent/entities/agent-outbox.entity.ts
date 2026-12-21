import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
  VersionColumn,
} from 'typeorm';
import { AgentEventType, AgentOutboxStatus } from '../agent.types';
import type { AgentOutboxPayload } from '../agent.types';

@Entity('agent_outbox')
@Index('uk_agent_outbox_event', ['eventId'], { unique: true })
@Index('uk_agent_outbox_idempotency', ['idempotencyKey'], { unique: true })
@Index('idx_agent_outbox_delivery', ['status', 'availableAt'])
export class AgentOutbox {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 36 })
  runId: string;

  @Column({ type: 'varchar', length: 36 })
  eventId: string;

  @Column({ type: 'varchar', length: 160 })
  idempotencyKey: string;

  @Column({ type: 'varchar', length: 100, default: 'agent.run.events' })
  topic: string;

  @Column({ type: 'varchar', length: 48 })
  eventType: AgentEventType;

  @Column({ type: 'json' })
  payloadJson: AgentOutboxPayload;

  @Column({
    type: 'varchar',
    length: 24,
    default: AgentOutboxStatus.PENDING,
  })
  status: AgentOutboxStatus;

  @Column({ type: 'int', unsigned: true, default: 0 })
  attempts: number;

  @Column({ type: 'datetime' })
  availableAt: Date;

  @Column({ type: 'varchar', length: 128, nullable: true })
  lockOwner: string | null;

  @Column({ type: 'datetime', nullable: true })
  lockedAt: Date | null;

  @Column({ type: 'datetime', nullable: true })
  publishedAt: Date | null;

  @Column({ type: 'text', nullable: true })
  lastError: string | null;

  @VersionColumn({ type: 'int', unsigned: true })
  revision: number;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
