import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Resource } from '../../resources/entities/resource.entity';
import * as path from 'node:path';
import { decodeUploadFilename } from '../../common/upload-filename';
import { ResourcesService } from '../../resources/resources.service';
import {
  ResourceAccessService,
  type ResourcePrincipal,
} from '../../resources/access.service';

const PUBLIC_PROJECT_ID = '__public__';

@Injectable()
export class ApiCompatMediaService {
  constructor(
    @InjectRepository(Resource)
    private readonly resourceRepo: Repository<Resource>,
    private readonly resources: ResourcesService,
    private readonly access: ResourceAccessService,
  ) {}

  mediaLibrary(projectId: string, principal: ResourcePrincipal) {
    if (!projectId?.trim()) throw new BadRequestException('项目ID不能为空');
    return this.resources.mediaLibrary(projectId.trim(), principal);
  }

  async uploadMediaResource(
    file: Express.Multer.File,
    payload: {
      scope?: 'public' | 'project';
      projectId?: string;
      resourceName?: string;
      resourceType: 'IMAGE' | 'VIDEO';
      tags?: string;
      description?: string;
    },
    principal?: ResourcePrincipal,
  ) {
    if (!file) {
      throw new BadRequestException('文件不能为空');
    }

    const scope = payload.scope === 'public' ? 'public' : 'project';
    const resolvedProjectId =
      scope === 'public' ? PUBLIC_PROJECT_ID : payload.projectId;
    if (!resolvedProjectId) {
      throw new BadRequestException('projectId 不能为空');
    }

    if (!['IMAGE', 'VIDEO'].includes(payload.resourceType))
      throw new BadRequestException('不支持的媒体类型');
    const saved = await this.resources.uploadResource(
      {
        scope,
        projectId: resolvedProjectId,
        resourceName:
          (payload.resourceName || '').trim() ||
          path.parse(decodeUploadFilename(file.originalname)).name,
        resourceType: payload.resourceType.toLowerCase(),
      },
      file,
      undefined,
      principal,
      { tags: payload.tags || '', description: payload.description || '' },
    );
    return this.toMediaVO(
      await this.resources.getResourceEntity(saved.id, principal),
    );
  }

  async listMediaResources(
    params: {
      scope?: 'public' | 'project';
      projectId?: string;
      resourceType?: 'IMAGE' | 'VIDEO';
      builtinCategory?: string;
      keyword?: string;
      page?: number;
      size?: number;
    },
    principal?: ResourcePrincipal,
  ) {
    const page = params.page && Number.isSafeInteger(params.page) && params.page > 0 ? params.page : 1;
    const size = params.size && Number.isSafeInteger(params.size) && params.size > 0 ? Math.min(100, params.size) : 20;
    const scope = params.scope === 'public' ? 'public' : 'project';
    const resolvedProjectId =
      scope === 'public' ? PUBLIC_PROJECT_ID : params.projectId;

    if (!resolvedProjectId) {
      throw new BadRequestException('projectId 不能为空');
    }

    await this.access.assertRead(principal, scope, resolvedProjectId);

    const qb = this.resourceRepo
      .createQueryBuilder('r')
      .where('r.projectId = :projectId AND r.scope = :scope', { projectId: resolvedProjectId, scope })
      .andWhere('r.status = 1')
      .andWhere('r.resourceType IN (:...types)', {
        types: params.resourceType
          ? [params.resourceType.toLowerCase()]
          : ['image', 'video'],
      });

    if (scope === 'public') {
      qb.andWhere("JSON_EXTRACT(r.metadata, '$.builtinMedia') = true");
      if (params.builtinCategory) {
        qb.andWhere(
          "JSON_UNQUOTE(JSON_EXTRACT(r.metadata, '$.builtinCategory')) = :builtinCategory",
          { builtinCategory: params.builtinCategory },
        );
      }
    }
    if (params.keyword?.trim()) {
      qb.andWhere(`LOCATE(:keyword, LOWER(CONCAT_WS(' ', r.resourceName, r.originalFileName,
        JSON_UNQUOTE(JSON_EXTRACT(r.metadata, '$.tags')),
        JSON_UNQUOTE(JSON_EXTRACT(r.metadata, '$.description'))))) > 0`, {
        keyword: params.keyword.trim().toLowerCase(),
      });
    }
    const [list, total] = await qb.orderBy('r.updatedAt', 'DESC').addOrderBy('r.id', 'ASC')
      .skip((page - 1) * size).take(size).getManyAndCount();
    const records = list.map((item) => this.toMediaVO(item));
    return {
      current: page,
      size,
      total,
      pages: Math.ceil(total / size),
      records,
    };
  }

