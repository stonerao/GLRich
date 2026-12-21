import { HttpException, Injectable } from '@nestjs/common';
import type { cliProjectImportSchema } from '@w3d/contracts/schemas';
import { createHash } from 'node:crypto';
import type { EntityManager } from 'typeorm';
import type { z } from 'zod';
import { ApiCompatProjectService } from '../api-compat/services/api-compat-project.service';
import { DataModelService } from '../data-model/service';
import { Model } from '../models/entities/model.entity';
import { ModelDependenciesService } from '../models/storage/dependencies.service';
import { ProjectRelease } from '../project-releases/entities/project-release.entity';
import { Resource } from '../resources/entities/resource.entity';
import { ResourcesService } from '../resources/resources.service';
import { CliCredentials } from './credentials';
import { CliDataAccess } from './data-access';
import { pages } from './draft-target';
import type { CliCredential } from './entities';
import { importFields, importRecord, loadImportDocument } from './import-document';
import { CliOperations } from './operations';
import { CliProjectAccess, requireCliScope } from './project-access';
import { cliError } from './protocol';

@Injectable()
export class CliImports {
  constructor(
    private readonly operations: CliOperations,
    private readonly credentials: CliCredentials,
    private readonly access: CliProjectAccess,
    private readonly compat: ApiCompatProjectService,
    private readonly models: ModelDependenciesService,
    private readonly resources: ResourcesService,
    private readonly dataModels: DataModelService,
    private readonly dataAccess: CliDataAccess,
  ) {}

  import(principal: CliCredential, input: z.infer<typeof cliProjectImportSchema>, file?: Express.Multer.File) {
    if (!file?.buffer.length) throw cliError(400, 'INVALID_ARGUMENT', '请上传工程文件');
    const sha256 = createHash('sha256').update(file.buffer).digest('hex');
    if (sha256 !== input.sha256) throw cliError(400, 'IMPORT_DIGEST_MISMATCH', '上传文件的 SHA-256 与请求不一致');

    return this.operations.runLifecycle(principal, 'project.import', input.operationId, input, async (key, manager) => {
      const { document, pageDocuments } = await loadImportDocument(file.buffer);
      await this.checkReferences(key, manager, document, pageDocuments);
      const project = await this.compat.createImportedProject(key.userId, document, input.projectType, manager, true);
      const home = pages(project).find((page) => Number(page.isHome) === 1);
      return {
        status: 'succeeded', action: 'project.import', operationId: input.operationId,
        projectId: project.id, projectType: project.projectType, draftRevision: project.draftRevision, sha256,
        ...(home ? { pageUid: home.pageUid } : {}),
      };
    });
  }

