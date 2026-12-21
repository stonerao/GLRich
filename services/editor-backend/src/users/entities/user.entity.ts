import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  UpdateDateColumn,
  OneToMany,
} from 'typeorm';
import { Project } from '../../projects/entities/project.entity';

/**
 * 用户实体
 * 用于存储用户信息的数据库表映射
 */
@Entity('users')
export class User {
  /**
   * 用户ID - 主键
   */
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /**
   * 用户名 - 唯一
   */
  @Column({ type: 'varchar', length: 50, unique: true })
  username: string;

  /**
   * 昵称
   */
  @Column({ type: 'varchar', length: 50, nullable: true })
  nickname?: string;

  /**
   * 邮箱 - 唯一
   */
  @Column({ type: 'varchar', length: 100, unique: true })
  email: string;

  /**
   * 密码哈希值
   */
  @Column({ type: 'varchar', length: 255, select: false })
  password: string;

  /**
   * 用户状态：1-启用，0-停用
   */
  @Column({ type: 'int', default: 1 })
  status: number;

  @Column({ type: 'tinyint', default: 0 })
  isSuperAdmin: number;

  @Column({ type: 'varchar', length: 500, nullable: true })
  remark?: string | null;

  /**
   * 访问时限ID列表（简化存储）
   */
  @Column({ type: 'simple-json', nullable: true })
  accessTimeLimitIds?: string[];

  /**
   * 最近登录时间
   */
  @Column({ type: 'datetime', nullable: true })
  lastLoginAt?: Date;

  /**
   * 认证令牌版本
   * 保留给“退出全部设备”等主动失效场景；普通登录不再刷新，允许多设备同时在线
   */
  @Column({ type: 'varchar', length: 64, nullable: true })
  authTokenVersion?: string;

  /**
   * 创建时间
   */
  @CreateDateColumn()
  createdAt: Date;

  /**
   * 更新时间
   */
  @UpdateDateColumn()
  updatedAt: Date;

  @OneToMany(() => Project, (project) => project.user)
  projects: Project[];
}
