import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DataAccessModule } from '../data-access/data-access.module';
import { DbSource } from '../data-access/entities/db-source.entity';
import { FileSource } from '../data-access/entities/file-source.entity';
import { DataAccess } from '../data-access/entities/data-access.entity';
import { HttpSource } from '../data-access/entities/http-source.entity';
import { UsersModule } from '../users/users.module';
import { PermissionsModule } from '../permissions/permissions.module';
import { DataModel } from './entities/model';
import { DataModelGroup } from './entities/group';
import { DataModelService } from './service';
import { DatasetCategoryService } from '../dataset-categories/service';
import { DatasetCategoryController } from '../dataset-categories/controller';
import { ModelSourceService } from './source';
import { DataModelQueryService } from './query/service';
import {
  DataModelController,
  DataModelGroupController,
  DataModelQueryController,
} from './controller';

@Module({
  imports: [
    DataAccessModule,
    UsersModule,
    PermissionsModule,
    TypeOrmModule.forFeature([
      DataModel,
      DataModelGroup,
      DbSource,
      FileSource,
      DataAccess,
      HttpSource,
    ]),
  ],
  providers: [DataModelService, ModelSourceService, DataModelQueryService, DatasetCategoryService],
  controllers: [
    DatasetCategoryController,
    DataModelController,
    DataModelGroupController,
    DataModelQueryController,
  ],
  exports: [DataModelService, DataModelQueryService, ModelSourceService],
})
export class DataModelModule {}
