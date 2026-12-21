import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ProjectReleasePage } from '../project-releases/entities/project-release-page.entity';
import { ProjectRelease } from '../project-releases/entities/project-release.entity';
import { Project } from '../projects/entities/project.entity';
import { ProjectsModule } from '../projects/projects.module';
import { UsersModule } from '../users/users.module';
import { ProjectCommunityItem } from './entities/project-community-item.entity';
import { ProjectCommunityController } from './project-community.controller';
import { ProjectCommunityService } from './project-community.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      ProjectCommunityItem,
      Project,
      ProjectRelease,
      ProjectReleasePage,
    ]),
    ProjectsModule,
    UsersModule,
  ],
  controllers: [ProjectCommunityController],
  providers: [ProjectCommunityService],
  exports: [ProjectCommunityService],
})
export class ProjectCommunityModule {}
