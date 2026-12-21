import { Injectable } from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';
import { projectRequestHash } from '../projects/project-creation-requests';
import { CliCredentials } from './credentials';
import { CliCredential, CliOperation, type CliDataWriteReceipt, type CliLibraryKind, type CliLibraryWriteReceipt, type CliLifecycleReceipt, type CliScope } from './entities';
import type { User } from '../users/entities/user.entity';
import { CliLibraryAuthority, libraryScope } from './library-authority';
import { CliProjectAccess, requireCliScope } from './project-access';
import { appendCliProjectWrite } from './project-events';
import { cliError } from './protocol';

const scopes = {
  'project.create': 'project:create',
  'project.import': 'project:create',
  'project.copy': 'project:create',
  'community.copy': 'project:create',
  'project.update': 'draft:write',
  'page.create': 'draft:write',
  'page.update': 'draft:write',
  'page.copy': 'draft:write',
  'page.set-home': 'draft:write',
  'page.subroutes.attach': 'draft:write',
  'shared-component.apply': 'draft:write',
  'page.folder.create': 'draft:write',
  'page.folder.update': 'draft:write',
  'page.folder.delete': 'draft:write',
  'release.create': 'release:create',
  'asset.rename': 'asset:manage',
} as const satisfies Record<CliLifecycleReceipt['action'], CliScope>;

export function isLibraryWriteReceipt(receipt: CliOperation['receipt']): receipt is CliLibraryWriteReceipt {
  return 'action' in receipt && (receipt.action === 'library.create' || receipt.action === 'library.update');
}
const dataWriteScopes = {
  'data-model.create': 'data:manage', 'data-model.update': 'data:manage', 'data-access.create': 'data-access:manage',
  'data-source.create': 'data:source-manage', 'data-source.update': 'data:source-manage', 'data-source.import-file': 'data:source-import',
  'data-source.update-file': 'data:source-update',
  'db-source.create': 'data:source-connection',
  'data-model.create-query': 'data:query-definition',
  'data-access.create-query': 'data-access:query-definition',
} as const satisfies Record<CliDataWriteReceipt['action'], CliScope>;

export function isDataWriteReceipt(receipt: CliOperation['receipt']): receipt is CliDataWriteReceipt {
  return 'action' in receipt && Object.hasOwn(dataWriteScopes, receipt.action);
}

@Injectable()
export class CliOperations {
  constructor(
    private readonly dataSource: DataSource,
    private readonly credentials: CliCredentials,
    private readonly access: CliProjectAccess,
    private readonly library: CliLibraryAuthority,
  ) {}

  runLifecycle(
    principal: CliCredential, action: CliLifecycleReceipt['action'], operationId: string,
    input: unknown, execute: (key: CliCredential, manager: EntityManager) => Promise<CliLifecycleReceipt>,
  ) {
    const scope = scopes[action];
    return this.run(principal, operationId, { action, input }, scope, execute, async (key, previous, manager) => {
      if (!('projectId' in previous) || !previous.projectId) throw cliError(409, 'OPERATION_ID_REUSED', '操作 ID 已用于其他请求');
      await this.access.require(key, previous.projectId, scope === 'project:create' ? 'project:read' : scope, manager);
    });
  }

  runLibrary(
    principal: CliCredential, kind: CliLibraryKind, action: CliLibraryWriteReceipt['action'], operationId: string,
    input: unknown, execute: (key: CliCredential, user: User, manager: EntityManager) => Promise<CliLibraryWriteReceipt>,
  ) {
    return this.run(principal, operationId, { action, kind, input }, libraryScope(kind),
      async (key, manager) => execute(key, await this.library.actor(key.userId, kind), manager),
      async (key) => { await this.library.actor(key.userId, kind); });
  }

  async readLibraryReceipt<T extends { libraryKind: CliLibraryKind }>(key: CliCredential, receipt: T) {
    requireCliScope(key, libraryScope(receipt.libraryKind));
    await this.library.actor(key.userId, receipt.libraryKind);
    return receipt;
  }

  runDataWrite(
    principal: CliCredential, projectId: string, action: CliDataWriteReceipt['action'], operationId: string,
    input: unknown, execute: (key: CliCredential, manager: EntityManager) => Promise<CliDataWriteReceipt>,
  ) {
    const scope = dataWriteScopes[action];
    return this.run(principal, operationId, { action, projectId, input }, scope, async (key, manager) => {
      await this.access.require(key, projectId, scope, manager, true);
      return execute(key, manager);
    }, async (key, _receipt, manager) => { await this.access.require(key, projectId, scope, manager); });
  }

  async assertDataReceiptAccess(key: CliCredential, receipt: CliDataWriteReceipt) {
    await this.access.require(key, receipt.projectId, dataWriteScopes[receipt.action]);
  }

  private run<R extends CliLifecycleReceipt | CliLibraryWriteReceipt | CliDataWriteReceipt>(
    principal: CliCredential, operationId: string, input: unknown, scope: CliScope,
    execute: (key: CliCredential, manager: EntityManager) => Promise<R>,
    checkReplay: (key: CliCredential, receipt: CliOperation['receipt'], manager: EntityManager) => Promise<void>,
  ) {
    const requestHash = projectRequestHash(input);
    return this.dataSource.transaction('READ COMMITTED', async (manager) => {
      const key = await this.credentials.lockActive(principal, manager);
      requireCliScope(key, scope);
      const operations = manager.getRepository(CliOperation);
      const previous = await operations.findOneBy({ familyId: key.familyId, operationId });
      if (previous) {
        if (previous.requestHash !== requestHash) throw cliError(409, 'OPERATION_ID_REUSED', '操作 ID 已用于其他请求');
        await checkReplay(key, previous.receipt, manager);
        return previous.receipt as R;
      }

      const receipt = await execute(key, manager);
      await operations.insert({ familyId: key.familyId, operationId, keyId: key.id, planId: null, requestHash, receipt });
      if ('draftRevision' in receipt) await appendCliProjectWrite(manager, receipt);
      return receipt;
    });
  }
}
