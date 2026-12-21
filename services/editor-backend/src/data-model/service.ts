import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { DataSource, Repository, type EntityManager } from 'typeorm';
import type { QueryDeepPartialEntity } from 'typeorm/query-builder/QueryPartialEntity';
import type { DataAccessUserContext } from '../data-access/db-source.service';
import { UsersService } from '../users/users.service';
import { DataModel } from './entities/model';
import { DataModelGroup } from './entities/group';
import { ModelSourceService } from './source';
import {
  groupDefinitionSchema,
  jsonValue,
  modelFields,
  normalizeModelDefinition,
  parse,
  record,
  type ModelDefinition,
} from './types';

export const modelAdmin = (user: DataAccessUserContext) =>
  user.isSuperAdmin === true || Number(user.isSuperAdmin) === 1;
const modelJson = (value: ModelDefinition) =>
  value as unknown as QueryDeepPartialEntity<DataModel>['definition'];
const groupJson = (value: DataModelGroup['definition']) =>
  value as unknown as QueryDeepPartialEntity<DataModelGroup>['definition'];

@Injectable()
export class DataModelService {
  constructor(
    @InjectRepository(DataModel) private readonly models: Repository<DataModel>,
    @InjectRepository(DataModelGroup)
    private readonly groups: Repository<DataModelGroup>,
    private readonly database: DataSource,
    private readonly sources: ModelSourceService,
    private readonly users: UsersService,
  ) {}

  private readable(model: DataModel, user: DataAccessUserContext) {
    return (
      modelAdmin(user) ||
      model.ownerId === user.id ||
      model.shareType === 'PUBLIC' ||
      (model.shareType === 'CUSTOM' &&
        model.definition.sharedUserIds?.includes(user.id))
    );
  }
  assertWritable(model: { ownerId: string }, user: DataAccessUserContext) {
    if (!modelAdmin(user) && model.ownerId !== user.id)
      throw new ForbiddenException('只有所有者可以修改数据模型');
  }
  async entity(id: string, user: DataAccessUserContext, manager?: EntityManager) {
    const model = manager
      ? await manager.getRepository(DataModel).findOne({ where: { id }, lock: { mode: 'pessimistic_read' } })
      : await this.models.findOneBy({ id });
    if (!model) throw new NotFoundException('数据模型不存在');
    if (!this.readable(model, user))
      throw new ForbiddenException('无权限读取该数据模型');
    return model;
  }
  async actor(
    model: { ownerId: string },
    user: DataAccessUserContext,
  ): Promise<DataAccessUserContext> {
    if (model.ownerId === user.id) return user;
    const owner = await this.users.findById(model.ownerId);
    if (!owner || owner.status !== 1)
      throw new ForbiddenException('模型所有者当前不可用');
    return { id: owner.id, isSuperAdmin: owner.isSuperAdmin };
  }
  private async view(model: DataModel, user: DataAccessUserContext) {
    const group = model.groupId
      ? await this.groups.findOneBy({ id: model.groupId })
      : null;
    const editable = modelAdmin(user) || model.ownerId === user.id;
    const configuredParameters =
      model.modelType === 'API' && !editable
        ? jsonValue(model.definition.sqlParameters, '模型参数')
        : undefined;
    return {
      ...model.definition,
      ...(model.modelType === 'API' && !editable
        ? {
            modelConfig: {},
            fields: modelFields(model.definition),
            sqlParameters: Array.isArray(configuredParameters)
              ? configuredParameters.map((value) => {
                  const { name, type, required, description } = record(value);
                  return { name, type, required, description };
                })
              : [],
          }
        : {}),
      id: model.id,
      modelName: model.modelName,
      modelCode: model.modelCode,
      modelType: model.modelType,
      datasourceId: model.datasourceId,
      groupId: model.groupId || '',
      categoryId: model.categoryId,
      groupName: group?.groupName || '',
      ownerId: model.ownerId,
      shareType: model.shareType,
      status: model.status,
      version: model.version,
      editable,
      createTime: model.createdAt.toISOString(),
      updateTime: model.updatedAt.toISOString(),
    };
  }
  async detail(id: string, user: DataAccessUserContext) {
    return this.view(await this.entity(id, user), user);
  }
  async list(query: Record<string, unknown>, user: DataAccessUserContext) {
    const current = Math.max(
        1,
        Math.trunc(Number(query.pageNum ?? query.current) || 1),
      ),
      size = Math.min(
        1000,
        Math.max(1, Math.trunc(Number(query.pageSize ?? query.size) || 20)),
      );
    const builder = this.models.createQueryBuilder('model');
    if (!modelAdmin(user))
      builder.andWhere(
        '(model.ownerId = :reader OR model.shareType = :public OR (model.shareType = :custom AND JSON_CONTAINS(model.definition, :readerJson, :usersPath)))',
        {
          reader: user.id,
          public: 'PUBLIC',
          custom: 'CUSTOM',
          readerJson: JSON.stringify(user.id),
          usersPath: '$.sharedUserIds',
        },
      );
    if (query.modelName)
      builder.andWhere("model.modelName LIKE :name ESCAPE '!'", {
        name:
          '%' +
          String(query.modelName).replace(/[!%_]/g, (value) => '!' + value) +
          '%',
      });
    for (const key of [
      'modelCode',
      'modelType',
      'datasourceId',
      'groupId',
      'ownerId',
      'shareType',
      'status',
    ])
      if (query[key] !== undefined && query[key] !== '')
        builder.andWhere(`model.${key} = :${key}`, { [key]: query[key] });
    const [items, total] = await builder
      .orderBy('model.updatedAt', 'DESC')
      .addOrderBy('model.id', 'ASC')
      .skip((current - 1) * size)
      .take(size)
      .getManyAndCount();
    return {
      current,
      size,
      total,
      records: await Promise.all(items.map((model) => this.view(model, user))),
    };
  }

