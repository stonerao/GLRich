import { Entity, Column, PrimaryColumn } from 'typeorm';
import type { ModelFileDetails } from '../storage/types';

@Entity('models')
export class Model {
  @PrimaryColumn({ type: 'varchar', length: 32 })
  id: string;

  @Column({ type: 'varchar', length: 20, default: 'public' })
  scope: string;

  @Column({ type: 'varchar', length: 255, default: '__public__' })
  projectId: string;

  @Column({ type: 'varchar', length: 255 })
  name: string;

  @Column({ type: 'varchar', length: 500 })
  path: string;

  @Column({ type: 'varchar', length: 50 })
  fileType: string;

  @Column({ type: 'bigint' })
  fileSize: number;

  @Column({ type: 'boolean', default: false })
  hasThumbnail: boolean;

  @Column({ type: 'datetime' })
  createdAt: Date;

  @Column({ type: 'datetime' })
  updatedAt: Date;

  @Column({ type: 'json', nullable: true })
  modelFiles: string[];

  @Column({ type: 'json', nullable: true })
  thumbnails: string[];

  @Column({ type: 'json', nullable: true })
  fileDetails: ModelFileDetails;
}
