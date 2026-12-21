import { Entity, Index, JoinColumn, ManyToOne } from 'typeorm';
import { DataAccess } from './data-access.entity';
import { SourceShare } from './source-share.entity';

@Entity('data_access_shares')
@Index('UQ_data_access_shares_target', ['sourceId', 'targetType', 'targetId'], {
  unique: true,
})
@Index('IDX_data_access_shares_grantee', ['targetType', 'targetId', 'status'])
export class DataAccessShare extends SourceShare {
  @ManyToOne(() => DataAccess, { onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'sourceId',
    foreignKeyConstraintName: 'FK_data_access_shares_source',
  })
  source: DataAccess;
}
