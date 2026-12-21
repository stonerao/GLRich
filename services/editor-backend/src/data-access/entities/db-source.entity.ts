import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';

@Entity('db_source')
@Index(['ownerId', 'dbCode'], { unique: true })
export class DbSource {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index()
  @Column({ type: 'varchar', length: 100, comment: '数据库编码，唯一标识' })
  dbCode: string;

  @Index()
  @Column({ type: 'varchar', length: 36, nullable: true, comment: '所属用户ID' })
  ownerId: string | null;

  @Column({ type: 'varchar', length: 100, comment: '数据库名称' })
  dbName: string;

  @Column({
    type: 'varchar',
    length: 20,
    default: 'mysql',
    comment: '数据库类型：mysql / postgresql / mssql / dm / kingbase / gbase / oscar / xugu',
  })
  dbType: string;

  @Column({ type: 'varchar', length: 255, comment: '主机地址' })
  host: string;

  @Column({ type: 'int', default: 3306, comment: '端口' })
  port: number;

  @Column({ type: 'varchar', length: 100, comment: '用户名' })
  username: string;

  @Column({ type: 'varchar', length: 255, comment: '密码' })
  password: string;

  @Column({ type: 'varchar', length: 100, comment: '数据库名' })
  database: string;

  @Column({ type: 'text', nullable: true, comment: '备注' })
  remark: string;

  @Column({ type: 'int', default: 1, comment: '状态 1-启用 0-禁用' })
  status: number;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
