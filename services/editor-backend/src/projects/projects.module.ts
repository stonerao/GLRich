import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Project } from './entities/project.entity';
import { ProjectsService } from './projects.service';
import { ProjectsController } from './projects.controller';
import { TemplateAssetUseService } from './template-asset-use.service';
import { AssetCleanupModule } from '../asset-cleanup/module';

@Module({
  imports: [TypeOrmModule.forFeature([Project]), AssetCleanupModule],
  controllers: [ProjectsController],
  providers: [ProjectsService, TemplateAssetUseService],
  exports: [ProjectsService, TemplateAssetUseService],
})
export class ProjectsModule {}
