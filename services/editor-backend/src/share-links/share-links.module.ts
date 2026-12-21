import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ProjectReleasePage } from '../project-releases/entities/project-release-page.entity';
import { ProjectsModule } from '../projects/projects.module';
import { ProjectShare } from '../project-shares/entities/project-share.entity';
import { ShareLink } from './entities/share-link.entity';
import { ShareLinksController } from './share-links.controller';
import { ShareLinksService } from './share-links.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([ShareLink, ProjectShare, ProjectReleasePage]),
    ProjectsModule,
  ],
  controllers: [ShareLinksController],
  providers: [ShareLinksService],
  exports: [ShareLinksService],
})
export class ShareLinksModule {}
