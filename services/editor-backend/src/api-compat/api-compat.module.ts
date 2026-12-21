import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ApiCompatController } from './api-compat.controller';
import { LegacyAdapterModule } from '../legacy-adapter/legacy-adapter.module';
import { AuthModule } from '../auth/auth.module';
import { UsersModule } from '../users/users.module';
import { ProjectsModule } from '../projects/projects.module';
import { Resource } from '../resources/entities/resource.entity';
import { ProjectRelease } from '../project-releases/entities/project-release.entity';
import { ProjectShare } from '../project-shares/entities/project-share.entity';
import { ApiCompatAuthController } from './controllers/api-compat-auth.controller';
import { ApiCompatUserController } from './controllers/api-compat-user.controller';
import { ApiCompatProjectController } from './controllers/api-compat-project.controller';
import { ApiCompatMediaController } from './controllers/api-compat-media.controller';
import { ApiCompatShareController } from './controllers/api-compat-share.controller';
import { ApiCompatOrganizationController } from './controllers/api-compat-organization.controller';
import { ApiCompatComponentController } from './controllers/api-compat-component.controller';
import { ApiCompatRemoteControlController } from './controllers/api-compat-remote-control.controller';
import { ApiCompatAuthService } from './services/api-compat-auth.service';
import { ApiCompatProjectService } from './services/api-compat-project.service';
import { ApiCompatRuntimeExportService } from './services/api-compat-runtime-export.service';
import { ModelsModule } from '../models/models.module';
import { ResourcesModule } from '../resources/resources.module';
import { ApiCompatMediaService } from './services/api-compat-media.service';
import { ApiCompatRemoteControlService } from './services/api-compat-remote-control.service';
import { ApiCompatRemoteControlChannelService } from './services/api-compat-remote-control-channel.service';
import { PermissionsModule } from '../permissions/permissions.module';
import { RolesModule } from '../roles/roles.module';
import { ProjectSharesModule } from '../project-shares/project-shares.module';
import { ProjectReleasesModule } from '../project-releases/project-releases.module';

@Module({
  imports: [
    LegacyAdapterModule,
    AuthModule,
    UsersModule,
    PermissionsModule,
    RolesModule,
    ProjectsModule,
    ProjectSharesModule,
    ProjectReleasesModule,
    ModelsModule,
    ResourcesModule,
    TypeOrmModule.forFeature([Resource, ProjectRelease, ProjectShare]),
  ],
  controllers: [
    ApiCompatController,
    ApiCompatAuthController,
    ApiCompatUserController,
    ApiCompatProjectController,
    ApiCompatMediaController,
    ApiCompatShareController,
    ApiCompatOrganizationController,
    ApiCompatComponentController,
    ApiCompatRemoteControlController,
  ],
  providers: [
    ApiCompatAuthService,
    ApiCompatProjectService,
    ApiCompatRuntimeExportService,
    ApiCompatMediaService,
    ApiCompatRemoteControlService,
    ApiCompatRemoteControlChannelService,
  ],
  exports: [
    ApiCompatProjectService,
    ApiCompatRuntimeExportService,
    ApiCompatRemoteControlService,
    ApiCompatRemoteControlChannelService,
  ],
})
export class ApiCompatModule {}