  async getMediaResourceDetail(id: string, principal?: ResourcePrincipal) {
    const entity = await this.resources.getResourceEntity(id, principal);
    return this.toMediaVO(entity);
  }

  async renameMediaResource(
    id: string,
    resourceName: string,
    projectId?: string,
    scope?: 'public' | 'project',
    principal?: ResourcePrincipal,
  ) {
    await this.resources.renameResource(
      id,
      resourceName,
      { projectId, scope },
      principal,
    );
    return this.toMediaVO(
      await this.resources.getResourceEntity(id, principal),
    );
  }

  async deleteMediaResource(
    id: string,
    projectId?: string,
    scope?: 'public' | 'project',
    principal?: ResourcePrincipal,
  ) {
    await this.resources.deleteResource(id, { projectId, scope }, principal);
  }

  async incrementMediaUse(id: string, principal?: ResourcePrincipal) {
    await this.resources.getResourceEntity(id, principal);
    await this.resourceRepo.increment({ id, status: 1 }, 'useCount', 1);
    await this.resourceRepo.update(
      { id, status: 1 },
      { lastUsedTime: new Date() },
    );
  }

  async uploadFont(file: Express.Multer.File, principal?: ResourcePrincipal) {
    if (!file) {
      throw new BadRequestException('文件不能为空');
    }

    const ext = path.extname(file.originalname).toLowerCase().replace('.', '');
    if (!['ttf', 'otf', 'woff', 'woff2'].includes(ext)) {
      throw new BadRequestException('不支持的字体格式');
    }

    const fontName = path.parse(file.originalname).name;
    const saved = await this.resources.uploadResource(
      {
        scope: 'public',
        projectId: PUBLIC_PROJECT_ID,
        resourceName: fontName,
        resourceType: 'font',
      },
      file,
      undefined,
      principal,
      {
        fontFamily: fontName,
        fontWeight: 'normal',
        fontStyle: 'normal',
        fontCategory: 'CUSTOM',
        format: ext,
      },
    );
    return this.toFontVO(
      await this.resources.getResourceEntity(saved.id, principal),
    );
  }

  async listFonts(params: {
    category?: string;
    keyword?: string;
    current?: number;
    size?: number;
  }) {
    const current = params.current && params.current > 0 ? params.current : 1;
    const size = params.size && params.size > 0 ? params.size : 20;

    const list = await this.resourceRepo.find({
      where: { resourceType: 'font', scope: 'public', status: 1 },
      order: { updatedAt: 'DESC' },
    });

    const filtered = list.filter((item) => {
      const metadata = item.metadata || {};
      if (params.category && metadata.fontCategory !== params.category) {
        return false;
      }

      if (params.keyword) {
        const keyword = params.keyword.toLowerCase();
        const target =
          `${item.resourceName} ${item.originalFileName} ${metadata.fontFamily || ''}`.toLowerCase();
        if (!target.includes(keyword)) {
          return false;
        }
      }
      return true;
    });

    const total = filtered.length;
    const start = (current - 1) * size;
    const records = filtered
      .slice(start, start + size)
      .map((item) => this.toFontVO(item));

    return {
      current,
      size,
      total,
      pages: Math.ceil(total / size),
      records,
    };
  }

