import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ProjectRelease } from '../project-releases/entities/project-release.entity';
import { ProjectReleasePage } from '../project-releases/entities/project-release-page.entity';
import { Project } from '../projects/entities/project.entity';
import { ProjectsModule } from '../projects/projects.module';
import { UsersModule } from '../users/users.module';
import { User } from '../users/entities/user.entity';
import { ProjectTemplate } from './entities/project-template.entity';
import { ProjectTemplatesController } from './project-templates.controller';
import { ProjectTemplatesService } from './project-templates.service';
import { ModelsModule } from '../models/models.module';
import { ResourcesModule } from '../resources/resources.module';
import { ReleaseAssetsService } from '../project-releases/release-assets.service';
import { TemplateAssetsService } from './assets.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      ProjectTemplate,
      Project,
      ProjectRelease,
      ProjectReleasePage,
      User,
    ]),
    ProjectsModule,
    UsersModule,
    ModelsModule,
    ResourcesModule,
  ],
  controllers: [ProjectTemplatesController],
  providers: [ProjectTemplatesService, ReleaseAssetsService, TemplateAssetsService],
  exports: [ProjectTemplatesService],
})
export class ProjectTemplatesModule {}
