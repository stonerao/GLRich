import { BadRequestException, Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import type { ProjectPage } from '../project-pages/entities/project-page.entity';
import { ReleaseAssetsService } from '../project-releases/release-assets.service';
import { ModelsService } from '../models/models.service';
import { ResourcesService } from '../resources/resources.service';
import { assertTemplateAssetGraph, type TemplateAsset } from './scene-copy';

@Injectable()
export class TemplateAssetsService {
  constructor(
    private readonly assets: ReleaseAssetsService,
    private readonly resources: ResourcesService,
    private readonly models: ModelsService,
  ) {}

  async pinFixed(
    manager: EntityManager,
    config: Record<string, any>,
    pages: ProjectPage[],
    frozen: unknown,
    releaseId: string,
    userId: string,
    verifiedAssets?: Set<string>,
  ): Promise<TemplateAsset[]> {
    const actual = await this.assets.pinSnapshot(manager, config, pages, releaseId, userId, verifiedAssets);
    assertTemplateAssetGraph(actual, frozen);
    return actual;
  }

  async versionSnapshot(value: any, manager: EntityManager, userId: string, frozen: unknown, cache = new Map<string, Promise<string>>()): Promise<any> {
    const context = { manager, userId };
    const versionUrl = async (url: string): Promise<string> => {
      if (!/^(https?:\/\/|\/)/.test(url)) return url;
      const parsed = new URL(url, 'http://glrich-runtime.local');
      if ([...parsed.searchParams.keys()].some((key) => /^(accessToken|q-signature|x-amz-signature|x-oss-signature|x-cos-security-token|signature)$/i.test(key)))
        throw new BadRequestException('模板包含临时资源访问地址，请保存稳定版本地址后重新发布');
      const resource = await this.resources.collectDependency(url, context);
      if (resource) {
        assertTemplateAssetGraph([resource], frozen);
        return this.resources.versionUrl(resource.resourceId, resource.version, resource.role);
      }
      const model = await this.models.collectDependency(url, context);
      if (model) {
        assertTemplateAssetGraph([model], frozen);
        return `/models/${encodeURIComponent(model.modelId)}/versions/${encodeURIComponent(model.version)}/${model.filename.split('/').map(encodeURIComponent).join('/')}`;
      }
      return url;
    };
    const visit = async (item: any, key = ''): Promise<any> => {
      if (typeof item === 'string') {
        if (key === 'contentJson') {
          try { return JSON.stringify(await visit(JSON.parse(item))); }
          catch (error) {
            if (error instanceof SyntaxError) throw new BadRequestException('模板页面快照无法解析');
            throw error;
          }
        }
        // 文本跳转的协议前缀由组件与 link 拼接，不是完整资源地址。
        if (key === 'linkHead') return item;
        if (!cache.has(item)) cache.set(item, versionUrl(item));
        return cache.get(item);
      }
      if (Array.isArray(item)) return Promise.all(item.map((child) => visit(child)));
      if (!item || typeof item !== 'object') return item;
      const result: Record<string, any> = {};
      for (const [childKey, child] of Object.entries(item)) {
        result[childKey] = childKey === 'assetDependencies' ? structuredClone(child) : await visit(child, childKey);
      }
      if (typeof result.resourceId === 'string') {
        const reference = await this.resources.collectDependency({ ...result, resourceId: result.resourceId }, context);
        if (reference) {
          assertTemplateAssetGraph([reference], frozen);
          if (Object.hasOwn(result, 'version')) result.version = reference.version;
        }
      }
      if (key !== 'dataModelConfig' && key !== 'inactiveDataModelConfig' && typeof result.modelId === 'string') {
        const reference = await this.models.collectDependency({ ...result, modelId: result.modelId }, context);
        if (reference) {
          assertTemplateAssetGraph([reference], frozen);
          if (Object.hasOwn(result, 'version')) result.version = reference.version;
        }
      }
      return result;
    };
    return visit(value);
  }
}
