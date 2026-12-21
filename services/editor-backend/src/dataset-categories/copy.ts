import { ConflictException } from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import { IsNull, type EntityManager } from 'typeorm';
import { DataAccess } from '../data-access/entities/data-access.entity';
import {
  isManagedQueryAccess,
  managedQueryFingerprint,
  managedQuerySigningKey,
} from '../data-access/managed-query';
import { DataModel } from '../data-model/entities/model';
import type { DatasetRef } from './service';

export async function copyDataset(
  manager: EntityManager,
  source: DataAccess | DataModel,
  target: string | null,
  requestId: string,
  actorId: string,
): Promise<DatasetRef> {
  const access = source instanceof DataAccess;
  const kind = access ? 'access' : 'model';
  // 同一次复制重试时复用副本编码，单独发起的复制使用新的请求标识。
  const hash = createHash('sha256')
    .update(JSON.stringify([actorId, requestId, kind, source.id, target]))
    .digest('hex');
  const code = 'copy_' + hash;
  const existing = access
    ? await manager.findOneBy(DataAccess, {
        accessCode: code,
        ownerId: source.ownerId ?? IsNull(),
      })
    : await manager.findOneBy(DataModel, {
        modelCode: code,
        ownerId: source.ownerId,
      });
  if (existing) return { kind, id: existing.id };
  const id = randomUUID();
  const suffix = '（副本）';
  const originalName = access ? source.accessName : source.modelName;
  const name = originalName.slice(0, 100 - suffix.length).replace(/[\uD800-\uDBFF]$/u, '') + suffix;
  const identity = { id, createdAt: undefined, updatedAt: undefined };
  if (access) {
    const copy = manager.create(DataAccess, {
      ...source,
      ...identity,
      accessCode: code,
      accessName: name,
    });
    if (source.blueprintData?.cliQueryAuthority) {
      if (!isManagedQueryAccess(source))
        throw new ConflictException('受管接入的审批已失效，请先重新审批');
      copy.blueprintData = {
        ...source.blueprintData,
        cliQueryAuthority: managedQueryFingerprint(
          copy,
          managedQuerySigningKey()!,
        ),
      };
    }
    await manager.save(copy);
    await manager.query(
      `INSERT INTO data_access_dataset (accessId, primaryKey, revision, baseRows, edits, refreshedAt)
       SELECT ?, primaryKey, 1, baseRows, edits, refreshedAt FROM data_access_dataset WHERE accessId = ?`,
      [id, source.id],
    );
  } else {
    const definition = {
      ...source.definition,
      id,
      modelCode: code,
      modelName: name,
      groupId: source.groupId,
      shareType: 'PRIVATE' as const,
      sharedUserIds: [],
      version: 1,
      createBy: actorId,
      updateBy: actorId,
    };
    await manager.save(
      manager.create(DataModel, {
        ...source,
        ...identity,
        modelCode: code,
        modelName: name,
        definition,
        shareType: definition.shareType,
        version: 1,
      }),
    );
  }
  if (target) {
    const table = manager.getRepository(source.constructor).metadata.tableName;
    await manager.query(`UPDATE ${table} SET categoryId = ? WHERE id = ?`, [
      target,
      id,
    ]);
  }
  return { kind, id };
}
