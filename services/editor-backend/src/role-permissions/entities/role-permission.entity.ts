import { CreateDateColumn, Column, Entity, Index, PrimaryColumn } from 'typeorm';

@Entity('role_permissions')
@Index('uk_role_permission', ['roleId', 'permissionId'], { unique: true })
export class RolePermission {
  @PrimaryColumn({ type: 'varchar', length: 36 })
  id: string;

  @Column({ type: 'varchar', length: 36 })
  roleId: string;

  @Column({ type: 'varchar', length: 36 })
  permissionId: string;

  @CreateDateColumn()
  createdAt: Date;
}
