import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import type { cliDataModelCreateSchema, cliDataModelGraphPlanSchema, cliDataModelUpdateSchema } from '@w3d/contracts/schemas';
import type { EntityManager } from 'typeorm';
import type { z } from 'zod';
import { DataModel } from '../data-model/entities/model';
import { modelBase } from '../data-model/query/base';
import { DataModelService } from '../data-model/service';
import { ModelSourceService } from '../data-model/source';
import { modelFields, modelGraph, normalizeModelDefinition, record, type ModelDefinition } from '../data-model/types';
import { projectRequestHash } from '../projects/project-creation-requests';
import { modelParameters } from './data-models';
import type { CliCredential, CliModelGraphView, StoredDataModelGraphUpdateEffect } from './entities';
import { CliOperations } from './operations';
import { CliProjectAccess } from './project-access';
import { cliError } from './protocol';

type CreateInput = z.infer<typeof cliDataModelCreateSchema>;
type UpdateInput = z.infer<typeof cliDataModelUpdateSchema>;
type GraphPlan = z.infer<typeof cliDataModelGraphPlanSchema>;
type GraphInput = CreateInput['definition']['graph'];

function metadata({ name, description, enabled }: UpdateInput['changes']) {
  return {
    ...(name !== undefined ? { modelName: name } : {}),
    ...(description !== undefined ? { description } : {}),
    ...(enabled !== undefined ? { status: enabled ? 1 : 0 } : {}),
  };
}

function graphView(definition: ModelDefinition): CliModelGraphView {
  const { table, relations } = modelGraph(definition);
  const joins = Array.isArray(relations) ? relations.map(record).map(relation => ({
    table: String(relation.dimensionTable || ''), column: String(relation.dimensionTableField || ''),
    fromTable: String(relation.factTable || relation.sourceTable || table), fromColumn: String(relation.factTableField || ''),
    type: String(relation.joinType || 'LEFT').toUpperCase(),
  })) : [];
  return {
    name: definition.modelName, description: definition.description ?? null, enabled: definition.status === 1,
    type: definition.modelType, sourceId: definition.datasourceId, sourceKind: definition.sourceType || null,
    database: definition.databaseName || null, groupId: definition.groupId || null, table, joins,
    fields: modelFields(definition).map(field => ({
      name: field.fieldName, label: field.fieldAlias || null, table: field.sourceTable || table,
      column: field.sourceField || field.fieldName, type: field.dataType || null, role: field.fieldType,
      aggregation: field.aggregationType || null, calculated: field.fieldType === 'CALCULATED' || Boolean(field.isCalculated),
      visible: field.visible !== false && field.visible !== 0,
    })),
    parameters: modelParameters(definition),
  };
}

@Injectable()
export class CliDataModelAuthoring {
  constructor(
    private readonly models: DataModelService, private readonly sources: ModelSourceService,
    private readonly operations: CliOperations, private readonly access: CliProjectAccess,
  ) {}

  create(principal: CliCredential, projectId: string, input: CreateInput) {
    return this.operations.runDataWrite(principal, projectId, 'data-model.create', input.operationId, input, async (key, manager) => {
      const user = { id: key.userId };
      const { patch } = await this.prepareGraph(input.definition.graph, user, manager);
      const modelId = await this.models.create({ ...metadata(input.definition), ...patch }, user, manager);
      return { action: 'data-model.create', status: 'succeeded', operationId: input.operationId, projectId, modelId, version: 1 };
    });
  }

  update(principal: CliCredential, projectId: string, modelId: string, input: UpdateInput) {
    return this.operations.runDataWrite(principal, projectId, 'data-model.update', input.operationId, { modelId, ...input }, async (key, manager) => {
      const model = await manager.getRepository(DataModel).findOne({
        where: { id: modelId, ownerId: key.userId }, lock: { mode: 'pessimistic_write' },
      });
      this.assertEditable(model, key.userId, input.expectedVersion);
      const version = await this.models.saveUpdate(model, { ...metadata(input.changes), version: input.expectedVersion }, { id: key.userId }, manager);
      return { action: 'data-model.update', status: 'succeeded', operationId: input.operationId, projectId, modelId, version };
    });
  }

  async managed(key: CliCredential, projectId: string, id: string) {
    await this.access.require(key, projectId, 'data:manage');
    let model: DataModel;
    try {
      model = await this.models.entity(id, { id: key.userId });
    } catch (error) {
      if (error instanceof ForbiddenException) throw cliError(404, 'RESOURCE_NOT_FOUND', '数据模型不存在或不可维护');
      throw error;
    }
    this.assertEditable(model, key.userId);
    const current = this.graphDefinition(model);
    return { id, version: model.version, ...graphView(current) };
  }

  async planGraphUpdate(manager: EntityManager, ownerId: string, input: GraphPlan): Promise<StoredDataModelGraphUpdateEffect> {
    const { action, modelId, expectedVersion, changes } = input;
    const { before, next, baselineHash } = await this.prepareGraphUpdate(manager, ownerId, modelId, expectedVersion, changes);
    return { action, modelId, expectedVersion, changes, before, next, baselineHash };
  }

  async assertGraphPlan(manager: EntityManager, ownerId: string, effect: StoredDataModelGraphUpdateEffect) {
    const { modelId, expectedVersion, changes } = effect;
    const checked = await this.prepareGraphUpdate(manager, ownerId, modelId, expectedVersion, changes);
    if (checked.baselineHash !== effect.baselineHash) {
      throw cliError(409, 'DATA_MODEL_SOURCE_CHANGED', '目标数据源或表结构已变化，请重新预检');
    }
    return checked;
  }

