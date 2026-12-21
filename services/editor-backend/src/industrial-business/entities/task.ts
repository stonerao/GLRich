import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm';
import type { TaskOrigin, TaskStatus } from '@w3d/industrial';

@Entity('industrial_tasks')
@Index('ix_industrial_task_entity', [
  'businessProjectId',
  'originSessionId',
  'entityId',
  'status',
])
@Index('ix_industrial_task_alarm', [
  'businessProjectId',
  'originSessionId',
  'alarmId',
  'status',
])
export class IndustrialTaskRecord {
  @PrimaryColumn({ type: 'varchar', length: 36 })
  id: string;

  @Column({ type: 'varchar', length: 36 })
  businessProjectId: string;

  @Column({ type: 'varchar', length: 36 })
  originSessionId: string;

  @Column({ type: 'varchar', length: 255 })
  entityId: string;

  @Column({ type: 'varchar', length: 255 })
  sourceRef: string;

  @Column({ type: 'varchar', length: 512, nullable: true })
  alarmId: string | null;

  @Column({ type: 'varchar', length: 16 })
  origin: TaskOrigin;

  @Column({ type: 'varchar', length: 32 })
  scenario: string;

  @Column({ type: 'varchar', length: 10 })
  businessDate: string;

  @Column({ type: 'varchar', length: 255 })
  configVersion: string;

  @Column({ type: 'varchar', length: 32 })
  policyVersion: string;

  @Column({ type: 'int', unsigned: true })
  generation: number;

  @Column({ type: 'varchar', length: 16 })
  status: TaskStatus;

  @Column({ type: 'int', unsigned: true, default: 1 })
  version: number;

  @Column({ type: 'varchar', length: 60 })
  title: string;

  @Column({ type: 'varchar', length: 30 })
  owner: string;

  @Column({ type: 'datetime', precision: 3 })
  dueAt: Date;

  @Column({ type: 'varchar', length: 500 })
  note: string;

  @Column({ type: 'varchar', length: 36 })
  createdBy: string;

  @CreateDateColumn({ precision: 3 })
  createdAt: Date;

  @UpdateDateColumn({ precision: 3 })
  updatedAt: Date;
}
