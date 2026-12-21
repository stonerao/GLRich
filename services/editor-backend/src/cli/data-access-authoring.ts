import { BadRequestException, Injectable } from '@nestjs/common';
import type { cliDataAccessCreateSchema, cliDataAccessUpdatePlanSchema } from '@w3d/contracts/schemas';
import { randomUUID } from 'node:crypto';
import type { EntityManager } from 'typeorm';
import type { z } from 'zod';
import { DataAccessService } from '../data-access/data-access.service';
import type { UpdateDataAccessDto } from '../data-access/dto/data-access.dto';
import { DataAccess } from '../data-access/entities/data-access.entity';
import { DbSource } from '../data-access/entities/db-source.entity';
import { FileSource } from '../data-access/entities/file-source.entity';
import { ModelSourceService } from '../data-model/source';
import { normalizeModelDefinition } from '../data-model/types';
import { projectRequestHash } from '../projects/project-creation-requests';
import { CliDataAccess, dataAccessManagementRevision, dataAccessView, dataAccessWriteResult, isDataAccessPathField } from './data-access';
import type { CliCredential, StoredDataAccessUpdateEffect } from './entities';
import { CliOperations } from './operations';
import { cliError } from './protocol';

type CreateInput = z.infer<typeof cliDataAccessCreateSchema>;
type UpdatePlan = z.infer<typeof cliDataAccessUpdatePlanSchema>;
type TableInput = CreateInput['definition']['table'];

@Injectable()
export class CliDataAccessAuthoring {
  constructor(
    private readonly records: CliDataAccess, private readonly accesses: DataAccessService,
    private readonly sources: ModelSourceService, private readonly operations: CliOperations,
  ) {}

  create(principal: CliCredential, projectId: string, input: CreateInput) {
    return this.operations.runDataWrite(principal, projectId, 'data-access.create', input.operationId, input, async (key, manager) => {
      const { name, remark, resultType, table } = input.definition;
      const { dto } = await this.prepareTable(manager, key.userId, table);
      const { id } = await this.accesses.create({
        ...dto, accessName: name, accessCode: 'cli_' + randomUUID().replace(/-/g, ''), remark, resultType,
      }, { id: key.userId }, manager);
      const saved = await manager.findOneByOrFail(DataAccess, { id });
      return { action: 'data-access.create', status: 'succeeded', operationId: input.operationId, projectId, ...dataAccessWriteResult(saved) };
    });
  }

  async planUpdate(manager: EntityManager, ownerId: string, input: UpdatePlan): Promise<StoredDataAccessUpdateEffect> {
    const { action, accessId, expectedRevision, changes } = input;
    const { entity, before, next, baselineHash } = await this.prepareUpdate(manager, ownerId, accessId, expectedRevision, changes);
    return { action, accessId, accessCode: entity.accessCode, expectedRevision, before, next, changes, baselineHash };
  }

  async assertPlan(manager: EntityManager, ownerId: string, effect: StoredDataAccessUpdateEffect) {
    const checked = await this.prepareUpdate(manager, ownerId, effect.accessId, effect.expectedRevision, effect.changes);
    if (checked.baselineHash !== effect.baselineHash) {
      throw cliError(409, 'DATA_ACCESS_SOURCE_CHANGED', '目标来源或字段定义已变化，请重新预检');
    }
    return checked;
  }

  async applyUpdate(manager: EntityManager, ownerId: string, effect: StoredDataAccessUpdateEffect) {
    const { entity, dto } = await this.assertPlan(manager, ownerId, effect);
    await this.accesses.saveUpdate(entity, dto, { id: ownerId }, manager);
    return dataAccessWriteResult(await manager.findOneByOrFail(DataAccess, { id: entity.id }));
  }

