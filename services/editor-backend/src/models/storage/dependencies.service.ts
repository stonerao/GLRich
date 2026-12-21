import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, type EntityManager } from 'typeorm';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { createHash } from 'node:crypto';
import { Model } from '../entities/model.entity';
import { ModelAccessService, type ModelPrincipal } from '../access.service';
import { CosModelStorage } from './cos.service';
import { AssetCleanupService } from '../../asset-cleanup/service';
import { requestAssetCleanup } from '../../asset-cleanup/state';
import { lockAssetProject } from '../../asset-cleanup/project-quota';
import { assertAssetRemovable } from '../../asset-cleanup/references';
import { localModelFilePath, validModelFilename } from './local';
import type { ModelDependency, ModelVersion, ModelVersionFile } from './types';

type ModelTarget = {
  modelId: string;
  filename?: string;
  version?: string;
  sha256?: string;
};
type DependencyContext = { userId: string; manager?: EntityManager };

export function modelFileHash(bytes: Buffer) {
  return createHash('sha256').update(bytes).digest('hex');
}

export function modelFileContentType(filename: string) {
  const extension = path.extname(filename).toLowerCase();
  const types: Record<string, string> = {
    '.glb': 'model/gltf-binary',
    '.gltf': 'model/gltf+json',
    '.json': 'application/json',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
  };
  return types[extension] || 'application/octet-stream';
}

@Injectable()
export class ModelDependenciesService {
  constructor(
    @InjectRepository(Model) private readonly repository: Repository<Model>,
    private readonly access: ModelAccessService,
    private readonly storage: CosModelStorage,
    private readonly cleanup: AssetCleanupService,
  ) {}

  async findModel(
    id: string,
    manager?: EntityManager,
    { includeDeleting = false, lock = false, verifyPublicCatalog = false } = {},
  ) {
    if (!/^[a-zA-Z0-9_-]+$/.test(id))
      throw new BadRequestException('模型 ID 无效');
    const repository = manager?.getRepository(Model) || this.repository;
    const row = await repository.findOne({
      where: { id },
      ...(lock ? { lock: { mode: 'pessimistic_write' as const } } : {}),
    });
    if (row) {
      if (row.fileDetails?.deleting && !includeDeleting)
        throw new NotFoundException('模型已删除');
      if (verifyPublicCatalog && this.storage.enabled && row.scope === 'public' &&
          await this.storage.publicDeleted(id))
        throw new NotFoundException('公共模型已删除');
      if (
        this.storage.enabled &&
        row.scope === 'public' &&
        !row.fileDetails?.reference &&
        !row.fileDetails?.deleting
      ) {
        const catalog = await this.storage.publicModel(id);
        if (catalog)
          return {
            ...catalog,
            fileDetails: {
              ...catalog.fileDetails,
              releasePins: row.fileDetails?.releasePins || [],
              deleting: false,
            },
          };
      }
      return row;
    }
    const model = this.storage.enabled
      ? await this.storage.publicModel(id)
      : null;
    if (!model) throw new NotFoundException('模型未登记，需先迁移模型目录');
    return model;
  }

