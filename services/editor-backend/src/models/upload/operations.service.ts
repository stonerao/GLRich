import { ConflictException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomBytes } from 'node:crypto';
import { EntityManager, Repository } from 'typeorm';
import { ModelUpload } from '../entities/model-upload.entity';

@Injectable()
export class ModelUploadOperations {
  constructor(
    @InjectRepository(ModelUpload)
    private readonly uploads: Repository<ModelUpload>,
  ) {}

  async reserve(
    userId: string,
    clientUploadId: string,
    fingerprint: string,
    target: ModelUpload['target'],
  ) {
    const now = new Date();
    await this.uploads
      .createQueryBuilder()
      .insert()
      .values({
        id: randomBytes(16).toString('hex'),
        userId,
        clientUploadId,
        fingerprint,
        target,
        status: 'error',
        leaseToken: null,
        leaseExpiresAt: null,
        createdAt: now,
        updatedAt: now,
      })
      .orIgnore()
      .execute();
    return this.uploads.manager.transaction(async (manager) => {
      const upload = await manager.findOneOrFail(ModelUpload, {
        where: { userId, clientUploadId },
        lock: { mode: 'pessimistic_write' },
      });
      if (upload.fingerprint !== fingerprint)
        throw new ConflictException({
          code: 'MODEL_UPLOAD_KEY_CONFLICT',
          message: '该上传编号已绑定其他模型或目标，请重新导出',
        });
      if (upload.status === 'complete') return upload;
      if (
        upload.status === 'processing' &&
        upload.leaseExpiresAt &&
        upload.leaseExpiresAt > now
      ) {
        throw new ConflictException({
          code: 'MODEL_UPLOAD_IN_PROGRESS',
          message: '模型正在入库，请稍后重新检测',
        });
      }
      upload.status = 'processing';
      upload.leaseToken = randomBytes(16).toString('hex');
      upload.leaseExpiresAt = new Date(now.getTime() + 60_000);
      upload.updatedAt = now;
      return manager.save(upload);
    });
  }

  async commit(
    upload: ModelUpload,
    persist: (manager: EntityManager) => Promise<void | boolean>,
  ) {
    return this.uploads.manager.transaction(async (manager) => {
      const current = await manager.findOneOrFail(ModelUpload, {
        where: { id: upload.id },
        lock: { mode: 'pessimistic_write' },
      });
      if (current.leaseToken !== upload.leaseToken)
        throw new ConflictException({
          code: 'MODEL_UPLOAD_IN_PROGRESS',
          message: '上传已由另一个请求接管，请查询入库结果',
        });
      const registered = (await persist(manager)) !== false;
      current.status = registered ? 'complete' : 'error';
      current.leaseToken = null;
      current.leaseExpiresAt = null;
      current.updatedAt = new Date();
      await manager.save(current);
      return registered;
    });
  }

  async fail(upload: ModelUpload) {
    await this.uploads.update(
      { id: upload.id, leaseToken: upload.leaseToken! },
      {
        status: 'error',
        leaseToken: null,
        leaseExpiresAt: null,
        updatedAt: new Date(),
      },
    );
  }

  find(userId: string, clientUploadId: string) {
    return this.uploads.findOne({ where: { userId, clientUploadId } });
  }
}
