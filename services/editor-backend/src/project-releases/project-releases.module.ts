import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ProjectsModule } from '../projects/projects.module';
import { ProjectRelease } from './entities/project-release.entity';
import { ProjectReleasePage } from './entities/project-release-page.entity';
import { ProjectReleasesController } from './project-releases.controller';
import { ProjectReleasesService } from './project-releases.service';
import { ResourcesModule } from '../resources/resources.module';
import { ReleaseAssetsService } from './release-assets.service';
import { ModelsModule } from '../models/models.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([ProjectRelease, ProjectReleasePage]),
    ProjectsModule,
    ResourcesModule,
    ModelsModule,
  ],
  controllers: [ProjectReleasesController],
  providers: [ProjectReleasesService, ReleaseAssetsService],
  exports: [ProjectReleasesService],
})
export class ProjectReleasesModule {}