  private async assertGroup(definition: ModelDefinition, ownerId: string, manager?: EntityManager) {
    if (!definition.groupId) return;
    const group = await (manager?.getRepository(DataModelGroup) ?? this.groups).findOneBy({
      id: definition.groupId,
      ownerId,
      datasourceId: definition.datasourceId,
    });
    if (!group)
      throw new BadRequestException('模型分组不属于当前所有者和数据源');
  }
  async create(input: unknown, user: DataAccessUserContext, manager?: EntityManager) {
    const models = manager?.getRepository(DataModel) ?? this.models;
    const definition = normalizeModelDefinition(input),
      id = definition.id || randomUUID(),
      code = definition.modelCode || 'model_' + randomUUID().replace(/-/g, '');
    await this.sources.resolve(definition, user);
    await this.assertGroup(definition, user.id, manager);
    if (
      (await models.existsBy({ id })) ||
      (await models.existsBy({ ownerId: user.id, modelCode: code }))
    )
      throw new ConflictException('模型标识或编码已存在');
    const model = models.create({
      id,
      ownerId: user.id,
      modelCode: code,
      modelName: definition.modelName,
      modelType: definition.modelType,
      datasourceId: definition.datasourceId,
      groupId: definition.groupId || null,
      status: definition.status,
      shareType: definition.shareType,
      version: 1,
      definition: {
        ...definition,
        id,
        modelCode: code,
        version: 1,
        createBy: user.id,
        updateBy: user.id,
      },
    });
    try {
      const { definition: document, ...row } = model;
      await models.insert({ ...row, definition: modelJson(document) });
    } catch (error) {
      this.insertError(error);
    }
    return id;
  }
  async update(id: string, input: unknown, user: DataAccessUserContext) {
    await this.saveUpdate(await this.entity(id, user), input, user);
    return this.detail(id, user);
  }

  async saveUpdate(current: DataModel, input: unknown, user: DataAccessUserContext, manager?: EntityManager) {
    const { id } = current;
    const models = manager?.getRepository(DataModel) ?? this.models;
    this.assertWritable(current, user);
    const raw = record(input);
    if (raw.version !== undefined && raw.version !== current.version)
      this.conflict(Number(raw.version), current.version);
    const definition = normalizeModelDefinition(input, {
        ...current.definition,
        id: current.id,
        modelCode: current.modelCode,
        datasourceId: current.datasourceId,
        groupId: current.groupId || '',
        status: current.status as 0 | 1,
        shareType: current.shareType as ModelDefinition['shareType'],
        version: current.version,
      }),
      actor = await this.actor(current, user);
    await this.sources.resolve(definition, actor);
    await this.assertGroup(definition, current.ownerId, manager);
    const modelCode = definition.modelCode || current.modelCode;
    const duplicate = await models.findOneBy({
      ownerId: current.ownerId,
      modelCode,
    });
    if (duplicate && duplicate.id !== id)
      throw new ConflictException('模型编码已存在');
    const result = await models
      .createQueryBuilder()
      .update()
      .set({
        modelName: definition.modelName,
        modelCode,
        modelType: definition.modelType,
        datasourceId: definition.datasourceId,
        groupId: definition.groupId || null,
        status: definition.status,
        shareType: definition.shareType,
        definition: modelJson({
          ...definition,
          id,
          modelCode,
          version: current.version + 1,
          createBy: current.definition.createBy || current.ownerId,
          updateBy: user.id,
        }),
        version: () => 'version + 1',
      })
      .where('id = :id AND version = :version', {
        id,
        version: current.version,
      })
      .execute();
    if (!result.affected)
      this.conflict(current.version, (await this.entity(id, user, manager)).version);
    return current.version + 1;
  }
  private conflict(expected: number, current: number): never {
    throw new ConflictException({
      code: 'DATA_MODEL_VERSION_CONFLICT',
      expectedRevision: expected,
      currentRevision: current,
      message: '数据模型版本已变化，请重新读取后再保存',
    });
  }
  async remove(id: string, user: DataAccessUserContext) {
    const model = await this.entity(id, user);
    this.assertWritable(model, user);
    await this.models.remove(model);
  }
  async status(id: string, value: unknown, user: DataAccessUserContext) {
    const status = Number(value);
    if (status !== 0 && status !== 1)
      throw new BadRequestException('模型状态需要 0 或 1');
    return this.update(id, { status }, user);
  }

