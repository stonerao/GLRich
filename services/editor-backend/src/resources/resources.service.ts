import {
  Injectable,
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, Brackets, type EntityManager } from 'typeorm';
import { randomUUID } from 'node:crypto';
import { decodeUploadFilename } from '../common/upload-filename';
import { Resource } from './entities/resource.entity';
import { UploadResourceDto } from './dto/upload-resource.dto';
import { ResourceResponseDto } from './dto/resource-response.dto';
import {
  ResourceAccessService,
  type ResourcePrincipal,
} from './access.service';
import { ResourceStorageAdapter, resourceHash } from './storage/adapter';
import { AssetCleanupService } from '../asset-cleanup/service';
import { lockAssetProject, MEDIA_UPLOAD_LIMITS, ProjectAssetQuota } from '../asset-cleanup/project-quota';
import { assertAssetRemovable } from '../asset-cleanup/references';
import { assertPublicMediaWritable } from './builtin-media-policy';
import { requestAssetCleanup } from '../asset-cleanup/state';
import type {
  ResourceMetadata,
  ResourcePart,
  ResourceReference,
} from './storage/types';

type ResourceScope = 'public' | 'project' | 'all';
type ResourceTarget = {
  resourceId: string;
  version?: string;
  sha256?: string;
  role?: ResourcePart;
};

@Injectable()
export class ResourcesService {
  constructor(
    @InjectRepository(Resource)
    private readonly resourceRepository: Repository<Resource>,
    private readonly access: ResourceAccessService,
    private readonly storage: ResourceStorageAdapter,
    private readonly cleanup: AssetCleanupService,
    private readonly quota: ProjectAssetQuota,
  ) {}

  async uploadResource(
    uploadDto: UploadResourceDto,
    file: Express.Multer.File,
    thumbnailFile?: Express.Multer.File,
    principal?: ResourcePrincipal,
    extraMetadata: Record<string, unknown> = {},
  ): Promise<ResourceResponseDto> {
    const resource = this.prepareUpload(uploadDto, file, thumbnailFile, principal, extraMetadata);
    await this.access.assertWrite(principal, resource.scope, resource.projectId);
    const reservation = resource.scope === 'project' ? await this.quota.reserve(resource.projectId, file.buffer.length) : undefined;
    try {
      await this.storage.write(resource, file, thumbnailFile);
      const registered = await this.resourceRepository.manager.transaction(
        (manager) => this.cleanup.persistUpload(manager, resource, reservation),
      );
      if (!registered) throw new ConflictException('上传已过期或项目已删除，请重新上传');
      return this.toResponseDto(resource);
    } finally {
      if (reservation) await this.quota.release(reservation);
    }
  }

  prepareUpload(
    uploadDto: UploadResourceDto,
    file: Express.Multer.File,
    thumbnailFile?: Express.Multer.File,
    principal?: ResourcePrincipal,
    extraMetadata: Record<string, unknown> = {},
  ): Resource {
    if (!file?.buffer?.length) throw new BadRequestException('文件不能为空');
    const scope = uploadDto.scope === 'public' ? 'public' : 'project';
    const projectId =
      scope === 'public'
        ? '__public__'
        : String(uploadDto.projectId || '').trim();
    if (!projectId) throw new BadRequestException('项目ID不能为空');
    if (!uploadDto.resourceName?.trim() || !uploadDto.resourceType?.trim())
      throw new BadRequestException('资源名称和类型不能为空');
    const resourceType = uploadDto.resourceType.trim().toLowerCase();
    assertPublicMediaWritable(scope, resourceType);
    if (resourceType === 'image' || resourceType === 'video') {
      const limit = MEDIA_UPLOAD_LIMITS[resourceType];
      if (file.buffer.length > limit) {
        throw new BadRequestException(`文件大小不能超过 ${limit / 1024 / 1024} MiB`);
      }
    }
    const version = randomUUID();
    const resource = this.resourceRepository.create({
      id: randomUUID(),
      scope,
      projectId,
      resourceName: uploadDto.resourceName.trim(),
      resourceType,
      originalFileName: decodeUploadFilename(file.originalname),
      fileSize: file.buffer.length,
      mimeType: file.mimetype || 'application/octet-stream',
      userId: principal?.id,
      status: 1,
      useCount: 0,
      metadata: {
        ...extraMetadata,
        encoding: file.encoding,
        reference: {
          version,
          sha256: resourceHash(file.buffer),
          ...(thumbnailFile && {
            thumbnailSha256: resourceHash(thumbnailFile.buffer),
          }),
        },
        releasePins: [],
      },
    });
    resource.fileUrl = this.versionUrl(resource.id, version, 'file');
    if (thumbnailFile)
      resource.thumbnailUrl = this.versionUrl(
        resource.id,
        version,
        'thumbnail',
      );
    return resource;
  }

