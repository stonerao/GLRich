import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { ComponentCombination } from './component-combination.entity';

@Entity('component_combination_versions')
@Index(['combinationId', 'version'], { unique: true })
export class ComponentCombinationVersion {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 36 })
  combinationId: string;

  @ManyToOne(() => ComponentCombination, (combination) => combination.versions, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'combinationId' })
  combination: ComponentCombination;

  @Column({ type: 'int' })
  version: number;

  @Column({ type: 'json', nullable: true })
  definition: Record<string, any> | null;

  @Column({ type: 'longtext', nullable: true })
  previewImage: string | null;

  @Column({ type: 'text', nullable: true })
  summary: string | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  createdBy: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;
}
