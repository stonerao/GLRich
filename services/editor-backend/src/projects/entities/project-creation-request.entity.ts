import { Column, CreateDateColumn, Entity, PrimaryColumn } from 'typeorm';

@Entity('project_creation_requests')
export class ProjectCreationRequest {
  @PrimaryColumn({ type: 'varchar', length: 36 })
  userId: string;

  @PrimaryColumn({ type: 'varchar', length: 36 })
  requestId: string;

  @Column({ type: 'varchar', length: 16 })
  operation: string;

  @Column({ type: 'char', length: 64 })
  requestHash: string;

  @Column({ type: 'varchar', length: 36 })
  projectId: string;

  @CreateDateColumn({ type: 'datetime', precision: 6 })
  createdAt: Date;
}
