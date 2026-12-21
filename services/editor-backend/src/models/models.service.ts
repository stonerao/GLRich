import {
  Injectable,
  BadRequestException,
  InternalServerErrorException,
  NotFoundException,
  ConflictException,
  HttpException,
  Logger,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  Repository,
  Brackets,
  SelectQueryBuilder,
  type EntityManager,
} from 'typeorm';
import { Model } from './entities/model.entity';
import { QueryModelsDto } from './dto/query-models.dto';
import { UploadModelDto } from './dto/upload-model.dto';
import * as fs from 'fs';
import * as path from 'path';
import * as crypto from 'crypto';
import { getW3DRuntimePaths } from '../config/runtime-paths';
import { ModelAccessService, ModelPrincipal } from './access.service';
import { validateModelFile, thumbnailExtension } from './upload/files';
import { ModelUploadOperations } from './upload/operations.service';
import { CosModelStorage, ModelFile } from './storage/cos.service';
import { AssetCleanupService } from '../asset-cleanup/service';
import {
  ProjectAssetQuota,
  type ProjectAssetReservation,
} from '../asset-cleanup/project-quota';
import {
  ModelDependenciesService,
  modelFileHash,
} from './storage/dependencies.service';
import type { ModelDependency, ModelVersion } from './storage/types';

const PUBLIC_PROJECT_ID = '__public__';
type ModelScope = 'public' | 'project' | 'all';

@Injectable()
export class ModelsService {
  private readonly logger = new Logger(ModelsService.name);
  constructor(
    @InjectRepository(Model)
    private modelsRepository: Repository<Model>,
    private readonly access: ModelAccessService,
    private readonly uploads: ModelUploadOperations,
    private readonly storage: CosModelStorage,
    private readonly dependencies: ModelDependenciesService,
    private readonly cleanup: AssetCleanupService,
    private readonly quota: ProjectAssetQuota,
  ) {}

  async findAll(query: QueryModelsDto) {
    const {
      projectId,
      scope,
      path: modelPath,
      keyword,
      page = 1,
      pageSize = 20,
    } = query;
    const effectiveProjectId = String(projectId || '').trim();
    const normalizedScope = this.normalizeListScope(scope);
    if (
      (normalizedScope === 'project' || normalizedScope === 'all') &&
      !effectiveProjectId
    ) {
      throw new BadRequestException('projectId is required');
    }

    if (this.storage.enabled && normalizedScope !== 'project') {
      let models = await this.storage.publicModels();
      const controlled = new Map(
        (await this.modelsRepository.find({ where: { scope: 'public' } })).map(
          (row) => [row.id, row],
        ),
      );
      models = models
        .map((model) => {
          const stored = controlled.get(model.id);
          return stored?.fileDetails?.reference || stored?.fileDetails?.deleting
            ? stored
            : model;
        })
        .filter((model) => !model.fileDetails?.deleting);
      if (normalizedScope === 'all') {
        models = models.concat(
          await this.modelsRepository.find({
            where: { scope: 'project', projectId: effectiveProjectId },
          }),
        );
      }
      models = models.filter(
        (model) =>
          !model.fileDetails?.deleting &&
          (!modelPath || model.path.startsWith(modelPath)) &&
          (!keyword ||
            model.name.toLowerCase().includes(keyword.toLowerCase())),
      );
      models.sort(
        (a, b) =>
          new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
      );
      return {
        data: models.slice((page - 1) * pageSize, page * pageSize),
        total: models.length,
        page,
        pageSize,
        totalPages: Math.ceil(models.length / pageSize),
      };
    }

    const queryBuilder = this.modelsRepository.createQueryBuilder('model');
    this.applyScopeFilter(queryBuilder, effectiveProjectId, normalizedScope);
    queryBuilder.andWhere(
      "COALESCE(JSON_UNQUOTE(JSON_EXTRACT(model.fileDetails, '$.deleting')), 'false') <> 'true'",
    );

    if (modelPath) {
      queryBuilder.andWhere('model.path LIKE :path', { path: `${modelPath}%` });
    }

    if (keyword) {
      queryBuilder.andWhere('model.name LIKE :keyword', {
        keyword: `%${keyword}%`,
      });
    }

    const skip = (page - 1) * pageSize;
    const [data, total] = await queryBuilder
      .orderBy('model.updatedAt', 'DESC')
      .skip(skip)
      .take(pageSize)
      .getManyAndCount();

    const hydratedData = await Promise.all(
      data.map((item) => this.hydrateModelRecord(item)),
    );
    const totalPages = Math.ceil(total / pageSize);

    return {
      data: hydratedData,
      total,
      page,
      pageSize,
      totalPages,
    };
  }

