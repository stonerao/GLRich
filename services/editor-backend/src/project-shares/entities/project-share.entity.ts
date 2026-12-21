import {
  Entity,
  Column,
  PrimaryColumn,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';

@Entity('project_shares')
export class ProjectShare {
  @PrimaryColumn({ type: 'varchar', length: 36 })
  id: string;

  @Index()
  @Column({ type: 'varchar', length: 36 })
  projectId: string;

  @Index()
  @Column({ type: 'varchar', length: 36 })
  releaseId: string;

  @Column({ type: 'varchar', length: 255, nullable: true })
  shareName: string | null;

  @Column({ type: 'varchar', length: 64, unique: true })
  shareCode: string;

  @Column({ type: 'varchar', length: 255, nullable: true })
  password: string | null;

  @Column({ type: 'tinyint', default: 0 })
  hasPassword: number;

  @Column({ type: 'datetime', nullable: true })
  expireTime: Date | null;

  @Column({ type: 'int', nullable: true })
  maxVisitCount: number | null;

  @Column({ type: 'int', default: 0 })
  visitCount: number;

  @Column({ type: 'simple-json', nullable: true })
  routeNavConfig: Record<string, any> | null;

  @Column({ type: 'tinyint', default: 1 })
  status: number;

  @Column({ type: 'simple-json', nullable: true })
  // 旧凭证为 UUID，已准入会话为 admitted:UUID，仍保留最近 20 个槽位。
  tokens: string[] | null;

  @Column({ type: 'varchar', length: 36 })
  createdBy: string;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
