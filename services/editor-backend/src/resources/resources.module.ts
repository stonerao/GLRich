import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ResourcesController } from './resources.controller';
import { ResourcesService } from './resources.service';
import { Resource } from './entities/resource.entity';
import { AuthModule } from '../auth/auth.module';
import { ModelsModule } from '../models/models.module';
import { ProjectsModule } from '../projects/projects.module';
import { PermissionsModule } from '../permissions/permissions.module';
import { UsersModule } from '../users/users.module';
import { ProjectShare } from '../project-shares/entities/project-share.entity';
import { ProjectRelease } from '../project-releases/entities/project-release.entity';
import { ResourceAccessService } from './access.service';
import { AssetCleanupModule } from '../asset-cleanup/module';
import { ResourceFileAccessService } from './storage/access.service';
import { ResourceFilesController } from './storage/files.controller';

/**
 * 资源管理模块
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([Resource, ProjectShare, ProjectRelease]),
    AuthModule,
    ModelsModule,
    AssetCleanupModule,
    ProjectsModule,
    PermissionsModule,
    UsersModule,
  ],
  // 静态 resolve-access 必须先于通用 :id 路由注册。
  controllers: [ResourceFilesController, ResourcesController],
  providers: [
    ResourcesService,
    ResourceAccessService,
    ResourceFileAccessService,
  ],
  exports: [ResourcesService, ResourceAccessService, ResourceFileAccessService],
})
export class ResourcesModule {}
