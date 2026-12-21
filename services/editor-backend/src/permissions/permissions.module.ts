import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PermissionGuard } from '../common/guards/permission.guard';
import { RolePermission } from '../role-permissions/entities/role-permission.entity';
import { UserRole } from '../user-roles/entities/user-role.entity';
import { UsersModule } from '../users/users.module';
import { Permission } from './entities/permission.entity';
import { PermissionsService } from './permissions.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([Permission, UserRole, RolePermission]),
    UsersModule,
  ],
  providers: [PermissionsService, PermissionGuard],
  exports: [PermissionsService, PermissionGuard],
})
export class PermissionsModule {}
