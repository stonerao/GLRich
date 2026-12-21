import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { AgentEventType } from '../agent.types';
import type { AgentEventPayload } from '../agent.types';
import { AgentRun } from './agent-run.entity';

@Entity('agent_events')
@Index('uk_agent_events_run_seq', ['runId', 'eventSeq'], { unique: true })
@Index('idx_agent_events_run_created', ['runId', 'createdAt'])
export class AgentEvent {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 36 })
  runId: string;

  @ManyToOne(() => AgentRun, { onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'runId',
    foreignKeyConstraintName: 'fk_agent_events_run',
  })
  run: AgentRun;

  @Column({ type: 'varchar', length: 36, nullable: true })
  stepId: string | null;

  /** 在同一个 Run 内严格单调递增，直接作为 SSE id。 */
  @Column({ type: 'bigint', unsigned: true })
  eventSeq: string;

  @Column({ type: 'varchar', length: 48 })
  eventType: AgentEventType;

  @Column({ type: 'json', nullable: true })
  payloadJson: AgentEventPayload | null;

  @CreateDateColumn()
  createdAt: Date;
}