  private async groupEntity(id: string, user: DataAccessUserContext) {
    const group = await this.groups.findOneBy({ id });
    if (!group) throw new NotFoundException('模型分组不存在');
    this.assertWritable(group, user);
    return group;
  }
  private groupView(group: DataModelGroup, count = 0) {
    return {
      ...group.definition,
      id: group.id,
      ownerId: group.ownerId,
      groupName: group.groupName,
      datasourceId: group.datasourceId,
      sortOrder: group.sortOrder,
      modelCount: count,
      createTime: group.createdAt.toISOString(),
      updateTime: group.updatedAt.toISOString(),
    };
  }
  async groupList(datasourceId: string, user: DataAccessUserContext) {
    const items = await this.groups.find({
      where: {
        ...(modelAdmin(user) ? {} : { ownerId: user.id }),
        ...(datasourceId ? { datasourceId } : {}),
      },
      order: { sortOrder: 'ASC', createdAt: 'ASC' },
    });
    return Promise.all(
      items.map(async (group) =>
        this.groupView(group, await this.models.countBy({ groupId: group.id })),
      ),
    );
  }
  async groupDetail(id: string, user: DataAccessUserContext) {
    return this.groupView(
      await this.groupEntity(id, user),
      await this.models.countBy({ groupId: id }),
    );
  }
  async groupSave(input: unknown, user: DataAccessUserContext, update = false) {
    const raw = record(input),
      current = update
        ? await this.groupEntity(String(raw.id || ''), user)
        : null;
    const definition = parse(groupDefinitionSchema, {
      ...current?.definition,
      ...raw,
    });
    await this.sources.resolve(
      { datasourceId: definition.datasourceId },
      current ? await this.actor(current, user) : user,
    );
    const ownerId = current?.ownerId || user.id,
      duplicate = await this.groups.findOneBy({
        ownerId,
        datasourceId: definition.datasourceId,
        groupName: definition.groupName,
      });
    if (duplicate && duplicate.id !== current?.id)
      throw new ConflictException('当前来源中已存在同名分组');
    if (
      current &&
      current.datasourceId !== definition.datasourceId &&
      (await this.models.existsBy({ groupId: current.id }))
    )
      throw new BadRequestException('包含模型的分组不能切换数据源');
    const group = this.groups.create({
      ...current,
      id: current?.id || definition.id || randomUUID(),
      ownerId,
      datasourceId: definition.datasourceId,
      groupName: definition.groupName,
      sortOrder: definition.sortOrder,
      definition: {
        ...definition,
        createBy: current?.definition.createBy || ownerId,
        updateBy: user.id,
      },
    });
    if (current) {
      const result = await this.groups.update(
        { id: current.id, ownerId },
        {
          datasourceId: group.datasourceId,
          groupName: group.groupName,
          sortOrder: group.sortOrder,
          definition: groupJson(group.definition),
        },
      );
      if (!result.affected) throw new NotFoundException('模型分组已被移除');
    } else {
      try {
        const { definition: document, ...row } = group;
        await this.groups.insert({ ...row, definition: groupJson(document) });
      } catch (error) {
        this.insertError(error);
      }
    }
    return group.id;
  }
  private insertError(error: unknown): never {
    if (
      record(error).code === 'ER_DUP_ENTRY' ||
      record(record(error).driverError).code === 'ER_DUP_ENTRY'
    )
      throw new ConflictException('模型或分组的标识、编码已存在');
    throw error;
  }
  async groupRemove(id: string, user: DataAccessUserContext) {
    const group = await this.groupEntity(id, user);
    await this.database.transaction(async (manager) => {
      await manager
        .createQueryBuilder()
        .update(DataModel)
        .set({ groupId: null, version: () => 'version + 1' })
        .where('groupId = :id', { id })
        .execute();
      await manager.remove(DataModelGroup, group);
    });
  }
}
