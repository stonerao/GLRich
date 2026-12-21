import { Injectable } from '@nestjs/common';
import type { cliAssetDeletePlanSchema, cliAssetRenameSchema } from '@w3d/contracts/schemas';
import type { EntityManager } from 'typeorm';
import type { z } from 'zod';
import { assertAssetRemovable, assetReference, isAssetUsedInOtherDrafts } from '../asset-cleanup/references';
import { requestAssetCleanup } from '../asset-cleanup/state';
import { Model } from '../models/entities/model.entity';
import { ModelDependenciesService } from '../models/storage/dependencies.service';
import type { Project } from '../projects/entities/project.entity';
import { projectRequestHash } from '../projects/project-creation-requests';
import { Resource } from '../resources/entities/resource.entity';
import { ResourcesService } from '../resources/resources.service';
import type { StoredAssetDeleteEffect } from './approval-effects';
import type { CliCredential } from './entities';
import { CliOperations } from './operations';
import { CliProjectAccess } from './project-access';
import { cliError } from './protocol';

type DeleteInput = z.infer<typeof cliAssetDeletePlanSchema>;
type AssetKind = DeleteInput['kind'];
const notFound = () => cliError(404, 'RESOURCE_NOT_FOUND', '工程资源不存在或不可见');
const assetName = (asset: Model | Resource) => asset instanceof Model ? asset.name : asset.resourceName;

@Injectable()
export class CliAssetMaintenance {
  constructor(
    private readonly projects: CliProjectAccess,
    private readonly operations: CliOperations,
    private readonly models: ModelDependenciesService,
    private readonly resources: ResourcesService,
  ) {}

  rename(key: CliCredential, projectId: string, assetId: string, input: z.infer<typeof cliAssetRenameSchema>) {
    return this.operations.runLifecycle(key, 'asset.rename', input.operationId, { projectId, assetId, ...input }, async (active, manager) => {
      const project = await this.projects.require(active, projectId, 'asset:manage', manager, true);
      const asset = await this.lockAsset(manager, project.id, input.kind, assetId);
      const previousName = assetName(asset);
      if (input.expectedName !== undefined && input.expectedName !== previousName) {
        throw cliError(409, 'ASSET_NAME_CONFLICT', '资源名称已变化，请重新读取', { currentName: previousName });
      }
      const principal = { id: active.userId };
      if (asset instanceof Model) {
        const stored = await this.models.ensureStored(asset, { userId: active.userId, manager });
        await this.models.renameLockedModel(manager, stored, input.name);
      } else {
        await this.resources.renameResource(asset.id, input.name, { projectId, scope: 'project' }, principal, manager);
      }
      return {
        action: 'asset.rename', status: 'succeeded', operationId: input.operationId, projectId,
        draftRevision: project.draftRevision, assetId: asset.id, assetKind: input.kind, previousName, name: input.name,
      };
    });
  }

  async planDelete(manager: EntityManager, project: Project, input: DeleteInput): Promise<StoredAssetDeleteEffect> {
    const asset = await this.lockAsset(manager, project.id, input.kind, input.assetId);
    await this.assertRemovable(manager, project, asset);
    const model = asset instanceof Model;
    return {
      action: 'asset.delete', assetId: asset.id, assetKind: input.kind,
      assetName: assetName(asset), assetType: model ? asset.fileType : asset.resourceType,
      assetVersion: (model ? asset.fileDetails?.reference : asset.metadata?.reference)?.version ?? null,
      fileSize: Number(asset.fileSize), baselineHash: this.baseline(asset),
    };
  }

  async assertDelete(manager: EntityManager, project: Project, effect: StoredAssetDeleteEffect) {
    const asset = await this.lockAsset(manager, project.id, effect.assetKind, effect.assetId);
    if (this.baseline(asset) !== effect.baselineHash) {
      throw cliError(409, 'ASSET_DELETE_TARGET_CHANGED', '资源名称或文件版本已变化，请重新预检');
    }
    await this.assertRemovable(manager, project, asset);
    return asset;
  }

  async delete(manager: EntityManager, project: Project, userId: string, effect: StoredAssetDeleteEffect) {
    const asset = await this.assertDelete(manager, project, effect);
    const stored = asset instanceof Model ? await this.models.ensureStored(asset, { userId, manager }) : asset;
    requestAssetCleanup(stored);
    await manager.save(stored);
    return { assetId: stored.id, assetKind: effect.assetKind, cleanup: 'queued' as const };
  }

  private async lockAsset(manager: EntityManager, projectId: string, kind: AssetKind, assetId: string) {
    const scope = 'project', lock = { mode: 'pessimistic_write' as const };
    if (kind === 'model') {
      const asset = await manager.findOne(Model, { where: { id: assetId, projectId, scope }, lock });
      if (!asset || asset.fileDetails?.deleting) throw notFound();
      return asset;
    }
    const asset = await manager.findOne(Resource, { where: { id: assetId, projectId, scope, status: 1 }, lock });
    if (!asset) throw notFound();
    return asset;
  }

  private async assertRemovable(manager: EntityManager, project: Project, asset: Model | Resource) {
    await assertAssetRemovable(manager, asset, project);
    const metadata = asset instanceof Model ? asset.fileDetails : asset.metadata;
    if (metadata?.cleanupLegacyProtected) {
      throw cliError(409, 'ASSET_LEGACY_PROTECTED', '历史发布引用尚在保护期内，请核对相应快照或分享');
    }
    if (await isAssetUsedInOtherDrafts(manager, project.id, assetReference(asset))) {
      throw cliError(409, 'ASSET_IN_USE_OTHER_PROJECT', '资源正在其他工程草稿中使用，请先移除引用并保存');
    }
  }

  private baseline(asset: Model | Resource) {
    const target = assetReference(asset);
    const model = asset instanceof Model;
    return projectRequestHash({
      id: asset.id, name: assetName(asset), size: Number(asset.fileSize), type: model ? asset.fileType : asset.resourceType,
      reference: model ? asset.fileDetails?.reference : asset.metadata?.reference,
      urls: [...target.urls].sort(),
    });
  }
}
