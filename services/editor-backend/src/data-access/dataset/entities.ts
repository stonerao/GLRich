import { Column, Entity, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { DataAccess } from '../entities/data-access.entity';
import type { DatasetEdit, DatasetRow } from './rows';

@Entity('data_access_dataset')
export class DataAccessDataset {
  @PrimaryColumn({ type: 'varchar', length: 36 })
  accessId: string;

  @ManyToOne(() => DataAccess, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'accessId', foreignKeyConstraintName: 'FK_access_dataset' })
  access: DataAccess;

  @Column({ type: 'varchar', length: 255 })
  primaryKey: string;

  @Column({ type: 'int' })
  revision: number;

  @Column({ type: 'json', name: 'baseRows' })
  rows: DatasetRow[];

  @Column({ type: 'json' })
  edits: DatasetEdit[];

  @Column({ type: 'datetime', precision: 3 })
  refreshedAt: Date;
}

@Entity('data_access_webhook')
export class DataAccessWebhook {
  @PrimaryColumn({ type: 'varchar', length: 36 })
  accessId: string;

  @PrimaryColumn({ type: 'varchar', length: 100 })
  nodeId: string;

  @ManyToOne(() => DataAccess, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'accessId', foreignKeyConstraintName: 'FK_access_webhook' })
  access: DataAccess;

  @Column({ type: 'char', length: 64 })
  tokenHash: string;

  @Column({ type: 'char', length: 64 })
  configurationHash: string;

  @Column({ type: 'json', nullable: true })
  sample: unknown;

  @Column({ type: 'json', name: 'receivedRows' })
  rows: DatasetRow[];

  @Column({ type: 'json' })
  deliveries: string[];

  @Column({ type: 'datetime', precision: 3, nullable: true })
  receivedAt: Date | null;
}
