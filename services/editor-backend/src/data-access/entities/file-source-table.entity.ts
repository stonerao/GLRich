import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('file_source_table')
export class FileSourceTable {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index()
  @Column({ type: 'varchar', length: 36, comment: '文件数据源ID' })
  sourceId: string;

  @Index({ unique: true })
  @Column({ type: 'varchar', length: 128, comment: '物理表名' })
  tableName: string;

  @Column({ type: 'varchar', length: 255, comment: 'Sheet 原始名称' })
  sheetName: string;

  @Column({ type: 'int', default: 0, comment: 'Sheet 索引' })
  sheetIndex: number;

  @Column({ type: 'int', default: 0, comment: '行数' })
  rowCount: number;

  @Column({ type: 'int', default: 0, comment: '列数' })
  columnCount: number;

  @Column({ type: 'json', nullable: true, comment: '字段元数据' })
  columns: Record<string, any>[];

  @Column({ type: 'varchar', length: 128, nullable: true, comment: '业务主键字段' })
  primaryKey: string;

  @Column({ type: 'text', nullable: true, comment: '备注' })
  remark: string;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