  async findById(id: string, verifyPublicCatalog = false) {
    try {
      return this.hydrateModelRecord(await this.dependencies.findModel(id, undefined, { verifyPublicCatalog }));
    } catch (error: unknown) {
      if (error instanceof NotFoundException) return null;
      throw error;
    }
  }

  async create(model: Partial<Model>) {
    const newModel = this.modelsRepository.create(model);
    return this.modelsRepository.save(newModel);
  }

  async createMany(models: Partial<Model>[]) {
    const newModels = this.modelsRepository.create(models);
    return this.modelsRepository.save(newModels);
  }

  async uploadModel(
    uploadDto: UploadModelDto,
    file: Express.Multer.File,
    thumbnailFile?: Express.Multer.File,
    fileDetails?: Record<string, unknown>,
    principal?: ModelPrincipal,
    authorizeCommit?: (manager: EntityManager) => Promise<void>,
  ): Promise<Model> {
    const scope = this.normalizeUploadScope(uploadDto.scope);
    const rawProjectId = String(uploadDto.projectId || '').trim();
    const effectiveProjectId =
      scope === 'public' ? PUBLIC_PROJECT_ID : rawProjectId;
    if (!effectiveProjectId) {
      throw new BadRequestException('projectId is required');
    }
    if (principal)
      await this.access.assertWrite(principal, scope, effectiveProjectId);
    const fileExtension = validateModelFile(
      file,
      Boolean(uploadDto.clientUploadId),
    );
    const thumbnailSuffix = thumbnailExtension(thumbnailFile);
    const target = {
      scope,
      projectId: effectiveProjectId,
      name: uploadDto.name,
      path: uploadDto.path || '3D资源/用户上传',
    };
    const sha256 = crypto
      .createHash('sha256')
      .update(file.buffer)
      .digest('hex');
    const fingerprint = crypto
      .createHash('sha256')
      .update(JSON.stringify({ ...target, sha256 }))
      .digest('hex');
    const operation =
      uploadDto.clientUploadId && principal
        ? await this.uploads.reserve(
            principal.id,
            uploadDto.clientUploadId,
            fingerprint,
            target,
          )
        : null;
    if (operation?.status === 'complete') {
      const existing = await this.findById(operation.id);
      if (!existing)
        throw new ConflictException({
          code: 'MODEL_UPLOAD_REMOVED',
          message: '该次上传的模型已被删除，请重新导出',
        });
      return existing;
    }
    const modelId = operation?.id || crypto.randomBytes(16).toString('hex');
    const token =
      operation?.leaseToken || crypto.randomBytes(16).toString('hex');
    const uploadDir = path.join(
      getW3DRuntimePaths().runtimeRoot,
      'assets',
      'models',
      modelId,
      token,
    );
    const stagingDir = path.join(uploadDir, `.pending-${token}`);
    // Multer 按 Latin-1 读取浏览器的 UTF-8 文件名，仅无损还原这类字节。
    const filenameBytes = Buffer.from(file.originalname, 'latin1');
    const decodedFilename = filenameBytes.toString('utf8');
    const filename =
      /^[\u0000-\u00ff]*$/.test(file.originalname) &&
      Buffer.from(decodedFilename, 'utf8').equals(filenameBytes)
        ? decodedFilename
        : file.originalname;
    const originalFileName = path.basename(filename.replace(/\\/g, '/'));
    const mainFileName =
      fileExtension === '.glb' ? 'data.pack.glb' : originalFileName;
    const fileBase = `/models/${modelId}/versions/${token}`;
    const modelFiles = [`${fileBase}/${mainFileName}`];
    if (fileExtension === '.glb') modelFiles.push(`${fileBase}/index.json`);
    const thumbnailName = thumbnailSuffix
      ? `thumbnail${thumbnailSuffix}`
      : null;
    const thumbnails = thumbnailName ? [`${fileBase}/${thumbnailName}`] : [];
    const now = new Date();
    const model = this.modelsRepository.create({
      id: modelId,
      ...target,
      fileType: fileExtension === '.fbx' ? 'fbx' : 'gltf',
      fileSize: file.buffer.length,
      hasThumbnail: Boolean(thumbnailName),
      createdAt: now,
      updatedAt: now,
      modelFiles,
      thumbnails,
      fileDetails: {
        ...fileDetails,
        originalFileName,
        mimeType: file.mimetype,
        fileType: fileExtension === '.fbx' ? 'fbx' : 'gltf',
        fileSize: file.buffer.length,
        sha256,
        modelFiles,
        thumbnails,
        releasePins: [],
        deleting: false,
      },
    });
    let reservation: ProjectAssetReservation | undefined;
    let rejectedCosFiles: string[] = [];
    try {
      if (scope === 'project') reservation = await this.quota.reserve(effectiveProjectId, file.buffer.length);
      const files: ModelFile[] = [
        {
          name: mainFileName,
          body: file.buffer,
          contentType:
            fileExtension === '.glb'
              ? 'model/gltf-binary'
              : fileExtension === '.gltf'
                ? 'model/gltf+json'
                : 'application/octet-stream',
        },
      ];
      if (thumbnailName && thumbnailFile)
        files.push({
          name: thumbnailName,
          body: thumbnailFile.buffer,
          contentType: thumbnailSuffix === '.png' ? 'image/png' : 'image/jpeg',
        });
      if (fileExtension === '.glb') {
        files.push({
          name: 'index.json',
          contentType: 'application/json',
          body: Buffer.from(
            JSON.stringify({
              model_id: modelId,
              type: 'pidt',
              size: [0, 0, 0],
              postion: [0, 0, 0],
              fileSize: file.buffer.length,
              animations: [],
              links: null,
              order: null,
              crypto: '',
            }),
          ),
        });
      }
      const reference: ModelVersion = { version: token, files: {} };
      for (const entry of files)
        reference.files[entry.name] = {
          sha256: modelFileHash(entry.body),
          size: entry.body.length,
          contentType: entry.contentType,
          role: entry.name === thumbnailName ? 'thumbnail' : 'file',
        };
      model.fileDetails.reference = reference;
      if (this.storage.enabled) {
        await this.storage.upload(model, token, files);
        if (operation) {
          const registered = await this.uploads.commit(
            operation,
            async (manager) => {
              try {
                await authorizeCommit?.(manager);
              } catch (error) {
                rejectedCosFiles = files.map(({ name }) => name);
                throw error;
              }
              const saved = await this.cleanup.persistUpload(manager, model, reservation);
              if (saved) await this.storage.publish(model);
              return saved;
            },
          );
          if (!registered) throw new ConflictException('上传已过期或项目已删除，请重新上传');
        } else {
          const registered = await this.modelsRepository.manager.transaction(
            (manager) => this.cleanup.persistUpload(manager, model, reservation),
          );
          if (!registered) throw new ConflictException('上传已过期或项目已删除，请重新上传');
          await this.storage.publish(model);
        }
        return model;
      }
      model.fileDetails.storage = {
        provider: 'local',
        prefix: `models/${modelId}/${token}/`,
      };
      await fs.promises.mkdir(stagingDir, { recursive: true });
      for (const entry of files) {
        await fs.promises.writeFile(
          path.join(stagingDir, entry.name),
          entry.body,
        );
      }
      const moveFiles = async () => {
        for (const entry of await fs.promises.readdir(uploadDir, {
          withFileTypes: true,
        })) {
          if (
            entry.isDirectory() &&
            /^\.pending-[a-f0-9]{32}$/.test(entry.name) &&
            entry.name !== path.basename(stagingDir)
          )
            await fs.promises.rm(path.join(uploadDir, entry.name), {
              recursive: true,
              force: true,
            });
        }
        for (const filename of await fs.promises.readdir(stagingDir)) {
          await fs.promises.rename(
            path.join(stagingDir, filename),
            path.join(uploadDir, filename),
          );
        }
      };
      if (operation) {
        // 持有上传记录的行锁直到文件落盘与结果提交，过期请求不能覆盖接管者。
        const registered = await this.uploads.commit(
          operation,
          async (manager) => {
            await authorizeCommit?.(manager);
            await moveFiles();
            return this.cleanup.persistUpload(manager, model, reservation);
          },
        );
        if (!registered) throw new ConflictException('上传已过期或项目已删除，请重新上传');
      } else {
        await moveFiles();
        const registered = await this.modelsRepository.manager.transaction(
          (manager) => this.cleanup.persistUpload(manager, model, reservation),
        );
        if (!registered) throw new ConflictException('上传已过期或项目已删除，请重新上传');
      }
      return model;
    } catch (error: unknown) {
      if (operation) await this.uploads.fail(operation);
      // 授权拒绝发生在模型登记前，仅回收当前上传版本自己的对象。
      if (rejectedCosFiles.length) {
        const cleanup = await Promise.allSettled(rejectedCosFiles.map(async (name) =>
          this.storage.deleteObjectExact(this.storage.objectKey(model, name))));
        if (cleanup.some(({ status }) => status === 'rejected')) {
          this.logger.warn(`模型上传 ${modelId} 的未登记版本清理不完整`);
        }
      }
      if (error instanceof HttpException) throw error;
      throw new InternalServerErrorException('模型入库失败，请重试');
    } finally {
      if (reservation) await this.quota.release(reservation);
      if (!this.storage.enabled)
        await fs.promises.rm(stagingDir, { recursive: true, force: true });
    }
  }

