import { Injectable } from '@nestjs/common';
import type { CliSceneDataAccess } from '@w3d/contracts/schemas';
import { DataSource, type EntityManager } from 'typeorm';
import { DataAccessService } from '../data-access/data-access.service';
import { DataAccess } from '../data-access/entities/data-access.entity';
import { managedQueryFingerprint, managedQuerySigningKey } from '../data-access/managed-query';
import { missingFixedDataAccessParameter, supportsFixedDataAccess } from '../data-access/runtime-reference';
import { projectRequestHash } from '../projects/project-creation-requests';
import type { CliCredential, CliDataAccessView } from './entities';
import { paginate, type Pagination } from './pagination';
import { CliProjectAccess, requireCliScope } from './project-access';
import { cliError } from './protocol';

export type DataAccessReference = CliSceneDataAccess['dataAccess'];
export type DataAccessBindings = ReadonlyMap<string, DataAccess>;

const pathField = /^[\p{L}_][\p{L}\p{N}_-]*$/u;
const forbidden = new Set(['__proto__', 'constructor', 'prototype']);
export const isDataAccessPathField = (value: string) => pathField.test(value) && !forbidden.has(value);

function revision(access: DataAccess) {
  return projectRequestHash([
    access.id, access.ownerId, access.accessCode, access.accessName, access.status,
    access.sourceType, access.mode, access.dbCode, access.fileSourceId,
    access.tableName, access.physicalTableName, access.resultType,
    access.inputParams, access.outputFields, access.blueprintData, access.updatedAt.toISOString(),
    ...(isQueryDataAccess(access) ? [managedQueryFingerprint(access, managedQuerySigningKey() || '')] : []),
  ]);
}

export function isQueryDataAccess(access: DataAccess) {
  return access.mode === 'sql' || access.sourceType === 'http';
}

export function fixedDataAccessFields(access: DataAccess) {
  return (access.outputFields ?? []).flatMap(({ name, alias, type }) => {
    const key = String(alias || name || '');
    if (!isDataAccessPathField(key)) return [];
    return [{ name: key, type: typeof type === 'string' ? type : null }];
  });
}

export function fixedDataAccessParameters(access: DataAccess) {
  return (access.inputParams ?? []).flatMap(({ name, type, required, defaultValue }) => {
    if (typeof name !== 'string' || !name || forbidden.has(name) || name === 'page' || name === 'pageSize') return [];
    return [{ name, type: typeof type === 'string' ? type : null, required: Boolean(required), hasDefault: defaultValue != null && defaultValue !== '' }];
  });
}

function summary(access: DataAccess) {
  return {
    id: access.id, code: access.accessCode, name: access.accessName, sourceType: access.sourceType,
    resultType: access.resultType, revision: revision(access),
    ...(isQueryDataAccess(access) && { mode: access.sourceType === 'http' ? 'http' : 'sql' }),
  };
}

export function dataAccessView(access: DataAccess): CliDataAccessView {
  const endpoint = access.blueprintData?.cliEndpoint;
  return {
    name: access.accessName, remark: access.remark ?? null, enabled: access.status === 1,
    sourceType: access.sourceType, source: (access.sourceType === 'file' ? access.fileSourceId
      : access.sourceType === 'http' ? access.httpConfig?.sourceId : access.dbCode) || '',
    table: (access.sourceType === 'file' ? access.physicalTableName || access.tableName : access.tableName) || null,
    folderId: access.folderId || null,
    resultType: access.resultType,
    fields: (access.outputFields ?? []).map(({ name, alias, type }) => ({ name, alias: alias || null, type: typeof type === 'string' ? type : null })),
    parameters: fixedDataAccessParameters(access),
    ...(isQueryDataAccess(access) && {
      mode: access.sourceType === 'http' ? 'http' : 'sql',
      ...(typeof endpoint?.id === 'string' && typeof endpoint?.name === 'string' && { endpoint: { id: endpoint.id, name: endpoint.name } }),
    }),
  };
}

export const dataAccessManagementRevision = (access: DataAccess) => projectRequestHash([revision(access), access.remark, access.folderId]);

export function dataAccessWriteResult(access: DataAccess) {
  return {
    accessId: access.id, accessCode: access.accessCode, enabled: access.status === 1,
    revision: revision(access), managementRevision: dataAccessManagementRevision(access),
  };
}

export function validateFixedDataAccessParameters(access: DataAccess, supplied: Record<string, unknown>) {
  const definitions = fixedDataAccessParameters(access);
  for (const name of Object.keys(supplied)) {
    if (!definitions.some((entry) => entry.name === name)) {
      throw cliError(422, 'DATA_ACCESS_PARAMETER_INVALID', '接入未声明该参数', { name });
    }
    if (typeof supplied[name] === 'string' && supplied[name].includes('{{')) {
      throw cliError(422, 'DATA_ACCESS_PARAMETER_INVALID', '固定接入参数需要使用具体值', { name });
    }
  }
  const missing = missingFixedDataAccessParameter(access, supplied);
  if (missing) throw cliError(422, 'DATA_ACCESS_PARAMETER_INVALID', '缺少必填参数', { name: missing });
}

