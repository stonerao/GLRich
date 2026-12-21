import {
  Entity,
  Column,
  PrimaryColumn,
  CreateDateColumn,
  Index,
} from 'typeorm';
import type { ProjectPageRole } from '../../project-pages/entities/project-page.entity';

@Entity('project_release_pages')
@Index('uk_project_release_pages_uid', ['releaseId', 'pageUid'], {
  unique: true,
})
export class ProjectReleasePage {
  @PrimaryColumn({ type: 'varchar', length: 36 })
  id: string;

  @Index()
  @Column({ type: 'varchar', length: 36 })
  releaseId: string;

  @Index()
  @Column({ type: 'varchar', length: 36 })
  projectId: string;

  @Column({ type: 'varchar', length: 36 })
  sourcePageId: string;

  @Column({ type: 'varchar', length: 64 })
  pageUid: string;

  @Column({ type: 'varchar', length: 255 })
  pageName: string;

  @Column({ type: 'varchar', length: 100, nullable: true })
  pageCode: string | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  description: string | null;

  @Column({ type: 'int' })
  width: number;

  @Column({ type: 'int' })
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

  @Column({ type: 'varchar', length: 64, nullable: true })
  parentPageUid: string | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  defaultChildPageUid: string | null;

  @Column({ type: 'longtext' })
  contentJson: string;

  @CreateDateColumn()
  createdAt: Date;
}
