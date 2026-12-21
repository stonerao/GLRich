import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import type { cliDataQuerySchema } from '@w3d/contracts/schemas';
import type { EntityManager } from 'typeorm';
import type { z } from 'zod';
import type { DataModel } from '../data-model/entities/model';
import { DataModelQueryService } from '../data-model/query/service';
import { DataModelService } from '../data-model/service';
import { jsonValue, modelFields, record } from '../data-model/types';
import type { CliCredential } from './entities';
import { CliProjectAccess, requireCliScope } from './project-access';
import { cliError } from './protocol';

type ModelSummary = { id: string; modelName: string; modelType: string; version: number; status: number; shareType: string };
type Query = z.infer<typeof cliDataQuerySchema>;

function modelSummary({ id, modelName, modelType, version, status, shareType }: ModelSummary) {
  return { id, name: modelName, type: modelType, version, enabled: status === 1, shareType };
}

export function visibleModelFields(model: DataModel) {
  return modelFields(model.definition).filter((field) => field.visible !== false && field.visible !== 0);
}

export function modelParameters(definition: DataModel['definition']) {
  const configured = jsonValue(definition.sqlParameters, '模型参数');
  return (Array.isArray(configured) ? configured : []).map(record).flatMap((parameter) => {
    const { name, type, required, defaultValue } = parameter;
    return typeof name === 'string' && name && !['__proto__', 'constructor', 'prototype'].includes(name)
      ? [{ name, type: typeof type === 'string' ? type : 'STRING', required: Boolean(required), hasDefault: defaultValue != null && defaultValue !== '' }]
      : [];
  });
}

export function requireModelFields(model: DataModel, fields: string[]) {
  const available = new Map(visibleModelFields(model).map((field) => [field.fieldName, field]));
  for (const field of fields) {
    if (!available.has(field)) throw cliError(422, 'DATA_MODEL_FIELD_UNAVAILABLE', '模型没有可用的目标字段', { field });
  }
  return available;
}

export function requireModelParameters(model: DataModel, values: Record<string, unknown> | undefined) {
  const definitions = new Map(modelParameters(model.definition).map((entry) => [entry.name, entry]));
  for (const name of Object.keys(values ?? {})) {
    if (!definitions.has(name)) throw cliError(422, 'DATA_MODEL_PARAMETER_INVALID', '模型没有声明该参数', { name });
  }
  try {
    DataModelQueryService.resolveParameters(model.definition, values);
  } catch (error) {
    if (error instanceof BadRequestException) throw cliError(422, 'DATA_MODEL_PARAMETER_INVALID', error.message);
    throw error;
  }
}

@Injectable()
export class CliDataModels {
  constructor(
    private readonly access: CliProjectAccess,
    private readonly models: DataModelService,
    private readonly queries: DataModelQueryService,
  ) {}

  async list(key: CliCredential, projectId: string, query: { keyword?: string; type?: string; page: number; limit: number }) {
    await this.access.require(key, projectId, 'data:read');
    const { records, total, current, size } = await this.models.list({
      pageNum: query.page, pageSize: query.limit, modelName: query.keyword, modelType: query.type,
    }, { id: key.userId });
    return { items: records.map(modelSummary), total, page: current, limit: size, pages: Math.ceil(total / size) };
  }

  async get(key: CliCredential, projectId: string, id: string, schema = false) {
    await this.access.require(key, projectId, 'data:read');
    const model = await this.requireModel(key, id);
    return {
      ...modelSummary(model),
      ...(schema ? {
        fields: visibleModelFields(model).map(({ fieldName, fieldAlias, fieldType, dataType, aggregationType }) =>
          ({ name: fieldName, label: fieldAlias || fieldName, role: fieldType, dataType, aggregationType })),
        parameters: modelParameters(model.definition),
      } : {}),
    };
  }

  async query(key: CliCredential, projectId: string, id: string, query: Query) {
    await this.access.require(key, projectId, 'data:read');
    const model = await this.requireModel(key, id, query.expectedVersion);
    const { selectFields, filters, orderBy, parameters, page, limit } = query;
    requireModelFields(model, [...selectFields, ...(filters ?? []).map(({ field }) => field), ...(orderBy ?? []).map(({ field }) => field)]);
    requireModelParameters(model, parameters);
    const { columns, rows, pagination } = await this.queries.queryReadOnly(model, {
      selectFields, filters, orderBy, parameters, pagination: { page, pageSize: limit, countTotal: false },
    }, { id: key.userId });
    const result = {
      modelId: model.id, version: model.version, rows, pagination,
      columns: columns.map(({ field, rowKey, dataType }) => ({ field, rowKey, dataType })),
    };
    if (Buffer.byteLength(JSON.stringify(result), 'utf8') > 1024 * 1024) {
      throw cliError(422, 'DATA_MODEL_RESULT_TOO_LARGE', '结果超过 1 MiB，请减少字段或每页行数');
    }
    return result;
  }

  async forBinding(key: CliCredential, id: string, version: number, manager?: EntityManager) {
    requireCliScope(key, 'data:read');
    const model = await this.requireModel(key, id, version, manager);
    await this.queries.readOnlyContext(model, { id: key.userId });
    return model;
  }

  private async requireModel(key: CliCredential, id: string, version?: number, manager?: EntityManager) {
    let model: DataModel;
    try {
      model = await this.models.entity(id, { id: key.userId }, manager);
    } catch (error) {
      if (error instanceof ForbiddenException) throw cliError(404, 'RESOURCE_NOT_FOUND', '数据模型不存在或不可见');
      throw error;
    }
    if (version !== undefined) {
      if (model.status !== 1) throw cliError(409, 'DATA_MODEL_DISABLED', '数据模型已禁用');
      if (model.version !== version) throw cliError(409, 'DATA_MODEL_VERSION_CONFLICT', '数据模型已变更，需重新读取字段', {
        expectedVersion: version, currentVersion: model.version,
      });
    }
    return model;
  }
}
