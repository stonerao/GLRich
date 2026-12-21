import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  ForeignKey,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm';
import type { ModelDefinition } from '../types';
import { categoryKey, DatasetCategory } from '../../dataset-categories/entity';

@Entity('data_models')
@Index('uq_data_model_owner_code', ['ownerId', 'modelCode'], { unique: true })
@Index('ix_data_model_source_group', ['datasourceId', 'groupId'])
export class DataModel {
  @PrimaryColumn({ type: 'varchar', length: 100 }) id: string;
  @ForeignKey(() => DatasetCategory, { name: 'fk_data_models_category' })
  @Column({ ...categoryKey, nullable: true, insert: false, update: false })
  categoryId: string | null;
  @Column({ type: 'varchar', length: 36 }) ownerId: string;
  @Column({ type: 'varchar', length: 100 }) modelCode: string;
  @Column({ type: 'varchar', length: 100 }) modelName: string;
  @Column({ type: 'varchar', length: 20 }) modelType: string;
  @Column({ type: 'varchar', length: 100 }) datasourceId: string;
  @Column({ type: 'varchar', length: 100, nullable: true }) groupId:
    string | null;
  @Column({ type: 'varchar', length: 20, default: 'PRIVATE' })
  shareType: string;
  @Column({ type: 'int', default: 1 }) status: number;
  @Column({ type: 'int', default: 1 }) version: number;
  @Column({ type: 'json' }) definition: ModelDefinition;
  @CreateDateColumn({
    type: 'datetime',
    precision: 3,
    default: () => 'CURRENT_TIMESTAMP(3)',
  })
  createdAt: Date;
  @UpdateDateColumn({
    type: 'datetime',
    precision: 3,
    default: () => 'CURRENT_TIMESTAMP(3)',
    onUpdate: 'CURRENT_TIMESTAMP(3)',
  })
  updatedAt: Date;
}
