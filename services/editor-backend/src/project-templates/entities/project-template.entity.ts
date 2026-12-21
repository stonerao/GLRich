import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';

@Entity('project_templates')
export class ProjectTemplate {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 16, default: 'USER' })
  source: 'BUILTIN' | 'USER';

  @Index('uk_project_templates_builtin_key', { unique: true })
  @Column({ type: 'varchar', length: 100, nullable: true })
  builtinKey: string | null;

  @Column({ type: 'int', default: 1 })
  templateVersion: number;

  @Column({ type: 'varchar', length: 100, nullable: true })
  scenario: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  visualStyle: string | null;

  @Index()
  @Column({ type: 'varchar', length: 36 })
  projectId: string;

  @Index()
  @Column({ type: 'varchar', length: 36 })
  releaseId: string;

  @Column({ type: 'varchar', length: 255 })
  templateName: string;

  @Column({ type: 'varchar', length: 1000, nullable: true })
  templateDesc: string | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  coverImage: string | null;

  @Column({ type: 'varchar', length: 20, default: '2d' })
  projectType: string;

  @Column({ type: 'varchar', length: 100, nullable: true })
  category: string | null;

  @Column({ type: 'json', nullable: true })
  tags: string[] | null;

  @Column({ type: 'varchar', length: 20, default: 'ENABLED' })
  status: string;

  @Column({ type: 'varchar', length: 20, default: 'LOGIN_VISIBLE' })
  visibility: string;

  @Column({ type: 'varchar', length: 36 })
  createdBy: string;

  @Column({ type: 'varchar', length: 255, nullable: true })
  creatorName: string | null;

  @Column({ type: 'int', default: 0 })
  useCount: number;

  @Column({ type: 'int', default: 0 })
  viewCount: number;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
