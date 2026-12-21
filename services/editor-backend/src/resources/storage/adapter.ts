import {
  BadRequestException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { getW3DRuntimePaths } from '../../config/runtime-paths';
import { CosModelStorage } from '../../models/storage/cos.service';
import { Resource } from '../entities/resource.entity';
import type {
  ResourceBytes,
  ResourceMetadata,
  ResourcePart,
  ResourceStorageLocation,
} from './types';

export function resourceHash(data: Buffer) {
  return createHash('sha256').update(data).digest('hex');
}

@Injectable()
export class ResourceStorageAdapter {
  constructor(private readonly cos: CosModelStorage) {}

  private prefix(resource: Resource, version: string) {
    return `resources/${resource.id}/${version}/`;
  }

  private localPath(relative: string) {
    const root = path.resolve(getW3DRuntimePaths().runtimeRoot, 'assets');
    const resolved = path.resolve(root, relative);
    if (!resolved.startsWith(root + path.sep))
      throw new BadRequestException('资源存储路径无效');
    return resolved;
  }

  prepareWrite(
    resource: Resource,
    file: Express.Multer.File,
    thumbnail?: Express.Multer.File,
  ) {
    const metadata = (resource.metadata || {}) as ResourceMetadata;
    const version = metadata.reference!.version;
    const relative = this.prefix(resource, version);
    const owner =
      resource.scope === 'public' ? 'public' : `projects/${this.cos.namespace}`;
    const location: ResourceStorageLocation = {
      provider: this.cos.enabled ? 'cos' : 'local',
      prefix: this.cos.enabled
        ? `${this.cos.root}/${owner}/${relative}`
        : relative,
      fileName: `file${path.extname(file.originalname).toLowerCase()}`,
      ...(thumbnail && {
        thumbnailName: `thumbnail${path.extname(thumbnail.originalname).toLowerCase()}`,
        thumbnailMimeType: thumbnail.mimetype,
      }),
    };
    metadata.storage = location;
    resource.filePath = location.prefix + location.fileName;
    return location;
  }

  async write(
    resource: Resource,
    file: Express.Multer.File,
    thumbnail?: Express.Multer.File,
    options?: { immutable?: boolean },
  ) {
    const location = this.prepareWrite(resource, file, thumbnail);
    const entries = [{ name: location.fileName, file }];
    if (thumbnail)
      entries.push({ name: location.thumbnailName!, file: thumbnail });
    for (const entry of entries) {
      const key = location.prefix + entry.name;
      if (location.provider === 'cos') {
        await this.cos.putObjectBytes(
          key,
          entry.file.buffer,
          entry.file.mimetype,
        );
      } else {
        const destination = this.localPath(key);
        await fs.mkdir(path.dirname(destination), { recursive: true });
        await fs.writeFile(destination, entry.file.buffer, { flag: 'wx' }).catch(async (error: NodeJS.ErrnoException) => {
          if (!options?.immutable || error.code !== 'EEXIST') throw error;
          if (!entry.file.buffer.equals(await fs.readFile(destination))) throw error;
        });
      }
    }
  }

  private location(resource: Resource) {
    const metadata = (resource.metadata || {}) as ResourceMetadata;
    const storage = metadata.storage;
    if (!storage) return undefined;
    const relative = this.prefix(resource, metadata.reference!.version);
    const owner =
      resource.scope === 'public' ? 'public' : `projects/${this.cos.namespace}`;
    const expected =
      storage.provider === 'cos'
        ? `${this.cos.root}/${owner}/${relative}`
        : relative;
    if (storage.prefix !== expected)
      throw new ServiceUnavailableException('资源不属于当前存储环境');
    if (storage.provider === 'cos' && !this.cos.enabled)
      throw new ServiceUnavailableException('COS 资源存储未启用');
    return storage;
  }

  private legacyPath(resource: Resource, role: ResourcePart) {
    const root = path.resolve(getW3DRuntimePaths().publicRoot);
    const candidate =
      role === 'file'
        ? resource.filePath
        : path.join(root, (resource.thumbnailUrl || '').replace(/^\/+/, ''));
    const resolved = path.resolve(candidate);
    if (role === 'thumbnail' && !resource.thumbnailUrl)
      throw new NotFoundException('缩略图不存在');
    if (resolved.startsWith(root + path.sep)) return resolved;
    // 公共媒体的历史记录可能仍保留部署前的绝对路径，公开 URL 对应当前静态目录。
    const publicUrl = role === 'file' ? resource.fileUrl : resource.thumbnailUrl;
    if (resource.scope === 'public' && /^\/media\/resource\/__public__\/[\w.-]+$/.test(publicUrl || '')) {
      const migrated = path.resolve(root, '.' + publicUrl);
      if (migrated.startsWith(path.resolve(root, 'media', 'resource', '__public__') + path.sep)) return migrated;
    }
    throw new BadRequestException('历史资源路径不在资源目录内');
  }

  exportLocation(resource: Resource, role: ResourcePart) {
    const storage = this.location(resource);
    const name = role === 'file' ? storage?.fileName : storage?.thumbnailName;
    if (storage && !name) throw new NotFoundException('资源文件不存在');
    return {
      ...(storage?.provider === 'cos'
        ? { signedUrl: this.cos.signedUrl(storage.prefix + name!) }
        : { localPath: storage ? this.localPath(storage.prefix + name!) : this.legacyPath(resource, role) }),
      contentType: role === 'file' ? resource.mimeType : storage?.thumbnailMimeType || 'application/octet-stream',
      fileName: role === 'file' ? resource.originalFileName : name || 'thumbnail',
    };
  }

  async read(resource: Resource, role: ResourcePart): Promise<ResourceBytes> {
    const metadata = (resource.metadata || {}) as ResourceMetadata;
    const storage = this.location(resource);
    const name = role === 'file' ? storage?.fileName : storage?.thumbnailName;
    if (storage && !name) throw new NotFoundException('资源文件不存在');
    let data: Buffer;
    try {
      data =
        storage?.provider === 'cos'
          ? await this.cos.readObjectBytes(storage.prefix + name!)
          : await fs.readFile(
              storage
                ? this.localPath(storage.prefix + name!)
                : this.legacyPath(resource, role),
            );
    } catch (error: unknown) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT')
        throw new NotFoundException('资源文件不存在');
      throw error;
    }
    const sha256 = resourceHash(data);
    const expectedHash =
      role === 'file'
        ? metadata.reference?.sha256
        : metadata.reference?.thumbnailSha256;
    if (expectedHash && expectedHash !== sha256)
      throw new ServiceUnavailableException('资源内容与固定版本 hash 不一致');
    return {
      data,
      contentType:
        role === 'file'
          ? resource.mimeType
          : storage?.thumbnailMimeType || 'application/octet-stream',
      fileName:
        role === 'file' ? resource.originalFileName : name || 'thumbnail',
      reference: {
        kind: 'resource',
        resourceId: resource.id,
        version: metadata.reference?.version || `legacy-${sha256}`,
        sha256,
        role,
      },
    };
  }

  async remove(resource: Resource) {
    const storage = this.location(resource);
    for (const role of ['file', 'thumbnail'] as const) {
      if (role === 'thumbnail' && !resource.thumbnailUrl) continue;
      const name = role === 'file' ? storage?.fileName : storage?.thumbnailName;
      if (storage?.provider === 'cos') {
        if (name) await this.cos.deleteObjectExact(storage.prefix + name);
      } else {
        const target = storage
          ? this.localPath(storage.prefix + name!)
          : this.legacyPath(resource, role);
        await fs.rm(target, { force: true });
      }
    }
  }
}
