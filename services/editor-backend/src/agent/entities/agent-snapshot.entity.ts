import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { AgentSnapshotKind } from '../agent.types';
import { AgentRun } from './agent-run.entity';

@Entity('agent_snapshots')
@Index('uk_agent_snapshots_run_key', ['runId', 'snapshotKey'], {
  unique: true,
})
@Index('idx_agent_snapshots_project_page', ['projectId', 'pageUid'])
export class AgentSnapshot {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 36 })
  runId: string;

  @ManyToOne(() => AgentRun, { onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'runId',
    foreignKeyConstraintName: 'fk_agent_snapshots_run',
  })
  run: AgentRun;

  @Column({ type: 'varchar', length: 36, nullable: true })
  stepId: string | null;

  @Column({ type: 'varchar', length: 128 })
  snapshotKey: string;

  @Column({ type: 'varchar', length: 24 })
  kind: AgentSnapshotKind;

  @Column({ type: 'varchar', length: 36, nullable: true })
  projectId: string | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  pageUid: string | null;

  @Column({ type: 'varchar', length: 32 })
  targetType: string;

  @Column({ type: 'varchar', length: 128 })
  targetId: string;

  @Column({ type: 'varchar', length: 128, nullable: true })
  sourceRevision: string | null;

  @Column({ type: 'int', unsigned: true, default: 1 })
  schemaVersion: number;

  @Column({ type: 'char', length: 64 })
  checksum: string;

  /** 保留序列化后的原始内容，恢复时再按 schemaVersion 解码。 */
  @Column({ type: 'longtext' })
  contentJson: string;

  @CreateDateColumn()
  createdAt: Date;
}
