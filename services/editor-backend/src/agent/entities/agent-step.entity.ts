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
import { AgentRiskLevel, AgentStepStatus } from '../agent.types';
import type { AgentExecutionTarget } from '../agent.types';
import { AgentRun } from './agent-run.entity';

@Entity('agent_steps')
@Index('uk_agent_steps_run_position', ['runId', 'position'], { unique: true })
@Index('uk_agent_steps_run_idempotency', ['runId', 'idempotencyKey'], {
  unique: true,
})
@Index('idx_agent_steps_run_status', ['runId', 'status'])
@Index('uk_agent_steps_client_call', ['clientCallId'], { unique: true })
@Index('idx_agent_steps_client_lease', ['status', 'clientLeaseExpiresAt'])
export class AgentStep {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 36 })
  runId: string;

  @ManyToOne(() => AgentRun, { onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'runId',
    foreignKeyConstraintName: 'fk_agent_steps_run',
  })
  run: AgentRun;

  @Column({ type: 'int', unsigned: true })
  position: number;

  @Column({ type: 'varchar', length: 128 })
  planStepKey: string;

  /** 工具调用重试时保持不变，保证业务动作只产生一次效果。 */
  @Column({ type: 'varchar', length: 128 })
  idempotencyKey: string;

  @Column({ type: 'varchar', length: 128 })
  toolName: string;

  @Column({ type: 'varchar', length: 24 })
  riskLevel: AgentRiskLevel;

  @Column({ type: 'tinyint', default: 0 })
  requiresConfirmation: number;

  @Column({ type: 'varchar', length: 16 })
  executionTarget: AgentExecutionTarget;

  /** 客户端工具调用的稳定关联 ID；重试时沿用，不重复产生业务动作。 */
  @Column({ type: 'varchar', length: 36, nullable: true })
  clientCallId: string | null;

  @Column({ type: 'varchar', length: 36, nullable: true })
  clientLeaseOwner: string | null;

  @Column({ type: 'datetime', nullable: true })
  clientLeaseExpiresAt: Date | null;

  @Column({ type: 'varchar', length: 32, nullable: true })
  targetType: string | null;

  @Column({ type: 'varchar', length: 128, nullable: true })
  targetId: string | null;

  @Column({ type: 'varchar', length: 128, nullable: true })
  baseRevision: string | null;

  @Column({ type: 'json' })
  inputJson: Record<string, unknown>;

  @Column({ type: 'json', nullable: true })
  resultJson: Record<string, unknown> | null;

  @Column({
    type: 'varchar',
    length: 32,
    default: AgentStepStatus.PENDING,
  })
  status: AgentStepStatus;

  @Column({ type: 'varchar', length: 64, nullable: true })
  errorCode: string | null;

  @Column({ type: 'text', nullable: true })
  errorMessage: string | null;

  @Column({ type: 'datetime', nullable: true })
  startedAt: Date | null;

  @Column({ type: 'datetime', nullable: true })
  completedAt: Date | null;

  @VersionColumn({ type: 'int', unsigned: true })
  revision: number;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