export function sceneDataAccessConfig(access: DataAccess, operation: CliSceneDataAccess) {
  if (fixedDataAccessFields(access).filter(({ name }) => operation.field === name).length !== 1) {
    throw cliError(422, 'DATA_ACCESS_FIELD_UNAVAILABLE', '接入未声明唯一可用的输出字段', { field: operation.field });
  }
  const supplied = operation.parameters ?? {};
  validateFixedDataAccessParameters(access, supplied);
  return {
    mode: 'data-access', enabled: true, name: access.accessName,
    accessId: access.id, accessCode: access.accessCode, accessName: access.accessName,
    bindProperties: [operation.property], bindProperty: operation.property,
    dataPath: access.resultType === 'list' ? `0.${operation.field}` : operation.field,
    params: Object.entries(supplied).sort(([a], [b]) => a.localeCompare(b))
      .map(([key, value]) => ({ key, value: value == null ? '' : String(value), valueSource: 'input' })),
    runOnLoad: operation.runOnLoad,
  };
}

@Injectable()
export class CliDataAccess {
  constructor(private readonly db: DataSource, private readonly access: CliProjectAccess, private readonly service: DataAccessService) {}

  async list(key: CliCredential, projectId: string, pagination: Pagination, managed = false) {
    const project = await this.access.require(key, projectId, managed ? 'data-access:manage' : 'data:read');
    if (project.userId !== key.userId) return paginate([], pagination, (item: ReturnType<typeof summary>) => item.id);
    const rows = await this.db.manager.find(DataAccess, {
      where: { ownerId: key.userId, ...(managed ? {} : { status: 1 }) }, order: { accessName: 'ASC', id: 'ASC' },
    });
    return paginate(rows.filter(access => supportsFixedDataAccess(access) && (!managed || !isQueryDataAccess(access))).map(access => managed ? {
      ...summary(access), enabled: access.status === 1, managementRevision: dataAccessManagementRevision(access),
    } : summary(access)), pagination, (item) => item.id);
  }

  async schema(key: CliCredential, projectId: string, id: string, managed = false) {
    const project = await this.access.require(key, projectId, managed ? 'data-access:manage' : 'data:read');
    if (managed) {
      const access = await this.manageable(project.userId, id);
      return { ...summary(access), ...dataAccessView(access), managementRevision: dataAccessManagementRevision(access) };
    }
    const access = await this.require(key, project.userId, id);
    return { ...summary(access), fields: fixedDataAccessFields(access), parameters: fixedDataAccessParameters(access) };
  }

  async manageable(ownerId: string, id: string, manager?: EntityManager) {
    const access = await (manager ?? this.db.manager).findOne(DataAccess, {
      where: { id, ownerId }, ...(manager ? { lock: { mode: 'pessimistic_write' as const } } : {}),
    });
    if (!access) throw cliError(404, 'RESOURCE_NOT_FOUND', '数据接入不存在或不可维护');
    if (isQueryDataAccess(access) || !supportsFixedDataAccess(access)) throw cliError(409, 'DATA_ACCESS_UNAVAILABLE', '此入口仅用于管理固定表接入');
    return access;
  }

  async forBinding(key: CliCredential, ownerId: string, reference: DataAccessReference, manager?: EntityManager) {
    const access = await this.require(key, ownerId, reference.id, manager);
    if (revision(access) !== reference.revision) {
      throw cliError(409, 'DATA_ACCESS_REVISION_CONFLICT', '数据接入已变更，请重新读取接入字段');
    }
    return access;
  }

  async query(key: CliCredential, projectId: string, id: string, expectedRevision: string, parameters: Record<string, unknown>) {
    const project = await this.access.require(key, projectId, 'data:read');
    const access = await this.forBinding(key, project.userId, { id, revision: expectedRevision });
    validateFixedDataAccessParameters(access, parameters);
    const { data, total } = await this.service.execute({ accessId: id, accessCode: access.accessCode, params: parameters }, { id: key.userId }, access);
    if (Buffer.byteLength(JSON.stringify({ data, total })) > 1024 * 1024) {
      throw cliError(422, 'DATA_ACCESS_RESULT_TOO_LARGE', '接入查询结果超过 1 MiB');
    }
    return { accessId: id, revision: expectedRevision, data, total };
  }

  async require(key: CliCredential, ownerId: string, id: string, manager?: EntityManager) {
    requireCliScope(key, 'data:read');
    const missing = () => cliError(404, 'RESOURCE_NOT_FOUND', '数据接入不存在或不可见');
    if (ownerId !== key.userId) throw missing();
    const access = await (manager ?? this.db.manager).findOne(DataAccess, {
      where: { id, ownerId },
      ...(manager ? { lock: { mode: 'pessimistic_read' as const } } : {}),
    });
    if (!access) throw missing();
    if (access.status !== 1 || !supportsFixedDataAccess(access)) {
      throw cliError(409, 'DATA_ACCESS_UNAVAILABLE', '数据接入未启用或当前模式不支持固定绑定');
    }
    return access;
  }
}
