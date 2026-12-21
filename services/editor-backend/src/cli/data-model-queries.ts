import { BadRequestException, ForbiddenException, HttpException, Injectable, NotFoundException } from '@nestjs/common';
import type { cliDataModelQueryCreateSchema, cliDataModelQueryPlanSchema } from '@w3d/contracts/schemas';
import { DataSource, type EntityManager } from 'typeorm';
import type { z } from 'zod';
import { DataModel } from '../data-model/entities/model';
import { modelBase } from '../data-model/query/base';
import { DataModelService } from '../data-model/service';
import { ModelSourceService } from '../data-model/source';
import { modelConfig, modelFields, normalizeModelDefinition, record, type ModelDefinition } from '../data-model/types';
import { projectRequestHash } from '../projects/project-creation-requests';
import { apiModelProfileCatalog, managedHttpProfileConfig, resolveApiModelProfile } from './api-model-profiles';
import { modelParameters } from './data-models';
import type { CliCredential, CliQueryModelView, StoredDataModelQueryEffect } from './entities';
import { CliOperations } from './operations';
import { CliProjectAccess } from './project-access';
import { cliError } from './protocol';
import { prepareQueryParameters } from './query-parameters';

type CreateInput = z.infer<typeof cliDataModelQueryCreateSchema>;
type PlanInput = z.infer<typeof cliDataModelQueryPlanSchema>;
type Definition = CreateInput['definition']['query'];
const scope = 'data:query-definition';

function queryView(definition: ModelDefinition): CliQueryModelView {
  const profile = record(modelConfig(definition).cliApiEndpoint);
  return {
    name: definition.modelName, description: definition.description ?? null, enabled: definition.status === 1,
    type: definition.modelType, sourceId: definition.datasourceId, sourceKind: definition.sourceType || null,
    groupId: definition.groupId || null,
    endpoint: typeof profile.id === 'string' && typeof profile.name === 'string' ? { id: profile.id, name: profile.name } : null,
    fields: modelFields(definition).map(field => ({
      name: field.fieldName, label: field.fieldAlias || null, column: field.sourceField || field.fieldName,
      type: field.dataType || null, visible: field.visible !== false && field.visible !== 0,
    })),
    parameters: modelParameters(definition),
  };
}

function fieldConfig(fields: Definition['fields']) {
  const configured = fields.map((field, sortOrder) => {
    const column = 'column' in field ? field.column : field.path;
    return {
      fieldName: field.name ?? column, fieldAlias: field.label, sourceField: column,
      fieldType: field.role ?? 'DIMENSION', visible: field.visible ?? true, sortOrder,
    };
  });
  if (new Set(configured.map(field => field.fieldName)).size !== configured.length ||
      !configured.some(field => field.visible) ||
      configured.some(field => ['__proto__', 'constructor', 'prototype'].includes(field.fieldName))) {
    throw cliError(422, 'DATA_MODEL_FIELDS_INVALID', '输出字段名必须唯一，且至少一个可见');
  }
  return configured;
}

@Injectable()
export class CliDataModelQueries {
  constructor(
    private readonly db: DataSource, private readonly models: DataModelService, private readonly sources: ModelSourceService,
    private readonly operations: CliOperations, private readonly access: CliProjectAccess,
  ) {}

  async apiProfiles(key: CliCredential, projectId: string) {
    await this.access.require(key, projectId, scope);
    return { items: await apiModelProfileCatalog(this.db.manager, key.userId) };
  }

  async state(key: CliCredential, projectId: string, id: string) {
    await this.access.require(key, projectId, scope);
    const model = await this.owned(this.db.manager, key.userId, id);
    return { id, version: model.version, ...queryView(model.definition) };
  }

  create(principal: CliCredential, projectId: string, input: CreateInput) {
    return this.operations.runDataWrite(principal, projectId, 'data-model.create-query', input.operationId, input, async (key, manager) => {
      const { name, description, enabled, query } = input.definition;
      const user = { id: key.userId };
      const { patch } = await this.prepare(manager, user, query);
      const modelId = await this.models.create({
        ...patch, modelName: name, description, status: enabled === false ? 0 : 1,
      }, user, manager);
      return { action: 'data-model.create-query', status: 'succeeded', operationId: input.operationId, projectId, modelId, version: 1 };
    });
  }

  async plan(manager: EntityManager, ownerId: string, input: PlanInput): Promise<StoredDataModelQueryEffect> {
    return (await this.prepareUpdate(manager, ownerId, input)).effect;
  }

  async assertPlan(manager: EntityManager, ownerId: string, effect: StoredDataModelQueryEffect) {
    const checked = await this.prepareUpdate(manager, ownerId, effect);
    if (checked.effect.baselineHash !== effect.baselineHash) {
      throw cliError(409, 'DATA_MODEL_SOURCE_CHANGED', '来源配置或输出结构已变化，请重新预检');
    }
    return checked;
  }

  async apply(manager: EntityManager, ownerId: string, effect: StoredDataModelQueryEffect) {
    const { model, patch } = await this.assertPlan(manager, ownerId, effect);
    const version = await this.models.saveUpdate(model, patch, { id: ownerId }, manager);
    return { modelId: model.id, version };
  }

