import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
  ForeignKey,
} from 'typeorm';
import { categoryKey, DatasetCategory } from '../../dataset-categories/entity';

@Entity('data_access')
@Index(['ownerId', 'accessCode'], { unique: true })
export class DataAccess {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ForeignKey(() => DatasetCategory, { name: 'fk_data_access_category' })
  @Column({ ...categoryKey, nullable: true, insert: false, update: false })
  categoryId: string | null;

  @Index()
  @Column({ type: 'varchar', length: 100, comment: '数据接入编码，唯一标识' })
  accessCode: string;

  @Index()
  @Column({ type: 'varchar', length: 36, nullable: true, comment: '所属用户ID' })
  ownerId: string | null;

  @Column({ type: 'varchar', length: 100, comment: '数据接入名称' })
  accessName: string;

  @Index()
  @Column({
    type: 'varchar',
    length: 36,
    nullable: true,
    comment: '所属数据接入文件夹ID',
  })
  folderId: string | null;

  @Index()
  @Column({ type: 'varchar', length: 100, nullable: true, comment: '所属数据库编码' })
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
  fileSourceId: string;

  @Column({
    type: 'varchar',
    length: 128,
    nullable: true,
    comment: '文件数据源物理表名',
  })
  physicalTableName: string;

  @Column({
    type: 'varchar',
    length: 20,
    default: 'table',
    comment: '模式：table / sql',
  })
  mode: string;

  @Column({
    type: 'varchar',
    length: 255,
    nullable: true,
    comment: 'table模式下的目标表名',
  })
  tableName: string;

  @Column({ type: 'text', nullable: true, comment: 'sql模式下的SQL语句' })
  sqlText: string;

  @Column({
    type: 'json',
    nullable: true,
    comment: 'HTTP 数据源配置',
  })
  httpConfig: Record<string, any>;

  @Column({
    type: 'json',
    nullable: true,
    comment: '输入参数配置 [{name, type, required, defaultValue, description}]',
  })
  inputParams: Record<string, any>[];

  @Column({
    type: 'json',
    nullable: true,
    comment: '输出字段配置 [{name, type, alias, description}]',
  })
  outputFields: Record<string, any>[];

  @Column({
    type: 'varchar',
    length: 20,
    default: 'list',
    comment: '结果类型：list / object',
  })
  resultType: string;

  @Column({ type: 'text', nullable: true, comment: '备注' })
  remark: string;

  @Column({ type: 'int', default: 1, comment: '状态 1-启用 0-禁用' })
  status: number;

  @Column({ type: 'int', default: 0, comment: '排序' })
  sortOrder: number;

  @Column({
    type: 'json',
    nullable: true,
    comment: '蓝图编辑器布局数据（节点位置等）',
  })
  blueprintData: Record<string, any>;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
