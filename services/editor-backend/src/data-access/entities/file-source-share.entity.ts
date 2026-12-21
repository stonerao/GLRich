import { Entity, Index, JoinColumn, ManyToOne } from 'typeorm';
import { FileSource } from './file-source.entity';
import { SourceShare } from './source-share.entity';

@Entity('file_source_shares')
@Index('UQ_file_source_shares_target', ['sourceId', 'targetType', 'targetId'], {
  unique: true,
})
@Index('IDX_file_source_shares_grantee', ['targetType', 'targetId', 'status'])
export class FileSourceShare extends SourceShare {
  @ManyToOne(() => FileSource, { onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'sourceId',
    foreignKeyConstraintName: 'FK_file_source_shares_source',
  })
  source: FileSource;
}