  private async prepareUpdate(manager: EntityManager, ownerId: string, accessId: string, expectedRevision: string, changes: UpdatePlan['changes']) {
    const entity = await this.records.manageable(ownerId, accessId, manager);
    const currentRevision = dataAccessManagementRevision(entity);
    if (currentRevision !== expectedRevision) {
      throw cliError(409, 'DATA_ACCESS_REVISION_CONFLICT', '接入已变更，请重新读取管理视图', {
        expectedManagementRevision: expectedRevision, currentManagementRevision: currentRevision,
      });
    }
    const { name, remark, resultType, enabled, table } = changes;
    const prepared = table ? await this.prepareTable(manager, ownerId, table) : null;
    const dto: UpdateDataAccessDto = {
      ...prepared?.dto,
      ...(name !== undefined ? { accessName: name } : {}),
      ...(remark !== undefined ? { remark } : {}),
      ...(resultType !== undefined ? { resultType } : {}),
      ...(enabled !== undefined ? { status: enabled ? 1 : 0 } : {}),
    };
    if (prepared && (entity.sourceType !== dto.sourceType || (entity.fileSourceId || '') !== dto.fileSourceId || (entity.dbCode || '') !== dto.dbCode)) dto.folderId = null;
    const before = dataAccessView(entity), next = dataAccessView({ ...entity, ...dto });
    const baselineHash = projectRequestHash({ before, next, sourceHash: prepared?.sourceHash });
    return { entity, dto, before, next, baselineHash };
  }

  private async prepareTable(manager: EntityManager, ownerId: string, input: TableInput) {
    const { sourceKind, sourceId, name, fields, parameters } = input;
    const where = { id: sourceId, ownerId }, lock = { mode: 'pessimistic_read' as const };
    const source = sourceKind === 'db' ? await manager.findOne(DbSource, { where, lock }) : await manager.findOne(FileSource, { where, lock });
    if (!source) throw cliError(404, 'RESOURCE_NOT_FOUND', '只能配置本人所有的数据源');
    if (source.status !== 1) throw cliError(409, 'DATA_SOURCE_DISABLED', '所选数据源已停用');
    const outputNames = fields.map(field => field.alias ?? field.column);
    const paramNames = parameters.map(parameter => parameter.column);
    if (outputNames.some(value => !isDataAccessPathField(value)) || new Set(outputNames).size !== outputNames.length) {
      throw cliError(422, 'DATA_ACCESS_FIELDS_INVALID', '输出字段需要标识符形式的唯一名称');
    }
    if (paramNames.some(value => !isDataAccessPathField(value) || value === 'page' || value === 'pageSize') || new Set(paramNames).size !== paramNames.length) {
      throw cliError(422, 'DATA_ACCESS_PARAMETER_INVALID', '筛选参数需要唯一的普通字段名');
    }

    const user = { id: ownerId };
    const definition = normalizeModelDefinition({ modelName: '数据接入字段', modelType: 'DETAIL', datasourceId: sourceId, sourceType: sourceKind });
    try {
      const tables = await this.sources.tables({ ...definition, qualified: true }, user);
      if (!tables.includes(name)) throw cliError(422, 'DATA_SOURCE_TABLE_NOT_FOUND', '数据源未声明目标表');
      const columns = await this.sources.withConnection(definition, {}, user, connection => connection.columns(name));
      const byName = new Map(columns.map(column => [column.name, column.type]));
      const columnType = (column: string) => {
        const type = byName.get(column);
        if (!type) throw cliError(422, 'DATA_ACCESS_FIELD_UNAVAILABLE', '数据源未声明目标字段', { field: column });
        return type;
      };
      return {
        sourceHash: projectRequestHash([source, source.updatedAt.toISOString()]),
        dto: {
          mode: 'table', sourceType: sourceKind, tableName: name,
          dbCode: 'dbCode' in source ? source.dbCode : '',
          fileSourceId: sourceKind === 'file' ? sourceId : '',
          physicalTableName: sourceKind === 'file' ? name : '',
          outputFields: fields.map(({ column, alias }) => ({ name: column, alias, type: columnType(column) })),
          inputParams: parameters.map(({ column, required }) => ({ name: column, type: columnType(column), required })),
        },
      };
    } catch (error) {
      if (error instanceof BadRequestException) throw cliError(422, 'DATA_ACCESS_CONFIG_INVALID', '所选表结构无法用于固定数据接入');
      throw error;
    }
  }
}