  async applyGraphUpdate(manager: EntityManager, ownerId: string, effect: StoredDataModelGraphUpdateEffect) {
    const { model, patch } = await this.assertGraphPlan(manager, ownerId, effect);
    const version = await this.models.saveUpdate(model, patch, { id: ownerId }, manager);
    return { modelId: model.id, version };
  }

  private assertEditable(model: DataModel | null, ownerId: string, version?: number): asserts model is DataModel {
    if (!model || model.ownerId !== ownerId) throw cliError(404, 'RESOURCE_NOT_FOUND', '数据模型不存在或不可维护');
    if (model.shareType !== 'PRIVATE') throw cliError(409, 'DATA_MODEL_SHARED', '请在网页维护已共享的数据模型');
    if (version !== undefined && model.version !== version) {
      throw cliError(409, 'DATA_MODEL_VERSION_CONFLICT', '数据模型已变更，请重新读取', { expectedVersion: version, currentVersion: model.version });
    }
  }

  private graphDefinition(model: DataModel): ModelDefinition {
    if (model.modelType !== 'DETAIL' && model.modelType !== 'AGGREGATION') {
      throw cliError(409, 'DATA_MODEL_GRAPH_UNAVAILABLE', '仅明细和统计模型支持图形化查询结构');
    }
    return { ...model.definition, datasourceId: model.datasourceId, groupId: model.groupId, modelName: model.modelName, modelType: model.modelType, status: model.status === 1 ? 1 : 0 };
  }

  private async prepareGraphUpdate(manager: EntityManager, ownerId: string, id: string, version: number, changes: GraphPlan['changes']) {
    const model = await manager.findOne(DataModel, { where: { id, ownerId }, lock: { mode: 'pessimistic_write' } });
    this.assertEditable(model, ownerId, version);
    const previous = this.graphDefinition(model);
    const { patch: graph, sourceHash } = await this.prepareGraph(changes.graph, { id: ownerId }, manager);
    const patch = {
      ...graph, ...metadata(changes), version, databaseName: '', datasourceType: undefined,
      modelConfig: {}, tableRelations: [], sqlParameters: [], sqlContent: '',
      groupId: model.datasourceId === graph.datasourceId ? model.groupId : null,
    };
    const before = graphView(previous), next = graphView(normalizeModelDefinition(patch, previous));
    const baselineHash = projectRequestHash({ previous, next, sourceHash });
    return { model, before, next, patch, baselineHash };
  }

  private async prepareGraph(graph: GraphInput, user: { id: string }, manager: EntityManager) {
    const selectedTables = [graph.table, ...graph.joins.map(join => join.table)];
    if (new Set(selectedTables).size !== selectedTables.length) {
      throw cliError(422, 'DATA_MODEL_GRAPH_INVALID', '模型使用的表应各不相同');
    }
    if (graph.fields.some(field => field.table && !selectedTables.includes(field.table))) {
      throw cliError(422, 'DATA_MODEL_GRAPH_INVALID', '字段必须来自事实表或已选关联表');
    }
    if (graph.type === 'DETAIL' && graph.fields.some(field => field.aggregation)) {
      throw cliError(422, 'DATA_MODEL_GRAPH_INVALID', '聚合字段需要使用 AGGREGATION 模型');
    }
    try {
      const input = {
        modelType: graph.type, datasourceId: graph.sourceId, sourceType: graph.sourceKind,
        factTable: graph.table, shareType: 'PRIVATE',
        dimensionTables: graph.joins.map(join => ({
          dimensionTable: join.table, factTableField: join.factColumn,
          dimensionTableField: join.column, joinType: join.type,
        })),
        fields: graph.fields.map((field, sortOrder) => ({
          fieldName: field.name ?? field.column, sourceField: field.column, sourceTable: field.table ?? graph.table,
          fieldAlias: field.label, fieldType: field.aggregation ? 'MEASURE' : field.role ?? 'DIMENSION',
          aggregationType: field.aggregation, sortOrder,
        })),
      };
      const definition = normalizeModelDefinition({ ...input, modelName: '查询结构校验' });
      const resolved = await this.sources.resolve(definition, user, manager);
      const choices = new Set((await this.sources.tableOptions({ ...definition, qualified: true }, user, resolved)).map(table => table.value));
      if (selectedTables.some(table => !choices.has(table))) {
        throw cliError(422, 'DATA_SOURCE_TABLE_NOT_FOUND', '已有数据源中未找到所选事实表或关联表');
      }
      const tableSchemas: Record<string, unknown> = Object.create(null);
      const { columns } = await this.sources.withConnection(definition, {}, user, source => modelBase(definition, {}, {
        ...source,
        columns: async table => {
          const columns = await source.columns(table);
          tableSchemas[table] = columns.map(({ name, type, nullable, key }) => ({ name, type, nullable, key }));
          return columns;
        },
      }), resolved);
      const types = new Map(columns.map(column => [column.name, column.type]));
      return {
        sourceHash: projectRequestHash([resolved.source, resolved.source.updatedAt.toISOString(), tableSchemas]),
        patch: {
          ...input,
          fields: modelFields(definition).map(field => ({
            ...field, dataType: field.aggregationType === 'COUNT' || field.aggregationType === 'COUNT_DISTINCT' ? 'BIGINT' : types.get(field.fieldName),
          })),
        },
      };
    } catch (error) {
      if (error instanceof ForbiddenException) throw cliError(404, 'RESOURCE_NOT_FOUND', '数据源不存在或不可见');
      if (error instanceof BadRequestException) {
        throw cliError(422, 'DATA_MODEL_GRAPH_INVALID', '数据源未启用或模型字段、关联无法通过校验');
      }
      throw error;
    }
  }
}