  async mediaLibrary(projectId: string, principal: ResourcePrincipal) {
    const capabilities = await this.access.capabilities(principal, 'project', projectId);
    return { ...capabilities, ...await this.quota.usage(projectId), uploadLimits: MEDIA_UPLOAD_LIMITS };
  }

  versionUrl(id: string, version: string, role: ResourcePart) {
    return `/w3d-api/resources/${encodeURIComponent(id)}/versions/${encodeURIComponent(version)}/${role}`;
  }

  async findResource(id: string, manager?: EntityManager) {
    const repository =
      manager?.getRepository(Resource) || this.resourceRepository;
    const resource = await repository.findOne({ where: { id } });
    if (!resource || resource.status === 0)
      throw new NotFoundException('资源不存在或已删除');
    return resource;
  }

  async getResourceEntity(id: string, principal?: ResourcePrincipal) {
    const resource = await this.findResource(id);
    await this.access.assertAssetRead(principal, resource.scope, resource.projectId,
      await this.referenceFor(resource, 'file'), resource.metadata?.releasePins || []);
    return resource;
  }

  async getResourceById(id: string, principal?: ResourcePrincipal) {
    return this.toResponseDto(await this.getResourceEntity(id, principal));
  }

  async getResourcesByProjectId(
    projectId: string,
    scope: ResourceScope = 'project',
    principal?: ResourcePrincipal,
  ) {
    return this.listResources({ projectId, scope }, principal);
  }

  async getResourcesByProjectAndType(
    projectId: string,
    resourceType: string,
    scope: ResourceScope = 'project',
    principal?: ResourcePrincipal,
  ) {
    return this.listResources({ projectId, resourceType, scope }, principal);
  }

  async listResources(
    params: {
      projectId: string;
      resourceType?: string;
      scope?: ResourceScope | string;
    },
    principal?: ResourcePrincipal,
  ): Promise<ResourceResponseDto[]> {
    const projectId = String(params.projectId || '').trim();
    const scope =
      params.scope === 'public'
        ? 'public'
        : params.scope === 'all'
          ? 'all'
          : 'project';
    if (!projectId) throw new BadRequestException('projectId 不能为空');
    await this.access.assertRead(principal, scope, projectId);
    const qb = this.resourceRepository.createQueryBuilder('resource');
    if (scope === 'public')
      qb.where('resource.scope = :scope', { scope: 'public' });
    else if (scope === 'all')
      qb.where(
        new Brackets((where) => {
          where
            .where(
              '(resource.scope = :scope AND resource.projectId = :projectId)',
              { scope: 'project', projectId },
            )
            .orWhere('resource.scope = :publicScope', {
              publicScope: 'public',
            });
        }),
      );
    else
      qb.where('resource.scope = :scope AND resource.projectId = :projectId', {
        scope,
        projectId,
      });
    qb.andWhere('resource.status = 1');
    if (params.resourceType)
      qb.andWhere('resource.resourceType = :resourceType', {
        resourceType: params.resourceType,
      });
    return (await qb.orderBy('resource.createdAt', 'DESC').getMany()).map(
      (resource) => this.toResponseDto(resource),
    );
  }

