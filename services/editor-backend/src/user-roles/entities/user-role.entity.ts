import { CreateDateColumn, Column, Entity, Index, PrimaryColumn } from 'typeorm';

@Entity('user_roles')
@Index('uk_user_role', ['userId', 'roleId'], { unique: true })
export class UserRole {
  @PrimaryColumn({ type: 'varchar', length: 36 })
  id: string;

  @Column({ type: 'varchar', length: 36 })
  userId: string;

  @Column({ type: 'varchar', length: 36 })
  roleId: string;

  @CreateDateColumn()
  createdAt: Date;
}
