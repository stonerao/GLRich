import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
  VersionColumn,
} from 'typeorm';
import { AgentRunScope, AgentRunStatus } from '../agent.types';
import type { AgentPlanDefinition, AgentRunContext } from '../agent.types';

@Entity('agent_runs')
@Index('uk_agent_runs_user_client_request', ['userId', 'clientRequestId'], {
  unique: true,
})
@Index('idx_agent_runs_project_status', ['projectId', 'status'])
@Index('idx_agent_runs_conversation_created', ['conversationId', 'createdAt'])
@Index('idx_agent_runs_user_updated', ['userId', 'updatedAt'])
@Index('idx_agent_runs_user_status_created', ['userId', 'status', 'createdAt'])
export class AgentRun {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 36 })
  userId: string;

  @Column({ type: 'varchar', length: 36, nullable: true })
  projectId: string | null;

  @Column({ type: 'varchar', length: 36, nullable: true })
  conversationId: string | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  pageUid: string | null;

  /** 客户端重试时保持不变，用于 create-or-get 幂等。 */
  @Column({ type: 'varchar', length: 128 })
  clientRequestId: string;

  /** 同一个幂等键携带不同请求时用于拒绝错误复用。 */
  @Column({ type: 'char', length: 64 })
  requestHash: string;

  @Column({ type: 'longtext' })
  inputText: string;

  @Column({ type: 'varchar', length: 32 })
  scope: AgentRunScope;

  /** Agent 开始规划时观察到的项目或页面版本。 */
  @Column({ type: 'varchar', length: 128, nullable: true })
  baseRevision: string | null;

  @Column({ type: 'json', nullable: true })
  contextJson: AgentRunContext | null;

  @Column({ type: 'json', nullable: true })
  planJson: AgentPlanDefinition | null;

  /** 计划内容指纹，审批必须明确绑定该版本，防止确认后计划被替换。 */
  @Column({ type: 'char', length: 64, nullable: true })
  planHash: string | null;

  @Column({ type: 'char', length: 64, nullable: true })
  approvedPlanHash: string | null;

  @Column({ type: 'datetime', nullable: true })
  approvedAt: Date | null;

  @Column({
    type: 'varchar',
    length: 32,
    default: AgentRunStatus.CREATED,
  })
  status: AgentRunStatus;

  /** 当前 Run 已提交的最大事件序号。 */
  @Column({ type: 'bigint', unsigned: true, default: 0 })
  eventSeq: string;

  @Column({ type: 'text', nullable: true })
  resultSummary: string | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  errorCode: string | null;

  @Column({ type: 'text', nullable: true })
  errorMessage: string | null;

  @Column({ type: 'datetime', nullable: true })
  startedAt: Date | null;

  @Column({ type: 'datetime', nullable: true })
  completedAt: Date | null;

  /** Run 行自身的乐观锁版本，不等同于目标项目版本。 */
  @VersionColumn({ type: 'int', unsigned: true })
  revision: number;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
