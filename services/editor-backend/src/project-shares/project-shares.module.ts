import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PermissionsModule } from '../permissions/permissions.module';
import { ProjectRelease } from '../project-releases/entities/project-release.entity';
import { ProjectReleasePage } from '../project-releases/entities/project-release-page.entity';
import { ProjectsModule } from '../projects/projects.module';
import { UsersModule } from '../users/users.module';
import { ProjectShare } from './entities/project-share.entity';
import { ProjectSharesController } from './project-shares.controller';
import { ProjectSharesService } from './project-shares.service';
import { ProjectReleasesModule } from '../project-releases/project-releases.module';
import { LegacyShareArchiveService } from './legacy/archive.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([ProjectShare, ProjectRelease, ProjectReleasePage]),
    ProjectsModule,
    ProjectReleasesModule,
    UsersModule,
    PermissionsModule,
  ],
  controllers: [ProjectSharesController],
  providers: [ProjectSharesService, LegacyShareArchiveService],
  exports: [ProjectSharesService, LegacyShareArchiveService],
})
export class ProjectSharesModule {}
