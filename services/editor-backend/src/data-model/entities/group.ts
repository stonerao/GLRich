import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm';
import type { GroupDefinition } from '../types';

@Entity('data_model_groups')
@Index(
  'uq_data_model_group_owner_source_name',
  ['ownerId', 'datasourceId', 'groupName'],
  { unique: true },
)
export class DataModelGroup {
  @PrimaryColumn({ type: 'varchar', length: 100 }) id: string;
  @Column({ type: 'varchar', length: 36 }) ownerId: string;
  @Column({ type: 'varchar', length: 100 }) datasourceId: string;
  @Column({ type: 'varchar', length: 100 }) groupName: string;
  @Column({ type: 'int', default: 0 }) sortOrder: number;
  @Column({ type: 'json' }) definition: GroupDefinition;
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
