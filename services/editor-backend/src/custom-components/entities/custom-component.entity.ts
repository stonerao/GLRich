import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { CustomComponentVersion } from './custom-component-version.entity';

export type CustomComponentStatus = 'draft' | 'published' | 'archived';

@Entity('custom_components')
@Index(['status', 'updatedAt'])
export class CustomComponent {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 120 })
  name: string;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @Column({ type: 'longtext' })
  template: string;

  @Column({ type: 'longtext' })
  script: string;

  @Column({ type: 'longtext' })
  style: string;

  @Column({ type: 'json', nullable: true })
  manifest: Record<string, any> | null;

  @Column({ type: 'longtext', nullable: true })
  previewImage: string | null;

  @Column({ type: 'int', default: 0 })
  version: number;

  @Column({ type: 'varchar', length: 20, default: 'draft' })
  status: CustomComponentStatus;

  @Column({ type: 'varchar', length: 64, nullable: true })
  createdBy: string | null;

  @Column({ type: 'datetime', nullable: true })
  publishedAt: Date | null;

  @OneToMany(() => CustomComponentVersion, (version) => version.component)
  versions: CustomComponentVersion[];

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