  async assertModelWrite(principal: ModelPrincipal, id: string) {
    const model = await this.findById(id);
    if (!model) throw new NotFoundException('模型不存在');
    await this.access.assertWrite(principal, model.scope, model.projectId);
  }

  async uploadResult(principal: ModelPrincipal, clientUploadId: string, projectId?: string) {
    const operation = await this.uploads.find(principal.id, clientUploadId);
    if (!operation || projectId !== undefined && (operation.target.scope !== 'project' || operation.target.projectId !== projectId)) {
      return { status: 'missing', model: null };
    }
    await this.access.assertRead(
      principal,
      operation.target.scope,
      operation.target.projectId,
    );
    const model =
      operation.status === 'complete'
        ? await this.findById(operation.id)
        : null;
    const expired =
      operation.status === 'processing' &&
      operation.leaseExpiresAt &&
      operation.leaseExpiresAt <= new Date();
    return { status: expired ? 'retryable' : operation.status, model };
  }

  async deleteModel(
    id: string,
    context?: { projectId?: string; scope?: string },
    principal?: ModelPrincipal,
  ): Promise<void> {
    const model = await this.dependencies.findModel(id, undefined, { includeDeleting: true });
    this.ensureModelBelongsToContext(model, context);

    await this.dependencies.deleteModel(id, principal);
  }

