import { Column, Entity, Index, PrimaryColumn } from 'typeorm';

@Entity('model_uploads')
@Index('uk_model_upload_user_request', ['userId', 'clientUploadId'], {
  unique: true,
})
export class ModelUpload {
  @PrimaryColumn({ type: 'varchar', length: 32 })
  id: string;

  @Column({ type: 'varchar', length: 255 })
  userId: string;

  @Column({ type: 'varchar', length: 36 })
  clientUploadId: string;

  @Column({ type: 'varchar', length: 64 })
  fingerprint: string;

  @Column({ type: 'varchar', length: 16 })
  status: 'processing' | 'complete' | 'error';

  @Column({ type: 'varchar', length: 32, nullable: true })
  leaseToken: string | null;

  @Column({ type: 'datetime', nullable: true })
  leaseExpiresAt: Date | null;

  @Column({ type: 'json' })
  target: { scope: string; projectId: string; name: string; path: string };

  @Column({ type: 'datetime' })
  createdAt: Date;

  @Column({ type: 'datetime' })
  updatedAt: Date;
}
