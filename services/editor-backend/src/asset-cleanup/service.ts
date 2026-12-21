import {
  ConflictException,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { EntityManager } from 'typeorm';
import * as fs from 'node:fs/promises';
import { Model } from '../models/entities/model.entity';
import { CosModelStorage } from '../models/storage/cos.service';
import { localModelFilePath } from '../models/storage/local';
import { Resource } from '../resources/entities/resource.entity';
import { ResourceStorageAdapter } from '../resources/storage/adapter';
import type { CleanupKind } from './state';
import { requestAssetCleanup } from './state';
import {
  lockAssetProject,
  ProjectAssetQuota,
  type ProjectAssetReservation,
} from './project-quota';

@Injectable()
export class AssetCleanupService
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(AssetCleanupService.name);
  private timer?: NodeJS.Timeout;
  private running?: Promise<void>;

  constructor(
    private readonly dataSource: DataSource,
    private readonly resources: ResourceStorageAdapter,
    private readonly models: CosModelStorage,
    private readonly quota: ProjectAssetQuota,
  ) {}

  onApplicationBootstrap() {
    this.timer = setInterval(() => void this.drain(), 15_000);
    this.timer.unref();
    void this.drain();
  }

  async onModuleDestroy() {
    clearInterval(this.timer);
    await this.running;
  }

  drain() {
    this.running ||= this.runBatch()
      .catch((error: unknown) => this.logger.warn(this.message(error)))
      .finally(() => {
        this.running = undefined;
      });
    return this.running;
  }

  private message(error: unknown) {
    return error instanceof Error ? error.message : '资产清理失败';
  }

  async persistUpload(
    manager: EntityManager,
    asset: Model | Resource,
    reservation?: ProjectAssetReservation,
  ) {
    let accepted = true;
    if (asset.scope === 'project') {
      const project = await lockAssetProject(manager, asset.projectId);
      accepted = Boolean(project && reservation && await this.quota.consume(manager, reservation));
    }
    // 超时或项目已删时保留可重试的清理记录，不把失败上传计入已用容量。
    if (!accepted) {
      requestAssetCleanup(asset);
      if (asset instanceof Resource) asset.metadata.quotaRejected = true;
      else Object.assign(asset.fileDetails, { quotaRejected: true });
    }
    await manager.save(asset);
    return accepted;
  }

  private async runBatch() {
    for (const kind of ['model', 'resource'] as const) {
      const field = kind === 'model' ? 'fileDetails' : 'metadata';
      const jobs = await this.dataSource
        .getRepository<Model | Resource>(kind === 'model' ? Model : Resource)
        .createQueryBuilder('asset')
        .select(['asset.id'])
        .where(`JSON_EXTRACT(asset.${field}, '$.cleanupPending') = true`)
        .andWhere(
          kind === 'resource'
            ? 'asset.status = 0'
            : "JSON_EXTRACT(asset.fileDetails, '$.deleting') = true",
        )
        .andWhere(
          `COALESCE(JSON_EXTRACT(asset.${field}, '$.cleanupAfter'), 0) <= :now`,
          { now: Date.now() },
        )
        .orderBy(`JSON_EXTRACT(asset.${field}, '$.cleanupAfter')`, 'ASC')
        .addOrderBy('asset.id', 'ASC')
        .take(20)
        .getMany();
      for (const job of jobs) {
        try {
          await this.cleanup(kind, job.id, true);
        } catch (error: unknown) {
          this.logger.warn(`${kind}/${job.id} ${this.message(error)}`);
        }
      }
    }
  }

  async cleanup(kind: CleanupKind, id: string, scheduled = false) {
    const failure = await this.dataSource.transaction(async (manager) => {
      const repository = manager.getRepository<Model | Resource>(
        kind === 'model' ? Model : Resource,
      );
      const asset = await repository.findOne({
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!asset) return;
      const metadata =
        asset instanceof Resource
          ? asset.metadata || {}
          : asset.fileDetails || {};
      if (!metadata.cleanupPending) return;
      if (
        asset instanceof Resource
          ? asset.status !== 0
          : !asset.fileDetails.deleting
      )
        return;
      if (scheduled && Number(metadata.cleanupAfter || 0) > Date.now()) return;
      try {
        if (metadata.releasePins?.length || metadata.cleanupLegacyProtected) {
          throw new ConflictException('资产仍被发布版本引用');
        }
        if (asset instanceof Resource) {
          await this.resources.remove(asset);
        } else {
          if (asset.fileDetails.storage?.provider === 'cos') {
            await this.models.remove(asset);
          } else {
            for (const filename of Object.keys(
              asset.fileDetails.reference!.files,
            )) {
              await fs.rm(localModelFilePath(asset, filename), { force: true });
            }
          }
        }
      } catch (error: unknown) {
        const attempts = Number(metadata.cleanupAttempts || 0) + 1;
        const retry = {
          ...metadata,
          cleanupPending: true,
          cleanupAttempts: attempts,
          cleanupAfter:
            Date.now() +
            Math.min(300_000, 15_000 * 2 ** Math.min(attempts - 1, 5)),
          cleanupError: this.message(error).slice(0, 500),
        };
        if (asset instanceof Resource) asset.metadata = retry;
        else asset.fileDetails = retry;
        await repository.save(asset);
        return error;
      }
      if (asset instanceof Resource) {
        await repository.delete({ id });
      } else {
        // 保留模型墓碑，阻止旧公共 catalog 或迟到读取将模型重新登记。
        asset.fileDetails = {
          ...asset.fileDetails,
          cleanupPending: false,
          cleanupCompletedAt: new Date().toISOString(),
        };
        delete asset.fileDetails.cleanupAfter;
        delete asset.fileDetails.cleanupError;
        await repository.save(asset);
      }
    });
    if (failure) throw failure;
  }
}