  async renameModel(
    id: string,
    name: string,
    context?: { projectId?: string; scope?: string },
    principal?: ModelPrincipal,
  ): Promise<Model> {
    const normalizedName = String(name || '').trim();
    if (!normalizedName) {
      throw new BadRequestException('Model name is required');
    }

    const model = await this.findById(id);
    if (!model) {
      throw new BadRequestException('Model not found');
    }
    this.ensureModelBelongsToContext(model, context);

    return this.dependencies.renameModel(id, normalizedName, principal);
  }

  collectDependency(
    input:
      | string
      | {
          modelId: string;
          filename?: string;
          version?: string;
          sha256?: string;
        },
    context: { userId: string; manager?: EntityManager },
  ) {
    return this.dependencies.collectDependency(input, context);
  }

  collectModelDependencies(
    modelId: string,
    context: { userId: string; manager?: EntityManager },
  ) {
    return this.dependencies.collectModelDependencies(modelId, context);
  }

  pinDependency(
    manager: EntityManager,
    reference: ModelDependency,
    releaseId: string,
    userId: string,
    verifiedAssets?: Set<string>,
  ) {
    return this.dependencies.pinDependency(
      manager,
      reference,
      releaseId,
      userId,
      verifiedAssets,
    );
  }

  resolveExportBytes(url: string, context: { userId: string }) {
    return this.dependencies.resolveExportBytes(url, context);
  }

