import {
  Entity,
  Column,
  PrimaryColumn,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';

@Entity('share_links')
export class ShareLink {
  @PrimaryColumn({ type: 'varchar', length: 36 })
  id: string;

  @Index()
  @Column({ type: 'varchar', length: 36 })
  shareId: string;

  @Column({ type: 'varchar', length: 36 })
  projectId: string;

  @Column({ type: 'varchar', length: 36 })
  releaseId: string;

  @Column({ type: 'varchar', length: 36, nullable: true })
  releasePageId: string | null;

  @Column({ type: 'varchar', length: 20 })
  linkType: 'PROJECT' | 'PAGE';

  @Column({ type: 'varchar', length: 64, unique: true })
  code: string;

  @Column({ type: 'varchar', length: 255 })
  fullPath: string;

  @Column({ type: 'varchar', length: 64, nullable: true })
  targetPageUid: string | null;

  @Column({ type: 'datetime', nullable: true })
  expireTime: Date | null;

  @Column({ type: 'int', nullable: true })
  maxVisitCount: number | null;

  @Column({ type: 'int', default: 0 })
  visitCount: number;

  @Column({ type: 'tinyint', default: 1 })
  status: number;

  @Column({ type: 'varchar', length: 36 })
  createdBy: string;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
