import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

export type BugReportSeverity = 'low' | 'medium' | 'high' | 'blocker';
export type BugReportStatus =
  | 'open'
  | 'processing'
  | 'resolved'
  | 'closed'
  | 'rejected';

@Entity('bug_reports')
export class BugReport {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 120 })
  title: string;

  @Column({ type: 'text' })
  description: string;

  @Column({ type: 'text', nullable: true })
  steps?: string | null;

  @Column({ type: 'varchar', length: 20, default: 'medium' })
  severity: BugReportSeverity;

  @Column({ type: 'varchar', length: 20, default: 'open' })
  status: BugReportStatus;

  @Column({ type: 'varchar', length: 255, nullable: true })
  route?: string | null;

  @Column({ type: 'text', nullable: true })
  browserInfo?: string | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  screenshotUrl?: string | null;

  @Column({ type: 'varchar', length: 36 })
  reporterId: string;

  @Column({ type: 'varchar', length: 100 })
  reporterName: string;

  @Column({ type: 'text', nullable: true })
  adminRemark?: string | null;

  @Column({ type: 'varchar', length: 36, nullable: true })
  handlerId?: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  handlerName?: string | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