  resolveExportSource(url: string, context: { userId: string }) {
    return this.dependencies.resolveExportSource(url, context);
  }

  private normalizeUploadScope(scope?: string): 'public' | 'project' {
    return String(scope || '')
      .trim()
      .toLowerCase() === 'public'
      ? 'public'
      : 'project';
  }

  private normalizeListScope(scope?: string): ModelScope {
    const value = String(scope || '')
      .trim()
      .toLowerCase();
    if (value === 'all') return 'all';
    if (value === 'public') return 'public';
    return 'project';
  }

  private applyScopeFilter(
    qb: SelectQueryBuilder<Model>,
    projectId: string,
    scope: ModelScope,
  ) {
    if (scope === 'public') {
      qb.where('model.scope = :scope', { scope: 'public' });
      return;
    }

    if (scope === 'all') {
      qb.where(
        new Brackets((whereQb) => {
          whereQb
            .where(
              '(model.scope = :projectScope AND model.projectId = :projectId)',
              {
                projectScope: 'project',
                projectId,
              },
            )
            .orWhere('(model.scope = :publicScope)', { publicScope: 'public' });
        }),
      );
      return;
    }

    qb.where('model.scope = :scope', { scope: 'project' }).andWhere(
      'model.projectId = :projectId',
      { projectId },
    );
  }

  private ensureModelBelongsToContext(
    model: Model,
    context?: { projectId?: string; scope?: string },
  ) {
    if (!context) return;
    const projectId = String(context.projectId || '').trim();
    const scope = String(context.scope || '')
      .trim()
      .toLowerCase();
    if (!projectId && !scope) return;

    if (scope && scope !== 'all' && model.scope !== scope) {
      throw new BadRequestException('Model scope mismatch');
    }
    if (projectId && scope !== 'public' && model.projectId !== projectId) {
      throw new BadRequestException('Model does not belong to current project');
    }
  }

