import {
  Injectable,
  BadRequestException,
  ConflictException,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';
import { randomUUID } from 'crypto';
import { DataAccess } from './entities/data-access.entity';
import { DataAccessGroup } from './entities/data-access-group.entity';
import {
  CreateDataAccessGroupDto,
  UpdateDataAccessGroupDto,
} from './dto/data-access-group.dto';
import { DataAccessUserContext } from './db-source.service';
import { HttpSourceService } from './http/service';

type DataAccessGroupQuery = {
  sourceType?: string;
  dbCode?: string;
  fileSourceId?: string;
  httpSourceId?: string;
};

@Injectable()
export class DataAccessGroupService {
  constructor(
    @InjectRepository(DataAccessGroup)
    private readonly groupRepo: Repository<DataAccessGroup>,
    @InjectRepository(DataAccess)
    private readonly accessRepo: Repository<DataAccess>,
    private readonly httpSources: HttpSourceService,
  ) {}

  async create(
    dto: CreateDataAccessGroupDto,
    user: DataAccessUserContext,
  ): Promise<DataAccessGroup> {
    await this.assertHttpSource(dto, user);
    const groupCode = dto.groupCode?.trim() || this.generateGroupCode();
    const existing = await this.groupRepo.findOne({
      where: { ownerId: user.id, groupCode },
    });
    if (existing) {
      throw new ConflictException(`集合编码 ${groupCode} 已存在`);
    }
    const entity = this.groupRepo.create({
      ...this.normalizeGroupPayload(dto),
      groupCode,
      groupName: dto.groupName,
      ownerId: user.id,
    });
    return this.groupRepo.save(entity);
  }

  async update(
    id: string,
    dto: UpdateDataAccessGroupDto,
    user: DataAccessUserContext,
  ): Promise<DataAccessGroup> {
    const entity = await this.findById(id, user);
    this.assertWritable(entity, user);
    const payload = this.removeUndefinedFields(dto);
    const nextPayload = this.normalizeGroupPayload({ ...entity, ...payload });
    await this.assertHttpSource(nextPayload, user);
    const scopeChanged = (['sourceType', 'dbCode', 'fileSourceId', 'httpSourceId'] as const)
      .some((key) => entity[key] !== nextPayload[key]);
    if (scopeChanged && await this.accessRepo.existsBy({ folderId: entity.id }))
      throw new ConflictException('文件夹仍有接入，不能更换所属来源');
    Object.assign(entity, nextPayload, {
      groupName: payload.groupName ?? entity.groupName,
      remark: payload.remark ?? entity.remark,
      sortOrder: payload.sortOrder ?? entity.sortOrder,
    });
    return this.groupRepo.save(entity);
  }

  async findAll(
    user: DataAccessUserContext,
    query: DataAccessGroupQuery = {},
  ): Promise<DataAccessGroup[]> {
    const hasContextFilter = !!(
      query.sourceType ||
      query.dbCode ||
      query.fileSourceId ||
      query.httpSourceId
    );
    await this.assertHttpSource(query, user);
    const where = this.buildScopedWhere(
      user,
      hasContextFilter ? this.normalizeGroupQuery(query) : {},
    );
    return this.groupRepo.find({
      where,
      order: { sortOrder: 'ASC', createdAt: 'DESC' },
    });
  }

  async findByDbCode(
    dbCode: string,
    user: DataAccessUserContext,
  ): Promise<DataAccessGroup[]> {
    return this.findAll(user, { sourceType: 'db', dbCode });
  }

  async findBySource(
    query: DataAccessGroupQuery,
    user: DataAccessUserContext,
  ): Promise<DataAccessGroup[]> {
    return this.findAll(user, query);
  }

  async findById(
    id: string,
    user: DataAccessUserContext,
  ): Promise<DataAccessGroup> {
    const entity = await this.groupRepo.findOne({
      where: this.buildScopedWhere(user, { id }),
    });
    if (!entity) {
      throw new NotFoundException(`数据接入集合 ${id} 不存在`);
    }
    await this.assertHttpSource(entity, user);
    return entity;
  }

  async remove(id: string, user: DataAccessUserContext): Promise<void> {
    const entity = await this.findById(id, user);
    this.assertWritable(entity, user);
    await this.accessRepo.update({ folderId: id }, { folderId: null });
    await this.groupRepo.remove(entity);
  }

  private normalizeGroupPayload(
    dto: Partial<CreateDataAccessGroupDto & UpdateDataAccessGroupDto>,
  ) {
    const sourceType = this.normalizeSourceType(dto.sourceType);
    return {
      dbCode: sourceType === 'db' ? dto.dbCode || '' : '',
      sourceType,
      fileSourceId: sourceType === 'file' ? dto.fileSourceId || null : null,
      httpSourceId: sourceType === 'http' ? dto.httpSourceId || null : null,
      parentId: dto.parentId || null,
      remark: dto.remark,
      sortOrder: dto.sortOrder ?? 0,
    };
  }

  private normalizeGroupQuery(query: DataAccessGroupQuery) {
    const sourceType = this.normalizeSourceType(query.sourceType);
    return {
      sourceType,
      dbCode: sourceType === 'db' ? query.dbCode || '' : '',
      fileSourceId: sourceType === 'file' ? query.fileSourceId || null : null,
      httpSourceId:
        sourceType === 'http' && query.httpSourceId
          ? query.httpSourceId
          : IsNull(),
    };
  }

  private async assertHttpSource(
    scope: { sourceType?: string; httpSourceId?: string | null },
    user: DataAccessUserContext,
  ) {
    if (!scope.httpSourceId) return;
    if (scope.sourceType !== 'http')
      throw new BadRequestException('HTTP来源文件夹必须属于HTTP类型');
    await this.httpSources.find(scope.httpSourceId, user);
  }

  private normalizeSourceType(value?: string) {
    return value === 'file' || value === 'http' ? value : 'db';
  }

  private buildScopedWhere(
    user: DataAccessUserContext,
    baseWhere: Record<string, any>,
  ) {
    if (this.isSuperAdmin(user)) {
      return baseWhere;
    }
    return [
      { ...baseWhere, ownerId: user.id },
      { ...baseWhere, ownerId: IsNull() },
    ];
  }

  private assertWritable(
    entity: DataAccessGroup,
    user: DataAccessUserContext,
  ) {
    if (this.isSuperAdmin(user) || entity.ownerId === user.id) {
      return;
    }
    throw new ForbiddenException('无权限修改该数据接入文件夹');
  }

  private isSuperAdmin(user: DataAccessUserContext) {
    return user?.isSuperAdmin === true || Number(user?.isSuperAdmin || 0) === 1;
  }

  private removeUndefinedFields<T extends Record<string, any>>(value: T): Partial<T> {
    return Object.fromEntries(
      Object.entries(value).filter(([, item]) => item !== undefined),
    ) as Partial<T>;
  }

  private generateGroupCode() {
    return `grp_${Date.now().toString(36)}_${randomUUID().slice(0, 8)}`;
  }
}
