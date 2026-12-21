import { Injectable } from '@nestjs/common';
import type { cliDataSourceCreateSchema, cliDataSourceUpdateSchema, cliManagedDataSourceKindSchema } from '@w3d/contracts/schemas';
import { DataSource, type EntityManager } from 'typeorm';
import type { z } from 'zod';
import { DbSourceService } from '../data-access/db-source.service';
import { DbSource } from '../data-access/entities/db-source.entity';
import { FileSource } from '../data-access/entities/file-source.entity';
import { HttpSource } from '../data-access/entities/http-source.entity';
import { updateFileSourceInfo } from '../data-access/files/service';
import { HttpSourceService } from '../data-access/http/service';
import { projectRequestHash } from '../projects/project-creation-requests';
import type { CliCredential } from './entities';
import { CliOperations } from './operations';
import { CliProjectAccess } from './project-access';
import { cliError } from './protocol';

type SourceKind = z.infer<typeof cliManagedDataSourceKindSchema>;
type CreateInput = z.infer<typeof cliDataSourceCreateSchema>;
type UpdateInput = z.infer<typeof cliDataSourceUpdateSchema>;
type ManagedSource = DbSource | FileSource | Pick<HttpSource, 'id' | 'sourceName' | 'remark' | 'status' | 'updatedAt' | 'revision'>;
const scope = 'data:source-manage';

function sourceView(kind: SourceKind, source: ManagedSource) {
  const fields = 'dbName' in source
    ? { name: source.dbName, type: source.dbType }
    : { name: source.sourceName, type: 'fileType' in source ? source.fileType : 'API' };
  const view = { id: source.id, kind, ...fields, remark: source.remark ?? null, enabled: source.status === 1 };
  const sourceVersion = 'revision' in source ? source.revision : 'currentVersion' in source ? source.currentVersion : null;
  return { ...view, managementRevision: projectRequestHash({ ...view, sourceVersion, updatedAt: source.updatedAt.toISOString() }) };
}

@Injectable()
export class CliDataSourceAuthoring {
  constructor(
    private readonly db: DataSource,
    private readonly access: CliProjectAccess,
    private readonly operations: CliOperations,
    private readonly databases: DbSourceService,
    private readonly http: HttpSourceService,
  ) {}

  async managed(key: CliCredential, projectId: string, id: string, kind: SourceKind) {
    await this.access.require(key, projectId, scope);
    return sourceView(kind, await this.owned(this.db.manager, key.userId, id, kind, false));
  }

  create(principal: CliCredential, projectId: string, input: CreateInput) {
    return this.operations.runDataWrite(principal, projectId, 'data-source.create', input.operationId, input, async (key, manager) => {
      const { name, remark } = input.definition;
      const source = await this.http.create({ sourceName: name, remark }, { id: key.userId }, manager);
      return { action: 'data-source.create', status: 'succeeded', operationId: input.operationId, projectId, kind: input.kind,
        sourceId: source.id, managementRevision: sourceView(input.kind, source).managementRevision };
    });
  }

  update(principal: CliCredential, projectId: string, id: string, input: UpdateInput) {
    return this.operations.runDataWrite(principal, projectId, 'data-source.update', input.operationId, { id, ...input }, async (key, manager) => {
      const { kind, expectedRevision, changes: { name, remark } } = input;
      const source = await this.owned(manager, key.userId, id, kind, true);
      const before = sourceView(kind, source);
      if (before.managementRevision !== expectedRevision) throw cliError(409, 'DATA_SOURCE_REVISION_CONFLICT', '数据源已变化，请重新读取资料', {
        expectedRevision, currentRevision: before.managementRevision,
      });
      let managementRevision = before.managementRevision;
      if ((name !== undefined && name !== before.name) || (remark !== undefined && remark !== before.remark)) {
        const user = { id: key.userId };
        const updated = 'dbName' in source ? await this.databases.update(id, { dbName: name, remark }, user, manager)
          : 'fileType' in source ? await updateFileSourceInfo(manager, source, { sourceName: name, remark })
          : await this.http.update(id, { sourceName: name, remark }, user, manager);
        managementRevision = sourceView(kind, updated).managementRevision;
      }
      return { action: 'data-source.update', status: 'succeeded', operationId: input.operationId, projectId, kind,
        sourceId: id, managementRevision };
    });
  }

  private async owned(manager: EntityManager, ownerId: string, id: string, kind: SourceKind, lock: boolean) {
    const options = { where: { id, ownerId }, ...(lock ? { lock: { mode: 'pessimistic_write' as const } } : {}) };
    const source = kind === 'db' ? await manager.findOne(DbSource, options)
      : kind === 'file' ? await manager.findOne(FileSource, options)
      : await manager.findOne(HttpSource, options);
    if (!source) throw cliError(404, 'RESOURCE_NOT_FOUND', '数据源不存在或不可维护');
    return source;
  }
}
