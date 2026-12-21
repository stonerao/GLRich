import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MulterModule } from '@nestjs/platform-express';
import { Model } from './entities/model.entity';
import { ModelsService } from './models.service';
import { ModelsController } from './models.controller';
import { ModelUpload } from './entities/model-upload.entity';
import { ModelAccessService } from './access.service';
import { ModelUploadOperations } from './upload/operations.service';
import { ProjectsModule } from '../projects/projects.module';
import { PermissionsModule } from '../permissions/permissions.module';
import { UsersModule } from '../users/users.module';
import { ModelUploadSlotsInterceptor } from './upload/slots.interceptor';
import { AssetCleanupModule } from '../asset-cleanup/module';
import { ModelFilesController } from './storage/files.controller';
import { createModelMulterOptions } from './upload/limits';
import { AuthModule } from '../auth/auth.module';
import { ProjectShare } from '../project-shares/entities/project-share.entity';
import { ProjectRelease } from '../project-releases/entities/project-release.entity';
import { ModelDependenciesService } from './storage/dependencies.service';
import { ModelFileAccessService } from './storage/access.service';

@Module({
  imports: [
    MulterModule.registerAsync({ useFactory: createModelMulterOptions }),
    TypeOrmModule.forFeature([
      Model,
      ModelUpload,
      ProjectShare,
      ProjectRelease,
    ]),
    AuthModule,
    AssetCleanupModule,
    ProjectsModule,
    PermissionsModule,
    UsersModule,
  ],
  controllers: [ModelsController, ModelFilesController],
  providers: [
    ModelsService,
    ModelAccessService,
    ModelUploadOperations,
    ModelUploadSlotsInterceptor,
    ModelDependenciesService,
    ModelFileAccessService,
  ],
  exports: [
    ModelsService,
    AssetCleanupModule,
    ModelDependenciesService,
    ModelFileAccessService,
  ],
})
export class ModelsModule {}
