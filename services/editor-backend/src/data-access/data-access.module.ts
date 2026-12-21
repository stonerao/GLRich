import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DbSource } from './entities/db-source.entity';
import { DbSourceShare } from './entities/db-source-share.entity';
import { DataAccess } from './entities/data-access.entity';
import { DataAccessShare } from './entities/data-access-share.entity';
import { FileSource } from './entities/file-source.entity';
import { FileSourceShare } from './entities/file-source-share.entity';
import { FileSourceTable } from './entities/file-source-table.entity';
import { FileSourceVersion } from './entities/file-source-version.entity';
import { DataAccessGroup } from './entities/data-access-group.entity';
import { DbSourceService } from './db-source.service';
import { DbSourceShareService } from './db-source-share.service';
import { FileSourceShareService } from './file-source-share.service';
import { DataAccessService } from './data-access.service';
import { DataAccessShareService } from './data-access-share.service';
import { FileSourceService } from './file-source.service';
import { DataAccessGroupService } from './data-access-group.service';
import { DbSourceController } from './db-source.controller';
import { DbSourceShareController } from './db-source-share.controller';
import { FileSourceShareController } from './file-source-share.controller';
import { DataAccessController } from './data-access.controller';
import { DataAccessShareController } from './data-access-share.controller';
import { DataAccessReceivedController } from './data-access-received.controller';
import { FileSourceController } from './file-source.controller';
import { DataAccessGroupController } from './data-access-group.controller';
import { PermissionsModule } from '../permissions/permissions.module';
import { UsersModule } from '../users/users.module';
import { DataAccessAnalysisService } from './analysis/service';
import { FileSourceLifecycleService } from './files/service';
import { HttpSource } from './entities/http-source.entity';
import { HttpSourceService } from './http/service';
import { HttpSourceController } from './http/controller';
import { DataModel } from '../data-model/entities/model';
import { DataModelGroup } from '../data-model/entities/group';
import { User } from '../users/entities/user.entity';
import { Role } from '../roles/entities/role.entity';
import { UserRole } from '../user-roles/entities/user-role.entity';
import { DbSourceTransferController } from './db-transfer/controller';
import { DbSourceTransferService } from './db-transfer/service';
import { EditableDatasetService } from './dataset/service';
import { EditableDatasetController } from './dataset/controller';

@Module({
  imports: [
    PermissionsModule,
    UsersModule,
    TypeOrmModule.forFeature([
      DbSource,
      DbSourceShare,
      User,
      Role,
      UserRole,
      DataAccess,
      DataAccessShare,
      FileSource,
      FileSourceShare,
      FileSourceTable,
      FileSourceVersion,
      DataAccessGroup,
      HttpSource,
      DataModel,
      DataModelGroup,
    ]),
  ],
  controllers: [
    DbSourceController,
    DbSourceTransferController,
    DbSourceShareController,
    FileSourceShareController,
    FileSourceController,
    DataAccessGroupController,
    DataAccessShareController,
    DataAccessReceivedController,
    HttpSourceController,
    EditableDatasetController,
    DataAccessController,
  ],
  providers: [
    DbSourceService,
    DbSourceTransferService,
    DbSourceShareService,
    FileSourceShareService,
    DataAccessService,
    DataAccessShareService,
    DataAccessAnalysisService,
    FileSourceService,
    FileSourceLifecycleService,
    DataAccessGroupService,
    HttpSourceService,
    EditableDatasetService,
  ],
  exports: [
    DbSourceService,
    DbSourceShareService,
    FileSourceShareService,
    DataAccessService,
    DataAccessShareService,
    DataAccessAnalysisService,
    FileSourceService,
    FileSourceLifecycleService,
    DataAccessGroupService,
    HttpSourceService,
  ],
})
export class DataAccessModule {}