  async renameResource(
    id: string,
    resourceName: string,
    context?: { projectId?: string; scope?: string },
    principal?: ResourcePrincipal,
    transaction?: EntityManager,
  ) {
    const name = (resourceName || '').trim();
    if (!name) throw new BadRequestException('资源名称不能为空');
    const rename = async (manager: EntityManager) => {
      const repository = manager.getRepository(Resource);
      const resource = await repository.findOne({
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!resource || resource.status === 0)
        throw new NotFoundException('资源不存在');
      this.ensureResourceBelongsToContext(resource, context);
      assertPublicMediaWritable(resource.scope, resource.resourceType);
      await this.access.assertWrite(
        principal,
        resource.scope,
        resource.projectId,
        transaction,
      );
      resource.resourceName = name;
      return this.toResponseDto(await repository.save(resource));
    };
    return transaction ? rename(transaction) : this.resourceRepository.manager.transaction(rename);
  }

  async deleteResource(
    id: string,
    context?: { projectId?: string; scope?: string },
    principal?: ResourcePrincipal,
  ): Promise<void> {
    const existing = await this.resourceRepository.findOneBy({ id });
    if (!existing) throw new NotFoundException('资源不存在');
    this.ensureResourceBelongsToContext(existing, context);
    await this.access.assertWrite(principal, existing.scope, existing.projectId);
    await this.resourceRepository.manager.transaction('READ COMMITTED', async (manager) => {
      const project = existing.scope === 'project' ? await lockAssetProject(manager, existing.projectId) : null;
      const repository = manager.getRepository(Resource);
      const resource = await repository.findOne({
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!resource) throw new NotFoundException('资源不存在');
      this.ensureResourceBelongsToContext(resource, context);
      assertPublicMediaWritable(resource.scope, resource.resourceType);
      await this.access.assertWrite(
        principal,
        resource.scope,
        resource.projectId,
        manager,
      );
      await assertAssetRemovable(manager, resource, project);
      // 与 pin 共用行锁；标记提交后才清理对象，新发布不能引用清理中的资源。
      requestAssetCleanup(resource);
      await repository.save(resource);
    });
    await this.cleanup.cleanup('resource', id);
  }

  async referenceFor(
    resource: Resource,
    role: ResourcePart,
  ): Promise<ResourceReference> {
    const metadata = (resource.metadata || {}) as ResourceMetadata;
    const sha256 =
      role === 'file'
        ? metadata.reference?.sha256
        : metadata.reference?.thumbnailSha256;
    if (metadata.reference && sha256)
      return {
        kind: 'resource',
        resourceId: resource.id,
        version: metadata.reference.version,
        sha256,
        role,
      };
    return (await this.storage.read(resource, role)).reference;
  }

  private assertReference(
    actual: ResourceReference,
    expected: Partial<ResourceReference>,
  ) {
    if (
      (expected.version && expected.version !== actual.version) ||
      (expected.sha256 && expected.sha256 !== actual.sha256)
    )
      throw new ConflictException('资源版本或 hash 不匹配');
  }

  async readBytes(reference: ResourceReference, principal?: ResourcePrincipal) {
    const resource = await this.findResource(reference.resourceId);
    await this.access.assertAssetRead(principal, resource.scope, resource.projectId,
      reference, resource.metadata?.releasePins || []);
    return this.readAuthorizedBytes(resource, reference);
  }

  async readAuthorizedBytes(resource: Resource, reference: ResourceReference) {
    if (resource.id !== reference.resourceId || resource.status === 0)
      throw new NotFoundException('资源不存在');
    const bytes = await this.storage.read(resource, reference.role);
    this.assertReference(bytes.reference, reference);
    return bytes;
  }

  async collectDependency(
    input: string | ResourceTarget,
    context: { userId: string; manager?: EntityManager },
  ): Promise<ResourceReference | null> {
    const target =
      typeof input === 'string'
        ? await this.targetFromUrl(input, context.manager)
        : input;
    if (!target) return null;
    const resource = await this.findResource(
      target.resourceId,
      context.manager,
    );
    const reference = await this.referenceFor(resource, target.role || 'file');
    this.assertReference(reference, target);
    await this.access.assertAssetRead(
      { id: context.userId },
      resource.scope,
      resource.projectId,
      reference, resource.metadata?.releasePins || [], context.manager,
    );
    return reference;
  }

  async pinDependency(
    manager: EntityManager,
    reference: ResourceReference,
    releaseId: string,
    userId: string,
    verifiedAssets?: Set<string>,
  ) {
    const repository = manager.getRepository(Resource);
    const resource = await repository.findOne({
      where: { id: reference.resourceId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!resource || resource.status === 0)
      throw new NotFoundException('发布资源不存在');
    await this.access.assertAssetRead(
      { id: userId },
      resource.scope,
      resource.projectId,
      reference, resource.metadata?.releasePins || [], manager,
    );
    const metadata = (resource.metadata || {}) as ResourceMetadata;
    const verificationKey = JSON.stringify([userId, reference, metadata.reference, metadata.storage, resource.filePath, resource.thumbnailUrl]);
    if (!verifiedAssets?.has(verificationKey)) {
      const bytes = await this.storage.read(resource, reference.role);
      this.assertReference(bytes.reference, reference);
      verifiedAssets?.add(verificationKey);
    }
    metadata.releasePins = [
      ...new Set([...(metadata.releasePins || []), releaseId]),
    ];
    resource.metadata = metadata;
    await repository.save(resource);
    return reference;
  }

  async resolveExportBytes(url: string, context: { userId: string }) {
    const reference = await this.collectDependency(url, context);
    return reference ? this.readBytes(reference, { id: context.userId }) : null;
  }

  async resolveExportSource(url: string, context: { userId: string }) {
    const reference = await this.collectDependency(url, context);
    if (!reference) return null;
    const resource = await this.findResource(reference.resourceId);
    return { ...this.storage.exportLocation(resource, reference.role), sha256: reference.sha256 };
  }

  async targetFromUrl(
    url: string,
    manager?: EntityManager,
  ): Promise<ResourceTarget | null> {
    if (
      !/^\/(?:w3d-api\/resources\/|assets\/[^/]+\/[^/]+s\/|media\/(?:resource|font)\/)/.test(
        url,
      ) &&
      !url.startsWith('http://glrich-runtime.local/')
    )
      return null;
    const parsed = new URL(url, 'http://glrich-runtime.local');
    if (parsed.origin !== 'http://glrich-runtime.local') return null;
    if (
      !/^\/(?:w3d-api\/resources\/|assets\/[^/]+\/[^/]+s\/|media\/(?:resource|font)\/)/.test(
        parsed.pathname,
      )
    )
      return null;
    let pathname: string;
    try {
      pathname = decodeURI(parsed.pathname);
    } catch {
      throw new BadRequestException('资源 URL 编码无效');
    }
    const match =
      /^\/w3d-api\/resources\/([^/]+)\/versions\/([^/]+)\/(file|thumbnail)$/.exec(
        pathname,
      );
    if (match)
      return {
        resourceId: match[1],
        version: match[2],
        role: match[3] as ResourcePart,
      };
    if (!/^\/(?:assets\/[^/]+\/[^/]+s\/|media\/(?:resource|font)\/)/.test(pathname))
      return null;
    const repository =
      manager?.getRepository(Resource) || this.resourceRepository;
    const resource = await repository.findOne({
      where: [{ fileUrl: pathname }, { thumbnailUrl: pathname }],
    });
    if (!resource)
      throw new NotFoundException('资源尚未登记，不能作为受控依赖');
    return {
      resourceId: resource.id,
      role: resource.thumbnailUrl === pathname ? 'thumbnail' : 'file',
    };
  }

  private ensureResourceBelongsToContext(
    resource: Resource,
    context?: { projectId?: string; scope?: string },
  ) {
    if (!context) return;
    if (
      context.scope &&
      context.scope !== 'all' &&
      resource.scope !== context.scope
    )
      throw new BadRequestException('资源范围不匹配');
    if (
      context.projectId &&
      context.scope !== 'public' &&
      resource.projectId !== context.projectId
    )
      throw new BadRequestException('资源不属于当前项目');
  }

  private toResponseDto(resource: Resource): ResourceResponseDto {
    const metadata = { ...(resource.metadata || {}) } as ResourceMetadata;
    delete metadata.storage;
    delete metadata.releasePins;
    return {
      id: resource.id,
      scope: resource.scope || 'project',
      projectId: resource.projectId,
      resourceName: resource.resourceName,
      resourceType: resource.resourceType,
      originalFileName: resource.originalFileName,
      filePath: resource.fileUrl,
      fileUrl: resource.fileUrl,
      fileSize: Number(resource.fileSize),
      mimeType: resource.mimeType,
      thumbnailUrl: resource.thumbnailUrl,
      metadata,
      createdAt: resource.createdAt,
      updatedAt: resource.updatedAt,
    };
  }
}