  private async hydrateModelRecord(model: Model): Promise<Model> {
    if (model.fileDetails?.reference) return model;
    if (this.storage.enabled && model.fileDetails?.storage?.provider === 'cos')
      return model;
    const normalizedModelFiles = this.normalizeStringArray(model.modelFiles);
    const normalizedThumbnails = this.normalizeStringArray(model.thumbnails);
    const normalizedFileDetails = this.normalizeObject(model.fileDetails);

    const hasStoredFiles =
      normalizedModelFiles.length > 0 ||
      this.normalizeStringArray(normalizedFileDetails?.modelFiles).length > 0;
    const hasStoredThumbnails =
      normalizedThumbnails.length > 0 ||
      this.normalizeStringArray(normalizedFileDetails?.thumbnails).length > 0;

    if (hasStoredFiles && hasStoredThumbnails) {
      model.modelFiles = normalizedModelFiles;
      model.thumbnails = normalizedThumbnails;
      model.fileDetails = normalizedFileDetails;
      return model;
    }

    const scanned = this.scanModelFiles(model.id);
    const modelFiles =
      normalizedModelFiles.length > 0
        ? normalizedModelFiles
        : scanned.modelFiles;
    const thumbnails =
      normalizedThumbnails.length > 0
        ? normalizedThumbnails
        : scanned.thumbnails;

    const mergedFileDetails = {
      ...normalizedFileDetails,
      modelFiles:
        this.normalizeStringArray(normalizedFileDetails?.modelFiles).length > 0
          ? this.normalizeStringArray(normalizedFileDetails?.modelFiles)
          : modelFiles,
      thumbnails:
        this.normalizeStringArray(normalizedFileDetails?.thumbnails).length > 0
          ? this.normalizeStringArray(normalizedFileDetails?.thumbnails)
          : thumbnails,
    };

    model.modelFiles = modelFiles;
    model.thumbnails = thumbnails;
    model.fileDetails = mergedFileDetails;
    model.hasThumbnail = thumbnails.length > 0;

    if (scanned.shouldPersistRecovery) {
      try {
        await this.modelsRepository.update(model.id, {
          modelFiles,
          thumbnails,
          hasThumbnail: thumbnails.length > 0,
        });
      } catch {
        // Ignore persistence failure and still return recovered metadata.
      }
    }

    return model;
  }

  private scanModelFiles(modelId: string) {
    const uploadDir = path.join(
      getW3DRuntimePaths().publicRoot,
      'models',
      modelId,
    );
    if (!fs.existsSync(uploadDir) || !fs.statSync(uploadDir).isDirectory()) {
      return {
        modelFiles: [] as string[],
        thumbnails: [] as string[],
        shouldPersistRecovery: false,
      };
    }

    const entries = fs.readdirSync(uploadDir, { withFileTypes: true });
    const modelFiles: string[] = [];
    const thumbnails: string[] = [];

    for (const entry of entries) {
      if (!entry.isFile()) {
        continue;
      }

      const lowerName = entry.name.toLowerCase();
      const publicPath = `/models/${modelId}/${entry.name}`;
      if (
        lowerName === 'thumbnail.jpg' ||
        lowerName === 'thumbnail.jpeg' ||
        lowerName === 'thumbnail.png'
      ) {
        thumbnails.push(publicPath);
        continue;
      }

      modelFiles.push(publicPath);
    }

    modelFiles.sort((left, right) => {
      const leftPriority = left.endsWith('index.json') ? 1 : 0;
      const rightPriority = right.endsWith('index.json') ? 1 : 0;
      return leftPriority - rightPriority;
    });

    thumbnails.sort();

    return {
      modelFiles,
      thumbnails,
      shouldPersistRecovery: modelFiles.length > 0 || thumbnails.length > 0,
    };
  }

  private normalizeStringArray(value: unknown): string[] {
    if (Array.isArray(value)) {
      return value.map((item) => String(item || '').trim()).filter(Boolean);
    }

    if (typeof value === 'string') {
      try {
        const parsed = JSON.parse(value);
        return Array.isArray(parsed)
          ? parsed.map((item) => String(item || '').trim()).filter(Boolean)
          : [];
      } catch {
        return [];
      }
    }

    return [];
  }

  private normalizeObject(value: unknown): Record<string, any> {
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      return value as Record<string, any>;
    }

    if (typeof value === 'string') {
      try {
        const parsed = JSON.parse(value);
        return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
          ? parsed
          : {};
      } catch {
        return {};
      }
    }

    return {};
  }
}
