import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';

@Entity('data_access_group')
@Index(['ownerId', 'groupCode'], { unique: true })
export class DataAccessGroup {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 100, comment: '集合编码，唯一标识' })
  groupCode: string;

  @Index()
  @Column({ type: 'varchar', length: 36, nullable: true, comment: '所属用户ID' })
  ownerId: string | null;

  @Column({ type: 'varchar', length: 100, comment: '集合名称' })
  groupName: string;

  @Index()
  @Column({ type: 'varchar', length: 100, default: '', comment: '所属数据库编码' })
  dbCode: string;

  @Index()
  @Column({
    type: 'varchar',
    length: 20,
    default: 'db',
    comment: '数据源类型：db / file / http',
  })
  sourceType: string;

  @Index()
  @Column({
    type: 'varchar',
    length: 36,
    nullable: true,
    comment: '文件数据源ID',
  })
  fileSourceId: string | null;

  @Index('IDX_data_access_group_http_source')
  @Column({ type: 'varchar', length: 36, nullable: true, comment: 'HTTP来源ID' })
  httpSourceId: string | null;

  @Index()
  @Column({
    type: 'varchar',
    length: 36,
    nullable: true,
    comment: '父级文件夹ID',
  })
  parentId: string | null;

  @Column({ type: 'text', nullable: true, comment: '备注' })
  remark: string;

  @Column({ type: 'int', default: 0, comment: '排序' })
  sortOrder: number;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
