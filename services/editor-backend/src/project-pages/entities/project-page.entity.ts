import {
  Entity,
  Column,
  PrimaryColumn,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';

export type ProjectPageRole = 'display' | 'control';

@Entity('project_pages')
@Index('uk_project_pages_uid', ['projectId', 'pageUid'], { unique: true })
export class ProjectPage {
  @PrimaryColumn({ type: 'varchar', length: 36 })
  id: string;

  @Index()
  @Column({ type: 'varchar', length: 36 })
  projectId: string;

  @Column({ type: 'varchar', length: 64 })
  pageUid: string;

  @Column({ type: 'varchar', length: 255 })
  pageName: string;

  @Column({ type: 'varchar', length: 100, nullable: true })
  pageCode: string | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  description: string | null;

  @Column({ type: 'int', default: 1920 })
  width: number;

  @Column({ type: 'int', default: 1080 })
  height: number;

  @Column({ type: 'varchar', length: 20, nullable: true })
  backgroundColor: string | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  backgroundImage: string | null;

  @Column({ type: 'varchar', length: 36, nullable: true })
  folderId: string | null;

  @Column({ type: 'int', default: 0 })
  sortOrder: number;

  @Column({ type: 'tinyint', default: 0 })
  isHome: number;

  @Column({ type: 'varchar', length: 20, default: 'display' })
  pageRole: ProjectPageRole;

  @Column({ type: 'tinyint', default: 0 })
  lockStatus: number;

  @Column({ type: 'varchar', length: 36, nullable: true })
  lockUserId: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  lockUsername: string | null;

  @Column({ type: 'datetime', nullable: true })
  lockTime: Date | null;

  @Column({ type: 'longtext' })
  contentJson: string;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