  async checkReferences(
    key: CliCredential, manager: EntityManager, document: Record<string, unknown>, pageDocuments: Record<string, unknown>[],
    use: 'import' | 'copy' | 'library' = 'import',
  ) {
    const { code, label } = {
      'copy': { code: 'COPY_REFERENCE_UNAVAILABLE', label: '复制来源' },
      'import': { code: 'IMPORT_REFERENCE_UNAVAILABLE', label: '导入文件' },
      'library': { code: 'LIBRARY_REFERENCE_UNAVAILABLE', label: '发布组件' },
    }[use];
    const missing = () => cliError(409, code, label + '引用了不存在、版本不匹配或未授权的项目、资源或数据模型');
    const lock = manager.queryRunner?.isTransactionActive === true;
    const config = importRecord(importRecord(document.project)?.config) ?? {};
    const projectPages = document.pages ?? config.pages;
    const candidates = [{ ...config, pages: projectPages }, ...pageDocuments];
    const projectTypes = new Map<string, string>();
    const seen = new Set<string>();
    const context = { userId: key.userId, manager };

    const checkSourceProject = async (id: string) => {
      const cached = projectTypes.get(id);
      if (cached !== undefined) return cached;
      try {
        const project = await this.access.require(key, id, 'project:read', manager, lock);
        projectTypes.set(id, project.projectType);
        return project.projectType;
      } catch (error) {
        if (error instanceof HttpException && [403, 404].includes(error.getStatus())) throw missing();
        throw error;
      }
    };

    const checkModel = async (target: NonNullable<ReturnType<ModelDependenciesService['targetFromUrl']>>) => {
      requireCliScope(key, 'asset:read');
      let model = await manager.findOneBy(Model, { id: target.modelId });
      if (!model || model.scope === 'public') {
        try {
          model = await this.models.findModel(target.modelId, manager, { lock, verifyPublicCatalog: true });
          if (model.scope !== 'public') throw missing();
          if (target.version) model = lock ? await this.models.ensureStored(model, context) : await this.models.previewFixedModel(model);
        } catch (error) {
          if (error instanceof HttpException && error.getStatus() < 500) throw missing();
          throw error;
        }
      } else {
        await checkSourceProject(model.projectId);
        model = await manager.findOneBy(Model, { id: target.modelId, projectId: model.projectId, scope: 'project' });
      }
      if (!model || model.fileDetails?.deleting) throw missing();
      const reference = model.fileDetails?.reference;
      if (target.version && target.version !== reference?.version) throw missing();
      if (reference && target.filename && !Object.hasOwn(reference.files, target.filename)) throw missing();
    };

    const checkResource = async (target: NonNullable<Awaited<ReturnType<ResourcesService['targetFromUrl']>>>) => {
      requireCliScope(key, 'asset:read');
      let resource = await manager.findOneBy(Resource, { id: target.resourceId });
      if (lock && resource?.scope === 'public') resource = await manager.findOne(Resource, {
        where: { id: target.resourceId, scope: 'public' }, lock: { mode: 'pessimistic_read' },
      });
      if (!resource || resource.status === 0) throw missing();
      if (resource.scope !== 'public') await checkSourceProject(resource.projectId);
      try {
        await this.resources.collectDependency(target, context);
      } catch (error) {
        if (error instanceof HttpException && error.getStatus() < 500) throw missing();
        throw error;
      }
    };

    for (const value of candidates) {
      for (const entry of importFields(value)) {
        if (entry.name === 'contentJson') continue;
        const object = importRecord(entry.value);
        if (entry.name === 'projectSource' && typeof object?.projectId === 'string') {
          if (await checkSourceProject(object.projectId) !== '3d') throw missing();
          if (typeof object.releaseId === 'string' && object.releaseId &&
              !await manager.existsBy(ProjectRelease, { id: object.releaseId, projectId: object.projectId })) throw missing();
        }
        if (entry.name === 'dataModelConfig' && typeof object?.modelId === 'string' && !seen.has('data:' + object.modelId)) {
          requireCliScope(key, 'data:read');
          try {
            const model = await this.dataModels.entity(object.modelId, { id: key.userId }, lock ? manager : undefined);
            if (use === 'library' && model.status !== 1) throw missing();
          } catch (error) {
            if (error instanceof HttpException && error.getStatus() < 500) throw missing();
            throw error;
          }
          seen.add('data:' + object.modelId);
        }
        if (object?.mode === 'data-access' && typeof object.accessId === 'string') {
          const reference = JSON.stringify([object.accessId, object.accessCode]);
          if (!seen.has(reference)) {
            requireCliScope(key, 'data:read');
            try {
              const access = await this.dataAccess.require(key, key.userId, object.accessId, lock ? manager : undefined);
              if (access.accessCode !== object.accessCode) throw missing();
            } catch (error) {
              if (error instanceof HttpException && error.getStatus() < 500) throw missing();
              throw error;
            }
            seen.add(reference);
          }
        }
        if (typeof object?.resourceId === 'string') {
          const address = JSON.stringify([object.resourceId, object.version, object.sha256, object.role]);
          if (!seen.has(address)) {
            await checkResource({
              resourceId: object.resourceId, version: typeof object.version === 'string' ? object.version : undefined,
              sha256: typeof object.sha256 === 'string' ? object.sha256 : undefined,
              role: object.role === 'thumbnail' ? 'thumbnail' : 'file',
            });
            seen.add(address);
          }
        }
        if (typeof entry.value !== 'string' || seen.has(entry.value)) continue;
        const model = this.models.targetFromUrl(entry.value);
        if (model) await checkModel(model);
        const resource = entry.name === 'fontId' && entry.value
          ? { resourceId: entry.value }
          : await this.resources.targetFromUrl(entry.value, manager);
        if (resource) await checkResource(resource);
        if (model || resource) seen.add(entry.value);
      }
    }
  }
}
