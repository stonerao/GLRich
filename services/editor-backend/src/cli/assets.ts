import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { CliModelReference, CliResourceReference, CliSceneBackgroundResource, cliAssetKindSchema, cliAssetScopeSchema, cliModelUploadSchema } from '@w3d/contracts/schemas';
import type { EntityManager } from 'typeorm';
import type { z } from 'zod';
import { Model } from '../models/entities/model.entity';
import { ModelsService } from '../models/models.service';
import { ModelDependenciesService } from '../models/storage/dependencies.service';
import { stableId } from '../project-templates/builtin/materialize';
import type { ResourceResponseDto } from '../resources/dto/resource-response.dto';
import { Resource } from '../resources/entities/resource.entity';
import { ResourcesService } from '../resources/resources.service';
import { CliCredentials } from './credentials';
import type { CliCredential } from './entities';
import { CliProjectAccess, requireCliScope } from './project-access';
import { cliError } from './protocol';

export type BoundModel = {
  reference: CliModelReference;
  url: string;
  format: string;
};

export type SceneBackgroundType = 'image' | 'hdr';
export type PageMediaType = 'image' | 'video' | 'font';
export type BoundResource<T extends SceneBackgroundType | PageMediaType = SceneBackgroundType | PageMediaType> = { type: T; reference: CliResourceReference; url: string; fontFamily?: string };
export type BoundSceneBackground = BoundResource<SceneBackgroundType>;

export function fixedResourceKey(type: BoundResource['type'], { resourceId, version, sha256 }: CliResourceReference) {
  return [type, resourceId, version, sha256].join('/');
}

type AssetScope = z.infer<typeof cliAssetScopeSchema>;
type AssetKind = z.infer<typeof cliAssetKindSchema>;

function modelBinding(model: Model): BoundModel | undefined {
  const fixed = model.fileDetails?.reference;
  if (!fixed?.version) return;
  const entries = Object.entries(fixed.files).filter(([name, file]) =>
    file.role === 'file' && /\.(glb|gltf|fbx)$/i.test(name));
  if (entries.length !== 1) return;
  const [filename, file] = entries[0];
  const format = filename.slice(filename.lastIndexOf('.') + 1).toLowerCase();
  const path = filename.split('/').map(encodeURIComponent).join('/');
  return {
    reference: {
      id: model.id, version: fixed.version, sha256: file.sha256,
      ...(model.scope === 'public' ? { scope: 'public' as const } : {}),
    },
    url: '/models/' + encodeURIComponent(model.id) + '/versions/' + encodeURIComponent(fixed.version) + '/' + path,
    format,
  };
}

function modelSummary(model: Model) {
  const binding = modelBinding(model);
  return {
    id: model.id, type: 'model', scope: model.scope, name: model.name, fileSize: Number(model.fileSize), createdAt: model.createdAt,
    format: binding?.format ?? model.fileType, ...(binding ? { reference: binding.reference, fileUrl: binding.url } : {}),
  };
}

export function resourceSummary(resource: ResourceResponseDto) {
  const fixed = resource.metadata?.reference as { version?: string; sha256?: string; thumbnailSha256?: string } | undefined;
  const base = fixed?.version && '/w3d-api/resources/' + encodeURIComponent(resource.id) + '/versions/' + encodeURIComponent(fixed.version);
  return {
    id: resource.id, type: resource.resourceType, scope: resource.scope, name: resource.resourceName,
    originalFileName: resource.originalFileName, fileSize: Number(resource.fileSize),
    mimeType: resource.mimeType, createdAt: resource.createdAt,
    ...(base && fixed?.sha256 && {
      reference: { kind: 'resource' as const, resourceId: resource.id, version: fixed.version, sha256: fixed.sha256, role: 'file' as const },
      fileUrl: base + '/file',
      ...(fixed.thumbnailSha256 && { thumbnailUrl: base + '/thumbnail' }),
    }),
  };
}

function uploadId(key: CliCredential, operationId: string) {
  return stableId(`cli:model-upload:${key.familyId}:${operationId}`);
}

@Injectable()
export class CliAssets {
  constructor(
    private readonly access: CliProjectAccess,
    private readonly credentials: CliCredentials,
    private readonly models: ModelsService,
    private readonly modelDependencies: ModelDependenciesService,
    private readonly resources: ResourcesService,
  ) {}

  async list(key: CliCredential, projectId: string, query: { type: string; scope: AssetScope; keyword?: string; page: number; limit: number }) {
    await this.access.require(key, projectId, 'asset:read');
    const { type, scope, keyword, page, limit } = query;
    if (type === 'model') {
      const { data, total, totalPages } = await this.models.findAll({
        projectId, scope, keyword, page, pageSize: limit,
      });
      return { items: data.map(modelSummary), total, page, limit, pages: totalPages };
    }
    const records = await this.resources.listResources({
      projectId, scope, resourceType: type === 'resource' ? undefined : type,
    }, { id: key.userId });
    const term = keyword?.toLocaleLowerCase();
    const matches = term ? records.filter((item) =>
      [item.resourceName, item.originalFileName].some((name) => name?.toLocaleLowerCase().includes(term))) : records;
    return {
      items: matches.slice((page - 1) * limit, page * limit).map(resourceSummary),
      total: matches.length, page, limit, pages: Math.ceil(matches.length / limit),
    };
  }

