import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryColumn,
} from 'typeorm';

@Entity('industrial_business_events')
@Index(
  'uk_industrial_event_request',
  ['businessProjectId', 'userId', 'clientRequestId'],
  { unique: true },
)
@Index('ix_industrial_event_scope', [
  'businessProjectId',
  'sessionId',
  'kind',
  'entityRef',
  'generation',
])
@Index('ix_industrial_event_history', [
  'businessProjectId',
  'sessionId',
  'businessDate',
  'sessionVersion',
])
export class IndustrialBusinessEvent {
  @PrimaryColumn({ type: 'varchar', length: 36 })
  id: string;

  @Column({ type: 'varchar', length: 36 })
  businessProjectId: string;

  @Column({ type: 'varchar', length: 36 })
  sessionId: string;

  @Column({ type: 'varchar', length: 36 })
  userId: string;

  @Column({ type: 'varchar', length: 255, collation: 'utf8mb4_bin' })
  clientRequestId: string;

  @Column({ type: 'varchar', length: 64 })
  requestHash: string;

  @Column({ type: 'varchar', length: 64 })
  kind: string;

  @Column({ type: 'varchar', length: 255, nullable: true })
  entityRef: string | null;

  @Column({ type: 'varchar', length: 16 })
  domain: 'operations' | 'business' | 'production' | 'session';

  @Column({ type: 'varchar', length: 10 })
  businessDate: string;

  @Column({ type: 'int', unsigned: true })
  generation: number;

  @Column({ type: 'int', unsigned: true })
  sessionVersion: number;

  @Column({ type: 'double' })
  logicalSeconds: number;

  @Column({ type: 'json' })
  payload: Record<string, unknown>;

  @Column({ type: 'json' })
  result: Record<string, unknown>;

  @CreateDateColumn({ precision: 3 })
  createdAt: Date;
}
