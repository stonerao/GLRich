import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Model } from '../models/entities/model.entity';
import { CosModelStorage } from '../models/storage/cos.service';
import { Resource } from '../resources/entities/resource.entity';
import { ResourceStorageAdapter } from '../resources/storage/adapter';
import { AssetCleanupService } from './service';
import { ProjectAssetQuota } from './project-quota';

@Module({
  imports: [TypeOrmModule.forFeature([Model, Resource])],
  providers: [AssetCleanupService, ProjectAssetQuota, CosModelStorage, ResourceStorageAdapter],
  exports: [AssetCleanupService, ProjectAssetQuota, CosModelStorage, ResourceStorageAdapter],
})
export class AssetCleanupModule {}
