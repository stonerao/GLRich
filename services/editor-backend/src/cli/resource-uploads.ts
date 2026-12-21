import { HttpException, Injectable, Logger } from '@nestjs/common';
import type { cliResourceUploadSchema } from '@w3d/contracts/schemas';
import { DataSource, type EntityManager } from 'typeorm';
import type { z } from 'zod';
import { ProjectAssetQuota, type ProjectAssetReservation } from '../asset-cleanup/project-quota';
import { AssetCleanupService } from '../asset-cleanup/service';
import { requestAssetCleanup } from '../asset-cleanup/state';
import { projectRequestHash } from '../projects/project-creation-requests';
import { Resource } from '../resources/entities/resource.entity';
import { ResourcesService } from '../resources/resources.service';
import { ResourceStorageAdapter } from '../resources/storage/adapter';
import { resourceSummary } from './assets';
import { CliCredentials } from './credentials';
import { CliOperation, type CliCredential, type CliResourceUploadReceipt } from './entities';
import { CliProjectAccess } from './project-access';
import { cliError } from './protocol';
import { validateResourceFiles } from './resource-upload-files';

const LEASE_MS = 5 * 60_000;
const CLEANUP_DELAY_MS = 15 * 60_000;
const inProgress = () => cliError(409, 'RESOURCE_UPLOAD_IN_PROGRESS', '资源正在入库，请查询上传状态');
const leaseExpired = { code: 'RESOURCE_UPLOAD_LEASE_EXPIRED', message: '资源登记已超时，请用原操作 ID 重传' };
const failure = { code: 'RESOURCE_UPLOAD_FAILED', message: '资源未完成登记，请核对错误后重传' };

type UploadInput = z.infer<typeof cliResourceUploadSchema>;
type UploadKey = { familyId: string; operationId: string };
type BeginResult = { reservation: ProjectAssetReservation } | { previous: CliResourceUploadReceipt };

export function isResourceUpload(receipt: CliOperation['receipt']): receipt is CliResourceUploadReceipt {
  return 'action' in receipt && receipt.action === 'asset.upload.resource';
}

@Injectable()
export class CliResourceUploads {
  private readonly logger = new Logger(CliResourceUploads.name);

  constructor(
    private readonly db: DataSource,
    private readonly access: CliProjectAccess,
    private readonly credentials: CliCredentials,
    private readonly resources: ResourcesService,
    private readonly storage: ResourceStorageAdapter,
    private readonly quota: ProjectAssetQuota,
    private readonly cleanup: AssetCleanupService,
  ) {}

  async upload(
    key: CliCredential, projectId: string, input: UploadInput, upload: Express.Multer.File, preview?: Express.Multer.File,
  ) {
    const { file, thumbnail } = validateResourceFiles(input.type, upload, preview);
    const metadata = input.type === 'font'
      ? { fontFamily: input.name, fontWeight: 'normal', fontStyle: 'normal', fontCategory: 'CUSTOM', format: file.extension }
      : {};
    const resource = this.resources.prepareUpload({
      scope: 'project', projectId, resourceName: input.name, resourceType: input.type,
    }, file, thumbnail, { id: key.userId }, metadata);
    this.storage.prepareWrite(resource, file, thumbnail);
    const { sha256, thumbnailSha256 } = resource.metadata.reference;
    const operation = { familyId: key.familyId, operationId: input.operationId };
    const requestHash = projectRequestHash({
      action: 'asset.upload.resource', projectId, ...input,
      originalFileName: resource.originalFileName, sha256, thumbnailSha256, thumbnailFormat: thumbnail?.extension,
    });
    const started = await this.begin(key, operation, requestHash, resource);
    if ('previous' in started) {
      const result = await this.view(started.previous);
      if (result.status === 'removed') throw cliError(409, 'RESOURCE_UPLOAD_REMOVED', '该次上传的资源已被删除');
      return result;
    }
    try {
      await this.storage.write(resource, file, thumbnail);
      const receipt = await this.commit(key, operation, resource, started.reservation);
      if (receipt.status === 'failed') throw cliError(409, receipt.error.code, receipt.error.message);
      return this.view(receipt);
    } catch (error) {
      await this.fail(operation, resource, error).catch(() => {
        this.logger.warn('无法提前回收未登记资源，清理服务将在预留超时后处理');
      });
      throw error;
    } finally {
      await this.quota.release(started.reservation);
    }
  }

  async status(key: CliCredential, projectId: string, operationId: string) {
    await this.access.require(key, projectId, 'asset:read');
    const operation = await this.db.manager.findOneBy(CliOperation, { familyId: key.familyId, operationId });
    if (!operation || !isResourceUpload(operation.receipt) || operation.receipt.projectId !== projectId) {
      return { status: 'missing', projectId, operationId };
    }
    return this.view(operation.receipt);
  }

  async readOperation(key: CliCredential, receipt: CliResourceUploadReceipt) {
    await this.access.require(key, receipt.projectId, 'asset:read');
    return this.view(receipt);
  }

