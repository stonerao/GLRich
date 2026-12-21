import { Module } from '@nestjs/common';
import { ApiCompatModule } from '../api-compat/api-compat.module';
import { ProjectsModule } from '../projects/projects.module';
import { ProjectPagesController } from './project-pages.controller';
import { ProjectPagesService } from './project-pages.service';

@Module({
  imports: [ApiCompatModule, ProjectsModule],
  controllers: [ProjectPagesController],
  providers: [ProjectPagesService],
  exports: [ProjectPagesService],
})
export class ProjectPagesModule {}
