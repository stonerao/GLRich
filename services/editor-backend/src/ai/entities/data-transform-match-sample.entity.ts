import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('ai_data_transform_match_samples')
@Index(['componentType', 'target', 'enabled'])
@Index(['target', 'enabled'])
export class DataTransformMatchSample {
  @PrimaryColumn({ type: 'varchar', length: 80 })
  id: string;

  @Column({ type: 'varchar', length: 120, default: '' })
  componentType: string;

  @Column({ type: 'varchar', length: 160, nullable: true })
  componentName: string | null;

  @Column({ type: 'varchar', length: 255 })
  target: string;

  @Column({ type: 'varchar', length: 255, nullable: true })
  targetLabel: string | null;

  @Column({ type: 'varchar', length: 255 })
  source: string;

  @Column({ type: 'varchar', length: 500, nullable: true })
  sourceLabel: string | null;

  @Column({ type: 'varchar', length: 80, default: '' })
  prefix: string;

  @Column({ type: 'varchar', length: 80, default: '' })
  suffix: string;

  @Column({ type: 'json', nullable: true })
  fallbackValue: any | null;

  @Column({ type: 'text', nullable: true })
  userPrompt: string | null;

  @Column({ type: 'int', default: 1 })
  hitCount: number;

  @Column({ type: 'tinyint', default: 1 })
  enabled: boolean;

  @Column({ type: 'varchar', length: 64, nullable: true })
  createdBy: string | null;

  @Column({ type: 'json', nullable: true })
  metadata: Record<string, any> | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
