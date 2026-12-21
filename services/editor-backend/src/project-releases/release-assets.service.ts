import { BadRequestException, Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { ResourcesService } from '../resources/resources.service';
import type { ResourceReference } from '../resources/storage/types';
import type { ProjectPage } from '../project-pages/entities/project-page.entity';
import { ModelsService } from '../models/models.service';
import type { ModelDependency } from '../models/storage/types';

type AssetDependency = ResourceReference | ModelDependency;

@Injectable()
export class ReleaseAssetsService {
  constructor(private readonly resources: ResourcesService, private readonly models: ModelsService) {}

  async pinSnapshot(
    manager: EntityManager,
    config: Record<string, any> | null,
    pages: ProjectPage[],
    releaseId: string,
    userId: string,
    verifiedAssets?: Set<string>,
  ): Promise<AssetDependency[]> {
    const dependencies = new Map<string, AssetDependency>();
    const closedModels = new Set<string>();
    const context = { userId, manager };
    const remember = (reference: ResourceReference | null) => {
      if (reference) dependencies.set(`resource:${reference.resourceId}:${reference.version}:${reference.role}`, reference);
    };
    const rememberModel = async (reference: ModelDependency | null) => {
      if (!reference || closedModels.has(reference.modelId)) return;
      closedModels.add(reference.modelId);
      const files = await this.models.collectModelDependencies(reference.modelId, context);
      for (const file of files) {
        dependencies.set(`model:${file.modelId}:${file.version}:${file.filename}`, file);
      }
    };
    const visit = async (value: unknown, key = ''): Promise<void> => {
      if (typeof value === 'string') {
        if (key === 'contentJson') {
          if (!value.trim()) return;
          let content: unknown;
          try { content = JSON.parse(value); } catch {
            throw new BadRequestException('页面内容无法解析，不能冻结资源依赖');
          }
          await visit(content);
        } else if (key === 'fontId' && value) {
          remember(await this.resources.collectDependency({ resourceId: value }, context));
        } else {
          remember(await this.resources.collectDependency(value, context));
          await rememberModel(await this.models.collectDependency(value, context));
        }
        return;
      }
      if (Array.isArray(value)) {
        for (const item of value) await visit(item);
        return;
      }
      if (!value || typeof value !== 'object') return;
      const object = value as Record<string, unknown>;
      if (typeof object.resourceId === 'string') {
        remember(await this.resources.collectDependency({
          resourceId: object.resourceId,
          version: typeof object.version === 'string' ? object.version : undefined,
          sha256: typeof object.sha256 === 'string' ? object.sha256 : undefined,
          role: object.role === 'thumbnail' ? 'thumbnail' : 'file',
        }, context));
      }
      if (key !== 'dataModelConfig' && key !== 'inactiveDataModelConfig' && typeof object.modelId === 'string') {
        await rememberModel(await this.models.collectDependency({
          modelId: object.modelId,
          filename: typeof object.filename === 'string' ? object.filename : undefined,
          version: typeof object.version === 'string' ? object.version : undefined,
          sha256: typeof object.sha256 === 'string' ? object.sha256 : undefined,
        }, context));
      }
      for (const [childKey, child] of Object.entries(object)) {
        if (childKey !== 'assetDependencies') await visit(child, childKey);
      }
    };
    await visit(config);
    for (const page of pages) await visit(page.contentJson, 'contentJson');
    // 统一加锁顺序，避免不同项目按相反的依赖顺序发布时互相等待。
    const identity = (reference: AssetDependency) => reference.kind === 'resource'
      ? `resource:${reference.resourceId}:${reference.role}`
      : `model:${reference.modelId}:${reference.filename}`;
    const references = [...dependencies.values()].sort((left, right) => identity(left).localeCompare(identity(right)));
    for (const reference of references) {
      if (reference.kind === 'resource') await this.resources.pinDependency(manager, reference, releaseId, userId, verifiedAssets);
      else await this.models.pinDependency(manager, reference, releaseId, userId, verifiedAssets);
    }
    return references;
  }
}
