import { Column, Entity, PrimaryColumn, Unique } from 'typeorm';

export const AI_MODELING_JOB_STATUSES = [
  'planning',
  'awaiting_confirmation',
  'queued',
  'running',
  'rendering',
  'verifying',
  'ready_to_save',
  'saving',
  'saved',
  'failed',
  'canceled',
] as const;

export type AIModelingJobStatus = (typeof AI_MODELING_JOB_STATUSES)[number];

@Entity('ai_modeling_jobs')
@Unique('uk_ai_modeling_jobs_client_request', ['userId', 'clientRequestId'])
export class AIModelingJob {
  @PrimaryColumn({ type: 'varchar', length: 36 })
  id: string;

  @Column({ type: 'varchar', length: 36 })
  userId: string;

  // 为空表示产物保存到公共资源，而不是某个项目。
  @Column({ type: 'varchar', length: 255, nullable: true })
  projectId: string | null;

  @Column({ type: 'varchar', length: 36 })
  clientRequestId: string;

  @Column({ type: 'varchar', length: 120, nullable: true })
  name: string | null;

  @Column({ type: 'text' })
  prompt: string;

  @Column({ type: 'json', nullable: true })
  attachmentIds: string[] | null;

  @Column({ type: 'json', nullable: true })
  constraints: Record<string, unknown> | null;

  @Column({ type: 'json', nullable: true })
  plan: Record<string, unknown> | null;

  @Column({ type: 'text', nullable: true })
  planSummary: string | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  planHash: string | null;

  @Column({ type: 'varchar', length: 40, default: 'planning' })
  status: AIModelingJobStatus;

  @Column({ type: 'varchar', length: 80, default: '需求分析' })
  stage: string;

  @Column({ type: 'int', default: 0 })
  progress: number;

  @Column({ type: 'int', default: 1 })
  iteration: number;

  @Column({ type: 'varchar', length: 64, nullable: true })
  workerTaskId: string | null;

  @Column({ type: 'json', nullable: true })
  artifacts: Record<string, unknown> | null;

  @Column({ type: 'json', nullable: true })
  metrics: Record<string, unknown> | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  errorCode: string | null;

  @Column({ type: 'text', nullable: true })
  errorMessage: string | null;

  @Column({ type: 'varchar', length: 32, nullable: true })
  savedModelId: string | null;

  @Column({ type: 'datetime', nullable: true })
  startedAt: Date | null;

  @Column({ type: 'datetime', nullable: true })
  finishedAt: Date | null;

  @Column({
    type: 'datetime',
    precision: 6,
    default: () => 'CURRENT_TIMESTAMP(6)',
  })
  createdAt: Date;

  @Column({
    type: 'datetime',
    precision: 6,
    default: () => 'CURRENT_TIMESTAMP(6)',
    onUpdate: 'CURRENT_TIMESTAMP(6)',
  })
  updatedAt: Date;
}
