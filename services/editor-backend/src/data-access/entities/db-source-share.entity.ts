import { Entity, Index, JoinColumn, ManyToOne } from 'typeorm';
import { DbSource } from './db-source.entity';
import { SourceShare } from './source-share.entity';

export type { SourceShareTarget as DbSourceShareTarget } from './source-share.entity';

@Entity('db_source_shares')
@Index('UQ_db_source_shares_target', ['sourceId', 'targetType', 'targetId'], {
  unique: true,
})
@Index('IDX_db_source_shares_grantee', ['targetType', 'targetId', 'status'])
export class DbSourceShare extends SourceShare {
  @ManyToOne(() => DbSource, { onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'sourceId',
    foreignKeyConstraintName: 'FK_db_source_shares_source',
  })
  source: DbSource;
}
