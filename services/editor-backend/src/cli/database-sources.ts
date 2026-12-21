import { Injectable } from '@nestjs/common';
import type { cliDbSourceConnectionPlanSchema, cliDbSourceCreateSchema } from '@w3d/contracts/schemas';
import { randomUUID } from 'node:crypto';
import { DataSource, type EntityManager } from 'typeorm';
import type { z } from 'zod';
import { DbSourceService } from '../data-access/db-source.service';
import { normalizeDbType } from '../data-access/db-types';
import { DbSource } from '../data-access/entities/db-source.entity';
import { dbDependencies } from './database-dependencies';
import { dbConnectionRevision, dbProfileCatalog, resolveDbProfile } from './database-profiles';
import type { CliCredential, StoredDbConnectionEffect } from './entities';
import { CliOperations } from './operations';
import { CliProjectAccess } from './project-access';
import { cliError } from './protocol';

type Create = z.infer<typeof cliDbSourceCreateSchema>;
type Plan = z.infer<typeof cliDbSourceConnectionPlanSchema>;
const scope = 'data:source-connection';

function connectionView({ id, dbCode, dbName, status, dbType, host, port, database, username, password }: DbSource) {
  const view = { sourceId: id, dbCode, name: dbName, enabled: status === 1, dbType };
  return { ...view, connectionRevision: dbConnectionRevision('source', { ...view, host, port, database, username, password }) };
}

@Injectable()
export class CliDatabaseSources {
  constructor(
    private readonly db: DataSource,
    private readonly access: CliProjectAccess,
    private readonly operations: CliOperations,
    private readonly databases: DbSourceService,
  ) {}

  async profiles(key: CliCredential, projectId: string) {
    await this.access.require(key, projectId, scope);
    return { items: await dbProfileCatalog(key.userId) };
  }

  async state(key: CliCredential, projectId: string, sourceId: string) {
    await this.access.require(key, projectId, scope);
    return connectionView(await this.owned(this.db.manager, key.userId, sourceId));
  }

  create(principal: CliCredential, projectId: string, input: Create) {
    return this.operations.runDataWrite(principal, projectId, 'db-source.create', input.operationId, input, async (key, manager) => {
      const { connection } = await resolveDbProfile(key.userId, input.profileId, input.profileRevision);
      await this.checkConnection(connection);
      const source = await this.databases.create({
        ...connection, dbName: input.name, dbCode: 'cli_' + randomUUID().replace(/-/g, ''), remark: input.remark,
      }, { id: key.userId }, manager);
      const { sourceId, dbCode, connectionRevision } = connectionView(source);
      return { action: 'db-source.create', status: 'succeeded', operationId: input.operationId, projectId, sourceId, dbCode, connectionRevision };
    });
  }

  async plan(manager: EntityManager, ownerId: string, input: Plan): Promise<StoredDbConnectionEffect> {
    return (await this.prepare(manager, ownerId, input)).effect;
  }

  async assertPlan(manager: EntityManager, ownerId: string, effect: StoredDbConnectionEffect) {
    const prepared = await this.prepare(manager, ownerId, { ...effect, profileId: effect.profile.id });
    if (prepared.effect.baselineHash !== effect.baselineHash) {
      throw cliError(409, 'DB_SOURCE_DEPENDENCIES_CHANGED', '数据库来源的引用或表结构已变化，请重新预检');
    }
    return prepared;
  }

  async apply(manager: EntityManager, ownerId: string, effect: StoredDbConnectionEffect) {
    const { source, connection } = await this.assertPlan(manager, ownerId, effect);
    const saved = await this.databases.update(source.id, connection, { id: ownerId }, manager);
    const { sourceId, dbCode, connectionRevision } = connectionView(saved);
    return { sourceId, dbCode, connectionRevision };
  }

  private async prepare(manager: EntityManager, ownerId: string, input: Omit<Plan, 'projectId'>) {
    const { sourceId, expectedRevision, profileId, profileRevision } = input;
    const source = await this.owned(manager, ownerId, sourceId, true);
    const { connectionRevision } = connectionView(source);
    if (connectionRevision !== expectedRevision) {
      throw cliError(409, 'DB_SOURCE_REVISION_CONFLICT', '数据库来源已变化，请重新读取连接状态');
    }
    const { view: { profileRevision: _revision, ...profile }, connection } = await resolveDbProfile(ownerId, profileId, profileRevision);
    const dbType = normalizeDbType(source.dbType);
    const changesTarget = dbType !== connection.dbType || source.host !== connection.host ||
      Number(source.port) !== connection.port || source.database !== connection.database;
    await this.checkConnection(connection);
    const { dependencies, baselineHash } = await dbDependencies(manager, source, { ...source, ...connection }, changesTarget);
    const effect: StoredDbConnectionEffect = {
      action: 'db-source.configure', sourceId, sourceName: source.dbName, dbCode: source.dbCode, dbType,
      profile, changesTarget, dependencies, expectedRevision, profileRevision, baselineHash,
    };
    return { source, effect, connection };
  }

  private async checkConnection(connection: Parameters<DbSourceService['testConnection']>[0]) {
    if (!(await this.databases.testConnection(connection)).success) {
      throw cliError(422, 'DB_PROFILE_CONNECTION_FAILED', '连接预设验证失败，请联系部署管理员');
    }
  }

  private async owned(manager: EntityManager, ownerId: string, id: string, lock = false) {
    const source = await manager.findOne(DbSource, {
      where: { id, ownerId }, ...(lock && { lock: { mode: 'pessimistic_write' } }),
    });
    if (!source) throw cliError(404, 'RESOURCE_NOT_FOUND', '找不到可维护的本人数据库来源');
    return source;
  }
}