  async getFontDetail(id: string, principal?: ResourcePrincipal) {
    const entity = await this.resources.getResourceEntity(id, principal);
    if (entity.resourceType !== 'font') {
      throw new NotFoundException('字体不存在');
    }
    return this.toFontVO(entity);
  }

  async getFontCss(id: string, principal?: ResourcePrincipal): Promise<string> {
    const entity = await this.resources.getResourceEntity(id, principal);
    if (entity.resourceType !== 'font') {
      throw new NotFoundException('字体不存在');
    }

    const metadata = entity.metadata || {};
    const family = metadata.fontFamily || entity.resourceName;
    const format = metadata.format || 'truetype';
    const normalizedFormat = format === 'ttf' ? 'truetype' : format;
    return `@font-face {\n  font-family: '${family}';\n  src: url('${entity.fileUrl}') format('${normalizedFormat}');\n  font-weight: ${metadata.fontWeight || 'normal'};\n  font-style: ${metadata.fontStyle || 'normal'};\n  font-display: swap;\n}`;
  }

  async deleteFont(id: string, principal?: ResourcePrincipal) {
    const entity = await this.resources.getResourceEntity(id, principal);
    if (entity.resourceType !== 'font') {
      throw new NotFoundException('字体不存在');
    }
    await this.resources.deleteResource(id, undefined, principal);
  }

  async incrementFontUse(id: string, principal?: ResourcePrincipal) {
    return this.incrementMediaUse(id, principal);
  }

  private toMediaVO(entity: Resource) {
    const metadata = entity.metadata || {};
    const resolvedScope = entity.scope;
    return {
      id: entity.id,
      resourceName: entity.resourceName,
      originalName: entity.originalFileName,
      filePath: entity.fileUrl,
      fileSize: Number(entity.fileSize),
      fileType: entity.mimeType,
      resourceType: entity.resourceType.toUpperCase(),
      scope: resolvedScope,
      projectId: entity.projectId,
      builtinCategory: metadata.builtinCategory as string | undefined,
      tags: metadata.tags || '',
      description: metadata.description || '',
      mediaMeta: metadata.mediaMeta || {},
      thumbnailPath: metadata.thumbnailPath || '',
      url: entity.fileUrl,
      thumbnailUrl: metadata.thumbnailUrl || entity.thumbnailUrl || '',
      useCount: entity.useCount || 0,
      lastUsedTime: entity.lastUsedTime,
      userId: entity.userId || '',
      status: entity.status ?? 1,
      createTime: entity.createdAt,
      updateTime: entity.updatedAt,
    };
  }

  private toFontVO(entity: Resource) {
    const metadata = entity.metadata || {};
    const ext = path
      .extname(entity.originalFileName)
      .toLowerCase()
      .replace('.', '');
    const urls: Record<string, string> = {};
    const paths: Record<string, string> = {};
    if (ext) {
      urls[ext] = entity.fileUrl;
      paths[ext] = entity.fileUrl;
    }

    return {
      id: entity.id,
      fontName: entity.resourceName,
      fontFamily: metadata.fontFamily || entity.resourceName,
      originalName: entity.originalFileName,
      paths,
      urls,
      fontWeight: metadata.fontWeight || 'normal',
      fontStyle: metadata.fontStyle || 'normal',
      fontCategory: metadata.fontCategory || 'CUSTOM',
      fontMeta: {
        fontFamily: metadata.fontFamily || entity.resourceName,
        fontWeight: metadata.fontWeight || 'normal',
        format: metadata.format || ext,
      },
      tags: metadata.tags || '',
      description: metadata.description || '',
      previewText: 'The quick brown fox jumps over the lazy dog',
      previewImageUrl: metadata.previewImageUrl || '',
      cssUrl: `/api/media/font/${entity.id}/css`,
      useCount: entity.useCount || 0,
      lastUsedTime: entity.lastUsedTime,
      userId: entity.userId || '',
      uploaderName: '',
      status: entity.status ?? 1,
      isSystem: 0,
      isPublic: 1,
      createTime: entity.createdAt,
      updateTime: entity.updatedAt,
    };
  }
}
