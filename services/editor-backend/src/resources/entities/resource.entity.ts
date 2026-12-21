import { Entity, Column, PrimaryGeneratedColumn, CreateDateColumn, UpdateDateColumn, Index } from 'typeorm';

@Entity('resources')
export class Resource {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 20, default: 'public', comment: '资源范围：public/project' })
  @Index('idx_resources_scope_project')
  scope: string;

  @Column({ type: 'varchar', length: 255, comment: '项目ID' })
  projectId: string;

  @Column({ type: 'varchar', length: 255, comment: '资源名称' })
  resourceName: string;

  @Column({ type: 'varchar', length: 50, comment: '资源类型（image/model/texture等）' })
  resourceType: string;

  @Column({ type: 'varchar', length: 255, comment: '原始文件名' })
  originalFileName: string;

  @Column({ type: 'varchar', length: 500, comment: '文件存储路径' })
  filePath: string;

  @Column({ type: 'varchar', length: 500, comment: '文件访问URL' })
  fileUrl: string;

  @Column({ type: 'bigint', comment: '文件大小（字节）' })
  fileSize: number;

  @Column({ type: 'varchar', length: 100, comment: '文件MIME类型' })
  mimeType: string;

  @Column({ type: 'json', nullable: true, comment: '其他元数据' })
  metadata: Record<string, any>;

  @Column({ type: 'varchar', length: 36, nullable: true, comment: '上传用户ID' })
  userId?: string;

  @Column({ type: 'int', default: 0, comment: '使用次数' })
  useCount: number;

  @Column({ type: 'datetime', nullable: true, comment: '最后使用时间' })
  lastUsedTime?: Date;

  @Column({ type: 'varchar', length: 500, nullable: true, comment: '缩略图URL' })
  thumbnailUrl?: string;

  @Column({ type: 'int', default: 1, comment: '状态：1启用 0禁用' })
  status: number;

  @CreateDateColumn({ type: 'datetime', comment: '上传时间' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'datetime', comment: '更新时间' })
  updatedAt: Date;
}
