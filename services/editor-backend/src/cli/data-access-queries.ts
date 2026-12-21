import { Injectable } from '@nestjs/common';
import type { cliDataAccessQueryCreateSchema, cliDataAccessQueryPlanSchema } from '@w3d/contracts/schemas';
import { randomUUID } from 'node:crypto';
import { DataSource, type EntityManager } from 'typeorm';
import type { z } from 'zod';
import { getDatabaseAdapter } from '../data-access/adapters/database-adapter.registry';
import { DataAccessService } from '../data-access/data-access.service';
import type { UpdateDataAccessDto } from '../data-access/dto/data-access.dto';
import { DataAccess } from '../data-access/entities/data-access.entity';
import { DbSource } from '../data-access/entities/db-source.entity';
import { compileManagedAccessSql, isManagedQueryAccess, managedQueryFingerprint, managedQuerySigningKey } from '../data-access/managed-query';
import { isDirectDataAccess } from '../data-access/runtime-reference';
import { projectRequestHash } from '../projects/project-creation-requests';
import { apiModelProfileCatalog, managedHttpProfileConfig, resolveApiModelProfile } from './api-model-profiles';
import { dataAccessManagementRevision, dataAccessView, dataAccessWriteResult, isDataAccessPathField, isQueryDataAccess } from './data-access';
import type { CliCredential, StoredDataAccessQueryEffect } from './entities';
import { CliOperations } from './operations';
import { CliProjectAccess } from './project-access';
import { cliError } from './protocol';
import { prepareQueryParameters } from './query-parameters';

type Create = z.infer<typeof cliDataAccessQueryCreateSchema>;
type Plan = z.infer<typeof cliDataAccessQueryPlanSchema>;
type Query = Create['definition']['query'];
const scope = 'data-access:query-definition';

function signedBlueprint(access: DataAccess) {
  const key = managedQuerySigningKey();
  if (!key) throw cliError(503, 'DATA_ACCESS_QUERY_UNAVAILABLE', '实例暂不能配置受管查询');
  return { ...access.blueprintData, cliQueryAuthority: managedQueryFingerprint(access, key) };
}

@Injectable()
export class CliDataAccessQueries {
  constructor(
    private readonly db: DataSource, private readonly service: DataAccessService,
    private readonly access: CliProjectAccess, private readonly operations: CliOperations,
  ) {}

  async apiProfiles(key: CliCredential, projectId: string) {
    await this.access.require(key, projectId, scope);
    return { items: await apiModelProfileCatalog(this.db.manager, key.userId) };
  }

  async state(key: CliCredential, projectId: string, id: string) {
    await this.access.require(key, projectId, scope);
    const entity = await this.owned(this.db.manager, key.userId, id);
    return { ...dataAccessWriteResult(entity), ...dataAccessView(entity), fixed: isManagedQueryAccess(entity) };
  }

  create(principal: CliCredential, projectId: string, input: Create) {
    return this.operations.runDataWrite(principal, projectId, 'data-access.create-query', input.operationId, input, async (key, manager) => {
      const { name, remark, resultType = 'list', query } = input.definition;
      const { dto } = await this.prepare(manager, key.userId, query);
      const accessCode = 'cli_' + randomUUID().replace(/-/g, '');
      const fields = { ...dto, accessCode, accessName: name, remark, resultType };
      const entity = Object.assign(new DataAccess(), fields, { ownerId: key.userId });
      const saved = await this.service.create({ ...fields, blueprintData: signedBlueprint(entity) }, { id: key.userId }, manager);
      return { action: 'data-access.create-query', status: 'succeeded', operationId: input.operationId, projectId, ...dataAccessWriteResult(saved) };
    });
  }

  async plan(manager: EntityManager, ownerId: string, input: Plan): Promise<StoredDataAccessQueryEffect> {
    return (await this.prepareUpdate(manager, ownerId, input)).effect;
  }

  async assertPlan(manager: EntityManager, ownerId: string, effect: StoredDataAccessQueryEffect) {
    const checked = await this.prepareUpdate(manager, ownerId, effect);
    if (checked.effect.baselineHash !== effect.baselineHash) {
      throw cliError(409, 'DATA_ACCESS_SOURCE_CHANGED', '来源或查询输出已变化，请重新预检');
    }
    return checked;
  }

  async apply(manager: EntityManager, ownerId: string, effect: StoredDataAccessQueryEffect) {
    const { entity, dto } = await this.assertPlan(manager, ownerId, effect);
    return dataAccessWriteResult(await this.service.saveUpdate(entity, dto, { id: ownerId }, manager));
  }

  private async owned(manager: EntityManager, ownerId: string, id: string, lock = false) {
    const access = await manager.findOne(DataAccess, {
      where: { id, ownerId }, ...(lock && { lock: { mode: 'pessimistic_write' } }),
    });
    if (!access) throw cliError(404, 'RESOURCE_NOT_FOUND', '找不到可维护的本人数据接入');
    if (!isQueryDataAccess(access) || !isDirectDataAccess(access)) {
      throw cliError(409, 'DATA_ACCESS_QUERY_UNAVAILABLE', '此入口用于直接 SQL 和 HTTP 接入');
    }
    return access;
  }

