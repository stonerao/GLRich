import { BadRequestException, ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DataSource, EntityManager, In } from 'typeorm';
import type { QueryDeepPartialEntity } from 'typeorm/query-builder/QueryPartialEntity';
import { DataModelGroup } from '../../data-model/entities/group';
import { DataModel } from '../../data-model/entities/model';
import { normalizeModelDefinition, parse, record } from '../../data-model/types';
import { User } from '../../users/entities/user.entity';
import type { DataAccessUserContext } from '../db-source.service';
import { normalizeDbType } from '../db-types';
import { DbSource } from '../entities/db-source.entity';
import {
  applyRequest, archiveVersion, exportPortableModel, exportRequest, normalizePackage,
  portableGroup, portableSource, previewRequest,
} from './contract';
import { planImport, sourceRevision, type SourcePlan } from './plan';

@Injectable()
export class DbSourceTransferService {
  constructor(private readonly database: DataSource) {}

  async exportPackage(input: unknown, user: DataAccessUserContext) {
    const { ids, includeModels } = parse(exportRequest, input);
    const selected = [...new Set(ids)];
    const manager = this.database.manager;
    const visible = await manager.find(DbSource, { where: {
      id: In(selected), ...(Number(user.isSuperAdmin) === 1 ? {} : { ownerId: user.id }),
    } });
    if (visible.length !== selected.length)
      throw new ForbiddenException('选中的数据库来源已经移除或超出权限范围');
    const byId = new Map(visible.map(source => [source.id, source]));
    const scope = { datasourceId: In(selected) };
    const [groups, models] = includeModels ? await Promise.all([
      manager.find(DataModelGroup, { where: scope, order: { sortOrder: 'ASC', groupName: 'ASC' } }),
      manager.find(DataModel, { where: scope, order: { modelCode: 'ASC' } }),
    ]) : [[], []];
    const sources = selected.map(id => {
      const source = byId.get(id)!;
      const ownedGroups = groups.filter(group => group.datasourceId === id && group.ownerId === source.ownerId);
      const groupById = new Map(ownedGroups.map(group => [group.id, group.groupName]));
      return parse(portableSource, {
        sourceRef: id,
        connection: { ...source, dbType: normalizeDbType(source.dbType) },
        groups: ownedGroups.map(group => parse(portableGroup, {
          groupName: group.groupName, description: group.definition.description, sortOrder: group.sortOrder,
        })),
        models: models.filter(model => model.datasourceId === id && model.ownerId === source.ownerId && model.modelType !== 'API')
          .map(model => exportPortableModel({
            ...model.definition, modelCode: model.modelCode, modelName: model.modelName,
            modelType: model.modelType as DataModel['definition']['modelType'], status: model.status as 0 | 1,
          }, model.groupId ? groupById.get(model.groupId) : undefined)),
      });
    });
    return { schemaVersion: archiveVersion, sources };
  }

  async preview(input: unknown, user: DataAccessUserContext) {
    const request = normalizePackage(parse(previewRequest, input));
    const { rows, fingerprint } = await planImport(request, this.database.manager, user.id);
    return { rows, fingerprint };
  }

  async apply(input: unknown, user: DataAccessUserContext) {
    const request = parse(applyRequest, input);
    normalizePackage(request);
    const passwords = new Map(request.credentials.map(entry => [entry.sourceRef, entry.password]));
    if (passwords.size !== request.credentials.length)
      throw new BadRequestException('同一个来源只允许填写一份连接密码');
    try {
      return await this.database.transaction(async manager => {
        const owner = await manager.findOne(User, {
          select: { id: true }, where: { id: user.id }, lock: { mode: 'pessimistic_write' },
        });
        if (!owner) throw new ForbiddenException('当前账号不可用');
        const plan = await planImport(request, manager, user.id);
        if (request.fingerprint !== plan.fingerprint) this.conflict();
        const items = plan.items.filter(item => item.action !== 'skip');
        if (items.some(item => !passwords.has(item.source.sourceRef)))
          throw new BadRequestException('请为每个将导入的来源填写连接密码');
        const imported: { sourceRef: string; id: string; dbCode: string }[] = [];
        for (const item of items) {
          const id = await this.saveSource(manager, item, user.id, passwords.get(item.source.sourceRef)!);
          const groups = await this.saveGroups(manager, item, user.id, id);
          for (const model of item.models) {
            if (model.action !== 'skip') await this.saveModel(manager, model, user.id, id, item.source.connection.dbType, groups);
          }
          imported.push({ sourceRef: item.source.sourceRef, id, dbCode: item.code });
        }
        return { rows: plan.rows, imported };
      });
    } catch (error) {
      const code = record(error).code ?? record(record(error).driverError).code;
      if (['ER_DUP_ENTRY', 'ER_LOCK_DEADLOCK', 'ER_LOCK_WAIT_TIMEOUT'].includes(code)) this.conflict();
      throw error;
    }
  }

