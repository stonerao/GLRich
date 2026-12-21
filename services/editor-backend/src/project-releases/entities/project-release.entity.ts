import {
  Entity,
  Column,
  PrimaryColumn,
  CreateDateColumn,
  Index,
} from 'typeorm';

@Entity('project_releases')
@Index('uk_project_releases_version', ['projectId', 'versionNo'], {
  unique: true,
})
export class ProjectRelease {
  @PrimaryColumn({ type: 'varchar', length: 36 })
  id: string;

  @Index()
  @Column({ type: 'varchar', length: 36 })
  projectId: string;

  @Column({ type: 'int' })
  versionNo: number;

  @Column({ type: 'varchar', length: 64 })
  versionName: string;

  @Column({ type: 'varchar', length: 500, nullable: true })
  versionRemark: string | null;

  @Column({ type: 'varchar', length: 20, default: 'PUBLISHED' })
  releaseStatus: string;

  @Column({ type: 'tinyint', default: 0 })
  isCurrentPublished: number;

  @Column({ type: 'varchar', length: 36 })
  createdBy: string;

  @Column({ type: 'json', nullable: true })
  pageFolders:
    | Array<{ id: string; name: string; parentId?: string | null; order?: number }>
    | null;

  @Column({ type: 'json', nullable: true })
  configSnapshot: Record<string, any> | null;

  @Column({ type: 'varchar', length: 10, default: '2d' })
  projectType: string;

  @CreateDateColumn()
  createdAt: Date;
}
