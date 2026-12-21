import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ProjectReleasePage } from '../project-releases/entities/project-release-page.entity';
import { Project } from '../projects/entities/project.entity';
import { ProjectShare } from '../project-shares/entities/project-share.entity';
import { DataAccessModule } from '../data-access/data-access.module';
import { DataModelModule } from '../data-model/module';
import { ApiCompatModule } from '../api-compat/api-compat.module';
import { PublicShareController } from './public-share.controller';
import { PublicShareService } from './public-share.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([ProjectShare, ProjectReleasePage, Project]),
    DataAccessModule,
    DataModelModule,
    ApiCompatModule,
  ],
  controllers: [PublicShareController],
  providers: [PublicShareService],
})
export class PublicShareModule {}