  private async bytes(model: Model, filename: string) {
    validModelFilename(filename);
    if (model.fileDetails?.storage?.provider === 'cos') {
      if (!this.storage.enabled)
        throw new NotFoundException('模型 COS 存储未启用');
      return this.storage.readObjectBytes(
        this.storage.objectKey(model, filename),
      );
    }
    try {
      return await fs.readFile(localModelFilePath(model, filename));
    } catch (error: unknown) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT')
        throw new NotFoundException('模型文件不存在');
      throw error;
    }
  }

  private filenameFromPath(modelId: string, url: string) {
    const match = new RegExp(
      `^/models/${modelId}/(?:versions/[^/]+/)?(.+)$`,
    ).exec(url);
    return match ? validModelFilename(decodeURI(match[1])) : null;
  }

  private async captureVersion(model: Model): Promise<ModelVersion> {
    const names = new Set<string>();
    const thumbnails = new Set<string>();
    for (const value of [
      ...(model.modelFiles || []),
      ...(model.thumbnails || []),
    ]) {
      const name = this.filenameFromPath(model.id, value);
      if (name) names.add(name);
    }
    for (const value of model.thumbnails || []) {
      const name = this.filenameFromPath(model.id, value);
      if (name) thumbnails.add(name);
    }
    if (model.fileDetails?.storage?.provider === 'cos') {
      const prefix = this.storage.objectKey(model, '');
      for (const key of await this.storage.keys(prefix))
        names.add(validModelFilename(key.slice(prefix.length)));
    } else {
      const root = path.dirname(localModelFilePath(model, '_'));
      const entries = await fs.readdir(root, { recursive: true, withFileTypes: true }).catch((error: NodeJS.ErrnoException) => {
        if (error.code === 'ENOENT') throw new NotFoundException('模型文件不存在');
        throw error;
      });
      for (const entry of entries)
        if (entry.isFile()) {
          const relative = path
            .relative(root, path.join(entry.parentPath, entry.name))
            .replace(/\\/g, '/');
          if (!relative.split('/').some((part) => part.startsWith('.pending-')))
            names.add(validModelFilename(relative));
        }
    }
    if (!names.size) throw new NotFoundException('模型没有可固定的文件');
    const files = Object.create(null) as Record<string, ModelVersionFile>;
    for (const filename of [...names].sort()) {
      const bytes = await this.bytes(model, filename);
      files[filename] = {
        sha256: modelFileHash(bytes),
        size: bytes.length,
        contentType: modelFileContentType(filename),
        role: thumbnails.has(filename) ? 'thumbnail' : 'file',
      };
    }
    return {
      version: `legacy-${modelFileHash(Buffer.from(JSON.stringify(files)))}`,
      files,
    };
  }

  async previewFixedModel(model: Model) {
    if (model.fileDetails?.reference) return model;
    const reference = await this.captureVersion(model);
    return { ...model, fileDetails: { ...model.fileDetails, reference } };
  }

  async ensureStored(model: Model, context: DependencyContext) {
    const repository = context.manager?.getRepository(Model) || this.repository;
    let row = await repository.findOne({ where: { id: model.id } });
    if (!row) {
      const snapshot = {
        ...model,
        createdAt: new Date(model.createdAt),
        updatedAt: new Date(model.updatedAt),
        fileDetails: {
          ...(model.fileDetails || {}),
          releasePins: [],
          deleting: false,
        },
      };
      try {
        await repository.insert(snapshot);
      } catch (error: unknown) {
        if (!(await repository.findOne({ where: { id: model.id } })))
          throw error;
      }
      row = await repository.findOneOrFail({ where: { id: model.id } });
    }
    if (row.fileDetails?.deleting) throw new NotFoundException('模型已删除');
    if (row.fileDetails?.reference) return row;
    const source = model.fileDetails?.storage?.provider === 'cos' ? model : row;
    const version = await this.captureVersion(source);
    const persist = async (manager: EntityManager) => {
      const repo = manager.getRepository(Model);
      const locked = await repo.findOne({
        where: { id: row!.id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!locked || locked.fileDetails?.deleting)
        throw new NotFoundException('模型已删除');
      if (!locked.fileDetails?.reference) {
        locked.modelFiles = source.modelFiles;
        locked.thumbnails = source.thumbnails;
        locked.fileDetails = {
          ...source.fileDetails,
          reference: version,
          releasePins: locked.fileDetails?.releasePins || [],
          deleting: false,
        };
        await repo.save(locked);
      }
      return locked;
    };
    return context.manager
      ? persist(context.manager)
      : this.repository.manager.transaction(persist);
  }

  private reference(model: Model, filename: string): ModelDependency {
    const version = model.fileDetails?.reference as ModelVersion | undefined;
    const file =
      version && Object.hasOwn(version.files, filename)
        ? version.files[filename]
        : undefined;
    if (!version || !file)
      throw new NotFoundException('文件不在模型固定清单内');
    return {
      kind: 'model',
      modelId: model.id,
      filename,
      version: version.version,
      sha256: file.sha256,
      role: file.role,
    };
  }

  private assertReference(
    actual: ModelDependency,
    expected: Partial<ModelDependency>,
  ) {
    if (
      (expected.version && expected.version !== actual.version) ||
      (expected.sha256 && expected.sha256 !== actual.sha256) ||
      (expected.role && expected.role !== actual.role)
    )
      throw new ConflictException('模型版本或 hash 不匹配');
  }

  targetFromUrl(value: string): ModelTarget | null {
    if (
      !value.startsWith('/models/') &&
      !value.startsWith('http://glrich-runtime.local/models/')
    )
      return null;
    const parsed = new URL(value, 'http://glrich-runtime.local');
    if (parsed.origin !== 'http://glrich-runtime.local') return null;
    let pathname: string;
    try {
      pathname = decodeURI(parsed.pathname);
    } catch {
      throw new BadRequestException('模型 URL 编码无效');
    }
    const match = /^\/models\/([^/]+)\/(?:versions\/([^/]+)\/)?(.+)$/.exec(
      pathname,
    );
    if (!match) throw new BadRequestException('模型 URL 无效');
    return {
      modelId: match[1],
      version: match[2],
      filename: validModelFilename(match[3]),
    };
  }

  async collectDependency(
    input: string | ModelTarget,
    context: DependencyContext,
  ): Promise<ModelDependency | null> {
    const target =
      typeof input === 'string' ? this.targetFromUrl(input) : input;
    if (!target) return null;
    const model = await this.findModel(target.modelId, context.manager);
    const fixed = model.fileDetails?.reference as ModelVersion | undefined;
    const fixedFilename = target.filename || Object.keys(fixed?.files || {}).find((name) => /\.(glb|gltf|fbx)$/i.test(name)) || Object.keys(fixed?.files || {})[0];
    await this.access.assertAssetRead(
      { id: context.userId },
      model.scope,
      model.projectId,
      fixed ? this.reference(model, fixedFilename) : null,
      model.fileDetails?.releasePins || [], context.manager,
    );
    const stored = await this.ensureStored(model, context);
    const version = stored.fileDetails.reference as ModelVersion;
    const filename =
      target.filename ||
      Object.keys(version.files).find((name) =>
        /\.(glb|gltf|fbx)$/i.test(name),
      ) ||
      Object.keys(version.files)[0];
    const reference = this.reference(stored, filename);
    this.assertReference(reference, target);
    return reference;
  }

  async collectModelDependencies(modelId: string, context: DependencyContext) {
    await this.collectDependency({ modelId }, context);
    const model = await this.findModel(modelId, context.manager);
    const version = model.fileDetails.reference as ModelVersion;
    return Object.keys(version.files)
      .sort()
      .map((filename) => this.reference(model, filename));
  }

  async pinDependency(
    manager: EntityManager,
    reference: ModelDependency,
    releaseId: string,
    userId: string,
    verifiedAssets?: Set<string>,
  ) {
    const repo = manager.getRepository(Model);
    const model = await repo.findOne({
      where: { id: reference.modelId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!model || model.fileDetails?.deleting)
      throw new NotFoundException('模型不存在');
    await this.access.assertAssetRead({ id: userId }, model.scope, model.projectId,
      reference, model.fileDetails?.releasePins || [], manager);
    const verificationKey = JSON.stringify([userId, reference, model.fileDetails?.reference, model.fileDetails?.storage]);
    if (!verifiedAssets?.has(verificationKey)) {
      await this.readAuthorizedBytes(model, reference);
      verifiedAssets?.add(verificationKey);
    }
    model.fileDetails = {
      ...model.fileDetails,
      releasePins: [
        ...new Set([
          ...((model.fileDetails.releasePins as string[]) || []),
          releaseId,
        ]),
      ],
    };
    await repo.save(model);
    return reference;
  }

  async readAuthorizedBytes(model: Model, reference: ModelDependency) {
    if (model.id !== reference.modelId || model.fileDetails?.deleting)
      throw new NotFoundException('模型不存在');
    const actual = this.reference(model, reference.filename);
    this.assertReference(actual, reference);
    const data = await this.bytes(model, reference.filename);
    if (modelFileHash(data) !== reference.sha256)
      throw new ConflictException('模型内容与固定 hash 不一致');
    return {
      data,
      contentType: (model.fileDetails.reference as ModelVersion).files[
        reference.filename
      ].contentType,
      fileName: reference.filename,
      reference: actual,
    };
  }

  resolveAuthorizedLocation(
    model: Model,
    reference: ModelDependency,
    method: 'GET' | 'HEAD' = 'GET',
  ) {
    if (model.id !== reference.modelId || model.fileDetails?.deleting)
      throw new NotFoundException('模型不存在');
    this.assertReference(this.reference(model, reference.filename), reference);
    validModelFilename(reference.filename);
    const file = (model.fileDetails.reference as ModelVersion).files[
      reference.filename
    ];
    if (model.fileDetails?.storage?.provider === 'cos') {
      if (!this.storage.enabled)
        throw new NotFoundException('模型 COS 存储未启用');
      return {
        signedUrl: this.storage.signedUrl(
          this.storage.objectKey(model, reference.filename),
          method,
        ),
        contentType: file.contentType,
      };
    }
    return {
      localPath: localModelFilePath(model, reference.filename),
      contentType: file.contentType,
    };
  }

  async readBytes(reference: ModelDependency, principal?: ModelPrincipal) {
    const model = await this.findModel(reference.modelId);
    await this.access.assertAssetRead(principal, model.scope, model.projectId,
      reference, model.fileDetails?.releasePins || []);
    return this.readAuthorizedBytes(model, reference);
  }

  async resolveExportBytes(url: string, context: DependencyContext) {
    const reference = await this.collectDependency(url, context);
    return reference ? this.readBytes(reference, { id: context.userId }) : null;
  }

  async resolveExportSource(url: string, context: DependencyContext) {
    const reference = await this.collectDependency(url, context);
    if (!reference) return null;
    const model = await this.findModel(reference.modelId);
    return {
      ...this.resolveAuthorizedLocation(model, reference),
      fileName: path.basename(reference.filename),
      sha256: reference.sha256,
    };
  }

  async deleteModel(id: string, principal?: ModelPrincipal) {
    if (!principal) throw new UnauthorizedException('请先登录');
    const existing = await this.findModel(id, undefined, { includeDeleting: true });
    await this.access.assertWrite(
      principal,
      existing.scope,
      existing.projectId,
    );
    if (!existing.fileDetails?.deleting)
      await this.ensureStored(existing, { userId: principal.id });
    await this.repository.manager.transaction('READ COMMITTED', async (manager) => {
      const project = existing.scope === 'project' ? await lockAssetProject(manager, existing.projectId) : null;
      const repo = manager.getRepository(Model);
      const row = await repo.findOne({
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!row) throw new NotFoundException('模型不存在');
      await this.access.assertWrite(
        principal,
        row.scope,
        row.projectId,
        manager,
      );
      await assertAssetRemovable(manager, row, project);
      requestAssetCleanup(row);
      await repo.save(row);
    });
    await this.cleanup.cleanup('model', id);
    // 删除墓碑留在 DB，禁止旧 COS catalog 或并发读取将已删除模型复活。
  }

  async renameModel(id: string, name: string, principal?: ModelPrincipal) {
    if (!principal) throw new UnauthorizedException('请先登录');
    const existing = await this.findModel(id);
    await this.access.assertWrite(
      principal,
      existing.scope,
      existing.projectId,
    );
    await this.ensureStored(existing, { userId: principal.id });
    return this.repository.manager.transaction(async (manager) => {
      const repo = manager.getRepository(Model);
      const model = await repo.findOne({
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!model || model.fileDetails?.deleting)
        throw new NotFoundException('模型不存在');
      await this.access.assertWrite(principal, model.scope, model.projectId);
      return this.renameLockedModel(manager, model, name);
    });
  }

  async renameLockedModel(manager: EntityManager, model: Model, name: string) {
    model.name = name;
    model.updatedAt = new Date();
    const saved = await manager.getRepository(Model).save(model);
    if (this.storage.enabled && saved.scope === 'public') await this.storage.publish(saved);
    return saved;
  }
}