  private conflict(): never {
    throw new ConflictException('当前来源或模型已变化，请重新预检查');
  }

  private async saveSource(manager: EntityManager, item: SourcePlan, ownerId: string, password: string) {
    const payload = { ...item.source.connection, dbCode: item.code, remark: item.source.connection.remark ?? '', password };
    const current = item.current;
    if (!current) return (await manager.save(DbSource, { ...payload, ownerId })).id;
    const where = { id: current.id, ownerId };
    const locked = await manager.findOne(DbSource, { where, lock: { mode: 'pessimistic_write' } });
    // MySQL 的 DATETIME(6) 读成 Date 后会丢失微秒，比较锁内快照可保留覆盖检查。
    if (!locked || locked.password !== current.password || JSON.stringify(sourceRevision(locked)) !== JSON.stringify(sourceRevision(current)))
      this.conflict();
    const updated = await manager.update(DbSource, where, payload);
    if (updated.affected !== 1) this.conflict();
    return current.id;
  }

  private async saveGroups(manager: EntityManager, item: SourcePlan, ownerId: string, datasourceId: string) {
    const ids = new Map<string, string>();
    for (const incoming of item.source.groups) {
      const saved = item.groups.get(incoming.groupName);
      if (saved) {
        const existing = await manager.findOne(DataModelGroup, {
          select: { id: true }, where: { id: saved.id, ownerId, datasourceId, groupName: saved.groupName },
          lock: { mode: 'pessimistic_read' },
        });
        if (!existing) this.conflict();
        ids.set(incoming.groupName, existing.id);
      } else {
        const id = randomUUID(), { groupName, sortOrder } = incoming;
        await manager.insert(DataModelGroup, {
          id, datasourceId, ownerId, groupName, sortOrder,
          definition: { ...incoming, id, datasourceId, createBy: ownerId, updateBy: ownerId },
        });
        ids.set(groupName, id);
      }
    }
    return ids;
  }

  private async saveModel(
    manager: EntityManager, item: SourcePlan['models'][number], ownerId: string,
    datasourceId: string, dbType: string, groups: Map<string, string>,
  ) {
    const current = item.current, id = current?.id ?? randomUUID(), version = (current?.version ?? 0) + 1;
    const { groupName, ...portable } = item.model;
    const groupId = groupName ? groups.get(groupName)! : null;
    const definition = normalizeModelDefinition({
      ...portable, id, modelCode: item.code, datasourceId, groupId, version, sourceType: 'db',
      datasourceType: dbType === 'mssql' ? 'SQLSERVER' : dbType.toUpperCase(),
      shareType: current?.shareType ?? 'PRIVATE', sharedUserIds: current?.definition.sharedUserIds,
      createBy: current?.definition.createBy ?? ownerId, updateBy: ownerId,
    });
    const payload = { modelCode: item.code, datasourceId, groupId, version,
      modelName: definition.modelName, modelType: definition.modelType, status: definition.status, shareType: definition.shareType,
      definition: definition as unknown as QueryDeepPartialEntity<DataModel>['definition'],
    };
    if (!current) {
      await manager.insert(DataModel, { ...payload, id, ownerId });
      return;
    }
    const saved = await manager.update(DataModel, { id, ownerId, datasourceId, version: current.version }, payload);
    if (saved.affected !== 1) this.conflict();
  }
}
