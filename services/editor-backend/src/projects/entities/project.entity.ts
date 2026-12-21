import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { User } from '../../users/entities/user.entity';

/**
 * 项目实体
 */
@Entity('projects')
export class Project {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 255 })
  name: string;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @Column({ type: 'json', nullable: true })
  config: any | null;

  @Column({ type: 'varchar', length: 10, default: '2d' })
  projectType: string;

  @Index()
  @Column({ type: 'varchar', length: 36 })
  userId: string;

  @Column({ type: 'varchar', length: 36, nullable: true })
  currentPublishedReleaseId: string | null;

  @Column({ type: 'varchar', length: 36, nullable: true })
  latestReleaseId: string | null;

  @Column({ type: 'datetime', precision: 3, nullable: true })
  draftUpdatedAt: Date | null;

  /**
   * 项目草稿版本号。
   * Agent 与新版编辑器保存时使用该值做乐观并发控制，避免覆盖并发修改。
   */
  @Column({ type: 'int', unsigned: true, default: 1 })
  draftRevision: number;

  @Column({ type: 'datetime', precision: 3, nullable: true })
  publishTime: Date | null;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user: User;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
