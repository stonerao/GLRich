import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Permission } from '../permissions/entities/permission.entity';
import { DataAccess } from '../data-access/entities/data-access.entity';
import { DbSource } from '../data-access/entities/db-source.entity';
import { FileSource } from '../data-access/entities/file-source.entity';
import { ProjectPage } from '../project-pages/entities/project-page.entity';
import { Project } from '../projects/entities/project.entity';
import { RolePermission } from '../role-permissions/entities/role-permission.entity';
import { Role } from '../roles/entities/role.entity';
import { UserRole } from '../user-roles/entities/user-role.entity';
import { User } from '../users/entities/user.entity';
import { SeedService } from './seed.service';

@Module({
  imports: [TypeOrmModule.forFeature([User, Role, Permission, UserRole, RolePermission, Project, ProjectPage, DbSource, DataAccess, FileSource])],
  providers: [SeedService],
  exports: [SeedService],
})
export class SeedModule {}