  async get(key: CliCredential, projectId: string, assetId: string, { kind, scope }: { kind: AssetKind; scope: AssetScope }) {
    await this.access.require(key, projectId, 'asset:read');
    const isVisible = (asset: { scope: string; projectId: string }) =>
      (scope === 'all' || asset.scope === scope)
      && (asset.scope === 'public' || asset.scope === 'project' && asset.projectId === projectId);
    if (kind === 'resource') {
      try {
        const asset = await this.resources.getResourceById(assetId, { id: key.userId });
        if (isVisible(asset)) return resourceSummary(asset);
      } catch (error) {
        if (!(error instanceof ForbiddenException || error instanceof NotFoundException)) throw error;
      }
    } else {
      const asset = await this.models.findById(assetId, scope !== 'project');
      if (asset && isVisible(asset)) {
        if (asset.scope !== 'public') return modelSummary(asset);
        try {
          return modelSummary(await this.modelDependencies.previewFixedModel(asset));
        } catch (error) {
          if (error instanceof NotFoundException) return modelSummary(asset);
          throw error;
        }
      }
    }
    throw cliError(404, 'RESOURCE_NOT_FOUND', '指定范围内的资源不存在或不可见');
  }

  async resolveSceneBackground(
    key: CliCredential, projectId: string, type: SceneBackgroundType, reference: CliSceneBackgroundResource, manager: EntityManager,
  ): Promise<BoundSceneBackground> {
    return this.resolveFixedResource(key, projectId, type, reference, manager, 'SCENE_BACKGROUND_RESOURCE_TYPE');
  }

  async resolvePageMedia(
    key: CliCredential, projectId: string, type: PageMediaType, reference: CliResourceReference, manager: EntityManager,
  ): Promise<BoundResource<PageMediaType>> {
    return this.resolveFixedResource(key, projectId, type, reference, manager, 'PAGE_MEDIA_RESOURCE_TYPE');
  }

  private async resolveFixedResource<T extends BoundResource['type']>(
    key: CliCredential, projectId: string, type: T, reference: CliResourceReference, manager: EntityManager, typeError: string,
  ): Promise<BoundResource<T>> {
    await this.access.require(key, projectId, 'asset:read', manager);
    const resource = await manager.findOne(Resource, {
      where: { id: reference.resourceId, status: 1 },
      ...(manager.queryRunner?.isTransactionActive ? { lock: { mode: 'pessimistic_write' as const } } : {}),
    });
    if (!resource || resource.scope !== 'public' && (resource.scope !== 'project' || resource.projectId !== projectId)) {
      throw cliError(404, 'RESOURCE_NOT_FOUND', '指定范围内的资源不存在或不可见');
    }
    if (resource.resourceType !== type) {
      throw cliError(422, typeError, '用途与所选资源类型不匹配');
    }
    const fixed = resource.metadata?.reference;
    if (!fixed || fixed.version !== reference.version || fixed.sha256 !== reference.sha256) {
      throw cliError(409, 'ASSET_VERSION_CONFLICT', '资源版本或摘要已变化，请重新读取');
    }
    return {
      type, reference, url: this.resources.versionUrl(resource.id, fixed.version, 'file'),
      ...(type === 'font' ? { fontFamily: String(resource.metadata?.fontFamily || resource.resourceName) } : {}),
    };
  }

  async upload(
    key: CliCredential, projectId: string, input: z.infer<typeof cliModelUploadSchema>, file: Express.Multer.File,
  ) {
    const { operationId, name } = input;
    const model = await this.models.uploadModel({
      projectId, scope: 'project', name, clientUploadId: uploadId(key, operationId),
    }, file, undefined, undefined, { id: key.userId }, async (manager) => {
      const active = await this.credentials.lockActive(key, manager);
      await this.access.require(active, projectId, 'asset:write', manager, true);
    });
    return { status: 'complete', operationId, projectId, model: modelSummary(model) };
  }

  async uploadStatus(key: CliCredential, projectId: string, operationId: string) {
    await this.access.require(key, projectId, 'asset:read');
    const { status, model } = await this.models.uploadResult({ id: key.userId }, uploadId(key, operationId), projectId);
    return {
      status: status === 'complete' && !model ? 'removed' : status,
      operationId, projectId, model: model ? modelSummary(model) : null,
    };
  }

  // 项目资源与草稿共用工程锁，公共模型在提交时使用模型行锁。
  async resolveModel(key: CliCredential, projectId: string, reference: CliModelReference, manager: EntityManager) {
    requireCliScope(key, 'asset:read');
    if (reference.scope === 'public') {
      try {
        const committing = manager.queryRunner?.isTransactionActive === true;
        const model = await this.modelDependencies.findModel(reference.id, manager, {
          lock: committing, verifyPublicCatalog: true,
        });
        if (model.scope === 'public') {
          const fixed = committing
            ? await this.modelDependencies.ensureStored(model, { userId: key.userId, manager })
            : await this.modelDependencies.previewFixedModel(model);
          if (fixed.scope === 'public') return this.matchModel(fixed, reference);
        }
      } catch (error) {
        if (!(error instanceof NotFoundException)) throw error;
      }
      throw cliError(404, 'RESOURCE_NOT_FOUND', '公共模型不存在或不可见');
    }
    const model = await manager.getRepository(Model).findOneBy({ id: reference.id, scope: 'project', projectId });
    if (!model || model.fileDetails?.deleting) {
      throw cliError(404, 'RESOURCE_NOT_FOUND', '项目模型不存在或不可见');
    }
    return this.matchModel(model, reference);
  }

  private matchModel(model: Model, reference: CliModelReference) {
    const bound = modelBinding(model);
    if (!bound || bound.reference.version !== reference.version || bound.reference.sha256 !== reference.sha256) {
      throw cliError(409, 'ASSET_VERSION_CONFLICT', '模型版本与预期不一致，或尚未固定版本');
    }
    return bound;
  }
}
