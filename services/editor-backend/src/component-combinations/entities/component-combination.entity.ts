import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { ComponentCombinationVersion } from './component-combination-version.entity';

export type ComponentCombinationStatus = 'draft' | 'published' | 'archived';

@Entity('component_combinations')
@Index(['status', 'updatedAt'])
export class ComponentCombination {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 120 })
  name: string;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @Column({ type: 'json', nullable: true })
  definition: Record<string, any> | null;

  @Column({ type: 'longtext', nullable: true })
  previewImage: string | null;

  @Column({ type: 'int', default: 0 })
  version: number;

  @Column({ type: 'varchar', length: 20, default: 'draft' })
  status: ComponentCombinationStatus;

  @Column({ type: 'varchar', length: 64, nullable: true })
  createdBy: string | null;

  @Column({ type: 'datetime', nullable: true })
  publishedAt: Date | null;

  @OneToMany(() => ComponentCombinationVersion, (version) => version.combination)
  versions: ComponentCombinationVersion[];

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
