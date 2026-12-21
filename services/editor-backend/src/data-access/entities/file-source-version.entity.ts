import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

@Entity('file_source_version')
export class FileSourceVersion {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index()
  @Column({ type: 'varchar', length: 36, comment: '文件数据源ID' })
  sourceId: string;

  @Column({ type: 'int', comment: '版本号' })
  versionNumber: number;

  @Column({ type: 'varchar', length: 20, default: 'IMPORT', comment: '操作类型' })
  operationType: string;

  @Column({ type: 'varchar', length: 255, comment: '文件名' })
  fileName: string;

  @Column({ type: 'bigint', default: 0, comment: '文件大小，字节' })
  fileSize: number;

  @Column({ type: 'int', default: 0, comment: '影响行数' })
  rowsAffected: number;

  @Column({ type: 'varchar', length: 20, default: 'SUCCESS', comment: '操作状态' })
  operationStatus: string;

  @Column({ type: 'text', nullable: true, comment: '错误信息' })
  errorMessage: string;

  @CreateDateColumn()
  createdAt: Date;
}