  private async prepareUpdate(manager: EntityManager, ownerId: string, input: Omit<PlanInput, 'projectId'>) {
    const { modelId, expectedVersion, changes } = input;
    const model = await this.owned(manager, ownerId, modelId, true);
    if (model.version !== expectedVersion) {
      throw cliError(409, 'DATA_MODEL_VERSION_CONFLICT', '数据模型已变更，请重新读取', { expectedVersion, currentVersion: model.version });
    }
    const previous = model.definition;
    const { patch: query, sourceHash } = await this.prepare(manager, { id: ownerId }, changes.query);
    const patch = {
      ...query, version: expectedVersion, databaseName: '', dimensionTables: [], tableRelations: [], factTable: '',
      modelName: changes.name ?? model.modelName, description: changes.description ?? previous.description,
      status: changes.enabled === undefined ? model.status : changes.enabled ? 1 : 0,
      groupId: model.datasourceId === query.datasourceId ? model.groupId : null,
    };
    const before = queryView(previous), next = queryView(normalizeModelDefinition(patch, previous));
    const effect: StoredDataModelQueryEffect = {
      action: 'data-model.configure-query', modelId, expectedVersion, changes, before, next,
      statementChanged: String(previous.sqlContent || previous.sqlStatement || modelConfig(previous).sqlContent || '') !== query.sqlContent,
      baselineHash: projectRequestHash({ previous, next, sourceHash }),
    };
    return { model, patch, effect };
  }

  private async owned(manager: EntityManager, ownerId: string, id: string, lock = false) {
    const model = await manager.findOne(DataModel, {
      where: { id, ownerId }, ...(lock && { lock: { mode: 'pessimistic_write' } }),
    });
    if (!model) throw cliError(404, 'RESOURCE_NOT_FOUND', '数据模型不存在或不可维护');
    if (model.shareType !== 'PRIVATE') throw cliError(409, 'DATA_MODEL_SHARED', '请在网页维护已共享的数据模型');
    if (model.modelType !== 'SQL' && model.modelType !== 'API') {
      throw cliError(409, 'DATA_MODEL_QUERY_UNAVAILABLE', '此命令适用于 SQL 和 API 数据模型');
    }
    return model;
  }

  private async prepare(manager: EntityManager, user: { id: string }, query: Definition) {
    const fields = fieldConfig(query.fields);
    const common = { sqlParameters: query.parameters, shareType: 'PRIVATE', modelType: query.type, fields };
    if (query.type === 'API') {
      const { item, source } = await resolveApiModelProfile(manager, user.id, query.endpointId, query.endpointRevision);
      const available = new Map(item.fields.map(field => [field.path, field]));
      if (fields.some(field => !available.has(field.sourceField)) ||
          query.parameters.some(p => !item.parameters.includes(p.name))) {
        throw cliError(422, 'API_MODEL_PROFILE_FIELDS_INVALID', '字段或参数未在 API 端点预设中声明');
      }
      const patch = {
        ...common, datasourceId: source.id, sourceType: 'httpSource', sqlContent: '',
        fields: fields.map(field => ({ ...field, dataType: available.get(field.sourceField)?.dataType })),
        modelConfig: {
          cliApiEndpoint: { id: item.id, name: item.name },
          httpConfig: managedHttpProfileConfig(item),
        },
      };
      prepareQueryParameters(query.parameters);
      return { patch, sourceHash: projectRequestHash([source.id, source.revision, query.endpointRevision]) };
    }
    const patch = { ...common, datasourceId: query.sourceId, sourceType: query.sourceKind, sqlContent: query.statement, modelConfig: {} };
    const definition = normalizeModelDefinition({ ...patch, modelName: '查询结构校验' });
    const parameters = prepareQueryParameters(query.parameters);
    try {
      const resolved = await this.sources.resolve(definition, user, manager);
      this.sources.assertReadOnlySource(definition, resolved);
      // 校验隐藏列时也请求字段元数据，保存时仍保留真实的显示状态。
      const { columns } = await this.sources.withConnection(definition, parameters, user, source =>
        modelBase({ ...definition, fields: fields.map(field => ({ ...field, visible: true })) }, parameters, source), resolved);
      const types = new Map(columns.map(column => [column.name, column.type]));
      return {
        patch: { ...patch, fields: fields.map(field => ({ ...field, dataType: types.get(field.fieldName) })) },
        sourceHash: projectRequestHash([resolved.source, columns.map(({ name, type, nullable, key }) => [name, type, nullable, key])]),
      };
    } catch (error) {
      if (error instanceof ForbiddenException || error instanceof NotFoundException) {
        throw cliError(404, 'RESOURCE_NOT_FOUND', '数据源不存在或不可见');
      }
      if (error instanceof HttpException && error.getStatus() !== 400) throw error;
      throw cliError(422, 'DATA_MODEL_SQL_INVALID', '只读 SQL、参数、结果字段或数据库连接未通过验证');
    }
  }
}