  private async view(receipt: CliResourceUploadReceipt) {
    const { action, projectId, operationId } = receipt;
    const base = { action, projectId, operationId };
    if (receipt.status === 'running') {
      if (receipt.leaseUntil <= Date.now()) return { ...base, status: 'failed', error: leaseExpired };
      return { ...base, status: 'running' };
    }
    if (receipt.status === 'failed') return receipt;
    const asset = await this.db.manager.findOneBy(Resource, { id: receipt.assetId, status: 1, scope: 'project', projectId });
    return asset ? { ...base, status: 'succeeded', resource: resourceSummary(asset) } : { ...base, status: 'removed' };
  }

  private begin(key: CliCredential, operation: UploadKey, requestHash: string, resource: Resource): Promise<BeginResult> {
    return this.db.transaction('READ COMMITTED', async (manager) => {
      const active = await this.credentials.lockActive(key, manager);
      const current = await this.lockOperation(manager, operation);
      await this.access.require(active, resource.projectId, 'resource:upload', manager, true);
      if (current) {
        const previous = current.receipt;
        if (!isResourceUpload(previous) || current.requestHash !== requestHash) {
          throw cliError(409, 'OPERATION_ID_REUSED', '操作 ID 已用于其他请求');
        }
        if (previous.status === 'succeeded') return { previous };
        if (previous.status === 'running') {
          if (previous.leaseUntil > Date.now()) throw inProgress();
          await this.quota.release({ id: previous.reservationId }, manager);
        }
      }
      const reservation = await this.quota.reserve(resource.projectId, Number(resource.fileSize), manager);
      const now = Date.now();
      // 文件写入前登记实际存储位置。进程异常退出时，由现有资源回收队列处理。
      requestAssetCleanup(resource);
      Object.assign(resource.metadata, { quotaRejected: true, cleanupAfter: now + CLEANUP_DELAY_MS });
      await manager.insert(Resource, resource);
      const receipt: CliResourceUploadReceipt = {
        action: 'asset.upload.resource', status: 'running', operationId: operation.operationId, projectId: resource.projectId,
        stagedAssetId: resource.id, reservationId: reservation.id, leaseUntil: now + LEASE_MS,
      };
      if (current) await manager.update(CliOperation, operation, { keyId: active.id, receipt });
      else await manager.insert(CliOperation, { ...operation, keyId: active.id, requestHash, receipt });
      return { reservation };
    });
  }

  private commit(key: CliCredential, operation: UploadKey, resource: Resource, reservation: ProjectAssetReservation) {
    return this.db.transaction('READ COMMITTED', async (manager) => {
      const active = await this.credentials.lockActive(key, manager);
      const current = await this.lockOperation(manager, operation);
      const claim = current?.receipt;
      if (!claim || !isResourceUpload(claim) || claim.status !== 'running' || claim.stagedAssetId !== resource.id) throw inProgress();
      if (claim.leaseUntil <= Date.now()) throw cliError(409, leaseExpired.code, leaseExpired.message);
      await this.access.require(active, resource.projectId, 'resource:upload', manager, true);
      const staged = await manager.findOne(Resource, { where: { id: resource.id, status: 0 }, lock: { mode: 'pessimistic_write' } });
      if (!staged) throw cliError(409, leaseExpired.code, leaseExpired.message);
      const { cleanupPending, cleanupAttempts, cleanupAfter, quotaRejected, ...metadata } = resource.metadata;
      resource.metadata = metadata;
      resource.status = 1;
      const accepted = await this.cleanup.persistUpload(manager, resource, reservation);
      const base = { action: claim.action, projectId: claim.projectId, operationId: claim.operationId };
      const receipt: CliResourceUploadReceipt = accepted ? { ...base, status: 'succeeded', assetId: resource.id }
        : { ...base, status: 'failed', error: leaseExpired };
      await manager.update(CliOperation, operation, { receipt });
      return receipt;
    });
  }

  private async fail(operation: UploadKey, resource: Resource, error: unknown) {
    const details = error instanceof HttpException ? error.getResponse() : null;
    const known = details && typeof details === 'object' && 'code' in details && typeof details.code === 'string' &&
      'message' in details && typeof details.message === 'string' && error instanceof HttpException && error.getStatus() < 500
      ? { code: details.code, message: details.message } : failure;
    const stageExists = await this.db.transaction('READ COMMITTED', async (manager) => {
      const current = await this.lockOperation(manager, operation);
      const claim = current?.receipt;
      if (claim && isResourceUpload(claim) && claim.status === 'running' && claim.stagedAssetId === resource.id) {
        const receipt: CliResourceUploadReceipt = {
          action: claim.action, operationId: claim.operationId, projectId: claim.projectId, status: 'failed', error: known,
        };
        await manager.update(CliOperation, operation, { receipt });
      }
      const staged = await manager.findOne(Resource, { where: { id: resource.id }, lock: { mode: 'pessimistic_write' } });
      if (staged?.status === 0) {
        staged.metadata.cleanupAfter = Date.now();
        await manager.save(Resource, staged);
      }
      return Boolean(staged);
    });
    // 一次旧上传若在回收完毕后才写完，只移除该次上传独有的存储版本。
    if (!stageExists) await this.storage.remove(resource);
    else await this.cleanup.cleanup('resource', resource.id);
  }

  private lockOperation(manager: EntityManager, where: UploadKey) {
    return manager.findOne(CliOperation, { where, lock: { mode: 'pessimistic_write' } });
  }
}
