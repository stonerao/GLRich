import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import type { cliFileSourceImportSchema } from '@w3d/contracts/schemas';
import { randomUUID } from 'node:crypto';
import { DataSource, LessThanOrEqual, type QueryRunner } from 'typeorm';
import type { z } from 'zod';
import { FileSource } from '../data-access/entities/file-source.entity';
import { FileSourceService } from '../data-access/file-source.service';
import { projectRequestHash } from '../projects/project-creation-requests';
import { CliCredentials } from './credentials';
import { CliCredential, CliOperation, type CliFileSourceImportReceipt } from './entities';
import { CliProjectAccess } from './project-access';
import { cliError } from './protocol';
import { fileSourceParseOptions, requireFileSourceUpload } from './file-source-input';

type ImportInput = z.infer<typeof cliFileSourceImportSchema>;
type OperationKey = Pick<CliOperation, 'familyId' | 'operationId'>;
type Prepared = ReturnType<FileSourceService['prepareCliImport']>;
type Pending = Exclude<CliFileSourceImportReceipt, { status: 'succeeded' }>;
type Running = Extract<Pending, { status: 'running' }>;
type Begin = { receipt: Extract<CliFileSourceImportReceipt, { status: 'succeeded' }> } |
  { receipt: Pending; prepared: Prepared };
const STAGE_TTL_MS = 24 * 60 * 60_000;
const SWEEP_INTERVAL_MS = 60_000;
const SWEEP_RETRY_MS = 15 * 60_000;

function runningReceipt({ action, projectId, operationId, kind, sourceId }: Pending, sha256: string): Running {
  return { action, projectId, operationId, kind, sourceId, sha256, status: 'running' };
}

