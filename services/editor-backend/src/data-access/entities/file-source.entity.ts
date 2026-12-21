import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('file_source')
export class FileSource {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index()
  @Column({ type: 'varchar', length: 36, nullable: true, comment: '所属用户ID' })
  ownerId: string | null;

  @Index()
  @Column({ type: 'varchar', length: 100, comment: '文件数据源名称' })
  sourceName: string;

  @Column({ type: 'varchar', length: 255, comment: '原始文件名' })
  fileName: string;

  @Column({ type: 'varchar', length: 500, comment: '服务端文件路径' })
  filePath: string;

  @Column({ type: 'bigint', default: 0, comment: '文件大小，字节' })
  fileSize: number;

  @Column({ type: 'varchar', length: 20, default: 'EXCEL', comment: '文件类型' })
  fileType: string;

  @Column({ type: 'int', default: 0, comment: 'Sheet 数量' })
  sheetCount: number;

  @Column({ type: 'int', default: 0, comment: '总行数' })
  rowCount: number;

  @Column({ type: 'int', default: 1, comment: '当前版本号' })
  currentVersion: number;

  @Column({ type: 'int', default: 1, comment: '状态 1-启用 0-禁用' })
  status: number;

  @Column({ type: 'text', nullable: true, comment: '备注' })
  remark: string;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
