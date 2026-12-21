import {
  Column,
  CreateDateColumn,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm';

export type SourceShareTarget = 'USER' | 'ROLE';

export abstract class SourceShare {
  @PrimaryColumn({ type: 'varchar', length: 36 })
  id: string;

  @Column({ type: 'varchar', length: 36 })
  sourceId: string;

  @Column({ type: 'varchar', length: 10 })
  targetType: SourceShareTarget;

  @Column({ type: 'varchar', length: 36 })
  targetId: string;

  @Column({ type: 'varchar', length: 36 })
  createdBy: string;

  @Column({ type: 'tinyint', default: 1 })
  status: number;

  @Column({ type: 'varchar', length: 500, nullable: true })
  remark: string | null;

  @CreateDateColumn({ type: 'datetime', precision: 3 })
  createdAt: Date;

  @UpdateDateColumn({ type: 'datetime', precision: 3 })
  updatedAt: Date;
}