@Injectable()
export class CliFileSourceImports implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(CliFileSourceImports.name);
  private timer?: NodeJS.Timeout;
  private sweep?: Promise<void>;

  constructor(
    private readonly db: DataSource,
    private readonly access: CliProjectAccess,
    private readonly credentials: CliCredentials,
    private readonly files: FileSourceService,
  ) {}

  onModuleInit() {
    this.timer = setInterval(() => {
      this.sweep ??= this.sweepExpired().catch(() => {
        this.logger.warn('文件导入暂存盘点失败，将在下次回收时重试');
      }).finally(() => { this.sweep = undefined; });
    }, SWEEP_INTERVAL_MS).unref();
  }

  async onModuleDestroy() {
    clearInterval(this.timer);
    await this.sweep;
  }

  async import(key: CliCredential, projectId: string, input: ImportInput, file?: Express.Multer.File) {
    const upload = requireFileSourceUpload(input, file);
    const operation = { familyId: key.familyId, operationId: input.operationId };
    const requestHash = projectRequestHash({ action: 'data-source.import-file', projectId, input });
    const started = await this.begin(key, projectId, operation, requestHash, input, upload.buffer);
    if (!('prepared' in started)) return started.receipt;
    return this.apply(key, operation, started.receipt, input, upload, started.prepared);
  }

  private begin(key: CliCredential, projectId: string, operation: OperationKey, requestHash: string, input: ImportInput, bytes: Buffer): Promise<Begin> {
    return this.db.transaction('READ COMMITTED', async (manager) => {
      const active = await this.credentials.lockActive(key, manager);
      await this.access.require(active, projectId, 'data:source-import', manager);
      const previous = await manager.findOneBy(CliOperation, operation);
      if (previous && (previous.requestHash !== requestHash || !('action' in previous.receipt) || previous.receipt.action !== 'data-source.import-file')) {
        throw cliError(409, 'OPERATION_ID_REUSED', '操作 ID 已用于其他文件或请求');
      }
      const receipt = previous?.receipt as CliFileSourceImportReceipt | undefined;
      if (receipt?.status === 'succeeded') return { receipt };
      const prepared = this.files.prepareCliImport(input.fileName, bytes, fileSourceParseOptions(input));
      if (receipt) return { receipt, prepared };
      const pending = {
        action: 'data-source.import-file', status: 'running', kind: 'file', projectId, operationId: operation.operationId, sourceId: randomUUID(), sha256: input.sha256,
      } as const;
      await manager.insert(CliOperation, { ...operation, keyId: active.id, planId: null, requestHash, receipt: pending });
      return { receipt: pending, prepared };
    });
  }

  private async apply(key: CliCredential, operation: OperationKey, receipt: Pending, input: ImportInput, file: Express.Multer.File, prepared: Prepared) {
    const { sourceId, projectId } = receipt;
    const applied = await this.withSourceLock(sourceId, async (runner) => {
      const current = await runner.manager.findOneByOrFail(CliOperation, operation);
      if (!('action' in current.receipt) || current.receipt.action !== receipt.action || current.receipt.sourceId !== sourceId) {
        throw cliError(409, 'FILE_SOURCE_IMPORT_STATE_CONFLICT', '文件导入状态不匹配，请查询原操作');
      }
      if (current.receipt.status === 'succeeded') return current.receipt;
      if (await runner.manager.existsBy(FileSource, { id: sourceId })) {
        throw cliError(409, 'FILE_SOURCE_IMPORT_STATE_CONFLICT', '文件来源已登记，请核对原操作状态');
      }
      const running = runningReceipt(current.receipt, input.sha256);
      await runner.manager.transaction('READ COMMITTED', async (manager) => {
        const active = await this.credentials.lockActive(key, manager);
        await this.access.require(active, projectId, 'data:source-import', manager);
        await manager.update(CliOperation, operation, {
          receipt: running, fileImportDeadline: new Date(Date.now() + STAGE_TTL_MS),
        });
      });
      // MySQL 建表会隐式提交。来源仍不可见，重试只重建由本次操作生成的表。
      await this.files.stageCliImport(runner, sourceId, prepared);
      const upload = await this.files.saveUpload(key.userId, file, sourceId);
      return this.commit(runner, key, operation, running, input, upload, prepared);
    });
    return applied ?? runningReceipt(receipt, input.sha256);
  }

  private async withSourceLock<T>(sourceId: string, execute: (runner: QueryRunner) => Promise<T>) {
    const runner = this.db.createQueryRunner();
    const lock = 'cli-file-import:' + sourceId;
    let held = false;
    try {
      await runner.connect();
      const [result] = await runner.query('SELECT GET_LOCK(?, 0) AS acquired', [lock]);
      held = Number(result.acquired) === 1;
      if (held) return await execute(runner);
    } finally {
      try {
        if (held) await runner.query('SELECT RELEASE_LOCK(?)', [lock]);
      } finally {
        await runner.release();
      }
    }
  }

  async sweepExpired(now = new Date()) {
    const expired = LessThanOrEqual(now);
    const candidates = await this.db.manager.find(CliOperation, {
      where: { fileImportCleanupAt: expired }, order: { fileImportCleanupAt: 'ASC' }, take: 32,
    });
    for (const { familyId, operationId, receipt } of candidates) {
      if (!('action' in receipt) || receipt.action !== 'data-source.import-file') continue;
      const operation = { familyId, operationId };
      await this.withSourceLock(receipt.sourceId, async (runner) => {
        const { manager } = runner;
        const current = await manager.findOneBy(CliOperation, { ...operation, fileImportCleanupAt: expired });
        const pending = current?.receipt;
        if (!pending || !('action' in pending) || pending.action !== 'data-source.import-file' ||
            pending.status !== 'running' || pending.sourceId !== receipt.sourceId) return;
        try {
          const owner = await manager.findOneByOrFail(CliCredential, { id: current.keyId, familyId });
          await this.files.removeAbandonedCliImport(runner, pending.sourceId, owner.userId);
          await manager.update(CliOperation, operation, {
            fileImportDeadline: null,
            receipt: {
              ...pending, status: 'failed',
              error: { code: 'FILE_SOURCE_IMPORT_STAGE_EXPIRED', message: '未完成的文件导入暂存已回收，可用原文件和操作 ID 重试' },
            },
          });
        } catch {
          await manager.update(CliOperation, operation, { fileImportDeadline: new Date(now.getTime() + SWEEP_RETRY_MS) });
          this.logger.warn(`文件导入暂存回收失败，将重试操作 ${operationId}`);
        }
      });
    }
  }

  private async commit(
    runner: QueryRunner, key: CliCredential, operation: OperationKey, receipt: Running,
    input: ImportInput, upload: Awaited<ReturnType<FileSourceService['saveUpload']>>, prepared: Prepared,
  ) {
    await runner.startTransaction('READ COMMITTED');
    try {
      const active = await this.credentials.lockActive(key, runner.manager);
      await this.access.require(active, receipt.projectId, 'data:source-import', runner.manager, true);
      await this.files.saveCliImport(runner.manager, {
        sourceId: receipt.sourceId, userId: active.userId, name: input.name, remark: input.remark, upload, prepared,
      });
      const saved = { ...receipt, status: 'succeeded', version: 1, rowCount: prepared.rowCount, sheetCount: prepared.sheets.length } as const;
      await runner.manager.update(CliOperation, operation, { receipt: saved, fileImportDeadline: null });
      await runner.commitTransaction();
      return saved;
    } catch (error) {
      if (runner.isTransactionActive) await runner.rollbackTransaction();
      throw error;
    }
  }
}
