import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
  VersionColumn,
} from 'typeorm';
import type { SourceAuth } from '../http/types';

@Entity('http_sources')
export class HttpSource {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Index('IDX_http_sources_owner')
  @Column({ type: 'varchar', length: 36 })
  ownerId: string;
  @Column({ type: 'varchar', length: 100 }) sourceName: string;
  @Column({ type: 'text', nullable: true }) remark: string;
  @Column({ type: 'int', default: 1 }) status: number;
  @VersionColumn({ type: 'int', default: 1 }) revision: number;
  @Column({ type: 'json', nullable: true }) authConfig: SourceAuth | null;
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