  private async prepareUpdate(manager: EntityManager, ownerId: string, input: Omit<Plan, 'projectId'>) {
    const { accessId, expectedRevision, changes } = input;
    const entity = await this.owned(manager, ownerId, accessId, true);
    const currentRevision = dataAccessManagementRevision(entity);
    if (currentRevision !== expectedRevision) {
      throw cliError(409, 'DATA_ACCESS_REVISION_CONFLICT', '接入已变化，请重新读取配置', {
        expectedManagementRevision: expectedRevision, currentManagementRevision: currentRevision,
      });
    }
    const { dto: query, sourceHash } = await this.prepare(manager, ownerId, changes.query);
    const sameSource = query.sourceType === entity.sourceType && (query.sourceType === 'http'
      ? query.httpConfig?.sourceId === entity.httpConfig?.sourceId : query.dbCode === entity.dbCode);
    const { cliEndpoint: _endpoint, cliQueryAuthority: _signature, ...layout } = entity.blueprintData ?? {};
    const dto: UpdateDataAccessDto = {
      ...query, accessName: changes.name ?? entity.accessName,
      ...(changes.remark !== undefined && { remark: changes.remark }),
      resultType: changes.resultType ?? entity.resultType,
      status: changes.enabled === undefined ? entity.status : changes.enabled ? 1 : 0,
      folderId: sameSource ? entity.folderId : null,
      blueprintData: { ...layout, ...query.blueprintData },
    };
    const prospective = Object.assign(new DataAccess(), entity, dto);
    dto.blueprintData = signedBlueprint(prospective);
    const before = dataAccessView(entity), next = dataAccessView(prospective);
    const effect: StoredDataAccessQueryEffect = {
      action: 'data-access.configure-query', accessId, accessCode: entity.accessCode, expectedRevision, changes, before, next,
      baselineHash: projectRequestHash([expectedRevision, next, sourceHash]),
    };
    return { entity, dto, effect };
  }

  private async prepare(manager: EntityManager, ownerId: string, query: Query) {
    const fields = query.fields.map(field => ({ name: 'column' in field ? field.column : field.path, alias: field.alias }));
    const names = fields.map(field => field.alias ?? field.name);
    if (new Set(names).size !== names.length || names.some(name => !isDataAccessPathField(name))) {
      throw cliError(422, 'DATA_ACCESS_FIELDS_INVALID', '输出字段需要标识符形式的唯一名称');
    }
    if (query.parameters.some(({ name }) => ['page', 'pagesize'].includes(name.toLowerCase()))) {
      throw cliError(422, 'DATA_ACCESS_PARAMETER_INVALID', '查询参数不能使用表格分页保留名');
    }
    const parameters = prepareQueryParameters(query.parameters);
    const common = { inputParams: query.parameters, tableName: '', fileSourceId: '', physicalTableName: '' };
    if (query.type === 'HTTP') {
      const { item, source } = await resolveApiModelProfile(manager, ownerId, query.endpointId, query.endpointRevision);
      const available = new Map(item.fields.map(field => [field.path, field]));
      if (fields.some(field => !available.has(field.name)) || query.parameters.some(p => !item.parameters.includes(p.name))) {
        throw cliError(422, 'API_MODEL_PROFILE_FIELDS_INVALID', '字段或参数未在端点预设中声明');
      }
      return {
        dto: {
          ...common, mode: 'table', sourceType: 'http' as const, dbCode: '', sqlText: '',
          httpConfig: managedHttpProfileConfig(item),
          outputFields: fields.map(field => ({ ...field, type: available.get(field.name)?.dataType })),
          blueprintData: { cliEndpoint: { id: item.id, name: item.name } },
        },
        sourceHash: projectRequestHash([source.id, source.revision, query.endpointRevision]),
      };
    }
    if (Buffer.byteLength(query.statement) > 65_535) throw cliError(422, 'DATA_ACCESS_SQL_INVALID', 'SQL 语句超出字节限制');
    const source = await manager.findOne(DbSource, {
      where: { id: query.sourceId, ownerId, status: 1 }, lock: { mode: 'pessimistic_read' },
    });
    if (!source) throw cliError(404, 'RESOURCE_NOT_FOUND', '找不到已启用的本人数据库来源');
    const adapter = getDatabaseAdapter(source.dbType);
    try {
      const { table, params } = compileManagedAccessSql(query.statement, parameters, adapter);
      const connection = await adapter.connect(source, { analysis: true });
      try {
        if (!connection.describeQuery) throw new Error('Database metadata unavailable');
        const columns = await connection.describeQuery('SELECT * FROM ' + table + ' WHERE 1 = 0', params);
        const available = new Map(columns.map(column => [column.name, column.type]));
        if (available.size !== columns.length || fields.some(field => !available.has(field.name))) throw new Error('Invalid output shape');
        return {
          dto: {
            ...common, mode: 'sql', sourceType: 'db' as const, dbCode: source.dbCode, sqlText: query.statement, httpConfig: {},
            outputFields: fields.map(field => ({ ...field, type: available.get(field.name) })),
            blueprintData: {},
          },
          sourceHash: projectRequestHash([source, columns.map(({ name, type, nullable, key }) => [name, type, nullable, key])]),
        };
      } finally {
        await connection.close();
      }
    } catch {
      throw cliError(422, 'DATA_ACCESS_SQL_INVALID', '只读 SQL、字段、参数或连接未通过验证');
    }
  }
}
