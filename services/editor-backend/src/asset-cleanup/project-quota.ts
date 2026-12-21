import { ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DataSource, type EntityManager } from 'typeorm';
import { Model } from '../models/entities/model.entity';
import { Project } from '../projects/entities/project.entity';
import { Resource } from '../resources/entities/resource.entity';

const LIMIT_BYTES = 5_000_000_000;
const LEASE_MS = 15 * 60 * 1000;
const MEBIBYTE = 1024 * 1024;

export const MEDIA_UPLOAD_LIMITS = {
  image: 10 * MEBIBYTE,
  video: 100 * MEBIBYTE,
};

export type ProjectAssetReservation = { id: string; projectId: string; bytes: number };

@Injectable()
export class ProjectAssetQuota {
  private readonly logger = new Logger(ProjectAssetQuota.name);

  constructor(private readonly dataSource: DataSource) {}

  usage(projectId: string) {
    return this.dataSource.transaction('REPEATABLE READ', (manager) => this.readUsage(projectId, manager));
  }

  private async readUsage(projectId: string, manager: EntityManager) {
    const resources = await manager.getRepository(Resource).createQueryBuilder('asset')
      .select('asset.resourceType', 'type').addSelect('SUM(asset.fileSize)', 'bytes')
      .where('asset.scope = :scope AND asset.projectId = :projectId', { scope: 'project', projectId })
      .andWhere("JSON_EXTRACT(asset.metadata, '$.quotaRejected') IS NULL")
      .groupBy('asset.resourceType').getRawMany<{ type: string; bytes: string }>();
    const models = await manager.getRepository(Model).createQueryBuilder('asset')
      .select('SUM(asset.fileSize)', 'bytes')
      .where('asset.scope = :scope AND asset.projectId = :projectId', { scope: 'project', projectId })
      .andWhere("JSON_EXTRACT(asset.fileDetails, '$.cleanupCompletedAt') IS NULL")
      .andWhere("JSON_EXTRACT(asset.fileDetails, '$.quotaRejected') IS NULL")
      .getRawOne<{ bytes: string | null }>();
    const [reserved] = await manager.query<{ bytes: string | null }[]>(
      'SELECT SUM(bytes) AS bytes FROM project_asset_reservations WHERE projectId = ? AND expiresAt > UTC_TIMESTAMP(3)',
      [projectId],
    );
    const byType = resources.map(({ type, bytes }) => ({ type, bytes: Number(bytes) }));
    const modelBytes = Number(models?.bytes) || 0;
    const modelRow = byType.find(({ type }) => type === 'model');
    if (modelRow) modelRow.bytes += modelBytes;
    else if (modelBytes) byType.push({ type: 'model', bytes: modelBytes });
    const usedBytes = byType.reduce((total, row) => total + row.bytes, 0);
    const reservedBytes = Number(reserved.bytes) || 0;
    return {
      byType,
      limitBytes: LIMIT_BYTES,
      usedBytes,
      reservedBytes,
      remainingBytes: Math.max(0, LIMIT_BYTES - usedBytes - reservedBytes),
    };
  }

  async reserve(projectId: string, bytes: number, transaction?: EntityManager): Promise<ProjectAssetReservation> {
    const reserve = async (manager: EntityManager) => {
      const project = await lockAssetProject(manager, projectId);
      if (!project) throw new NotFoundException('项目不存在');
      const usage = await this.readUsage(projectId, manager);
      if (bytes > usage.remainingBytes) {
        const format = (value: number) => value >= 1_000_000
          ? `${(value / 1_000_000).toLocaleString('zh-CN', { maximumFractionDigits: 2 })} MB`
          : `${value.toLocaleString('zh-CN')} B`;
        throw new ConflictException(`项目剩余 ${format(usage.remainingBytes)}，文件大小 ${format(bytes)}`);
      }

      const id = randomUUID();
      await manager.query(
        'DELETE FROM project_asset_reservations WHERE projectId = ? AND expiresAt <= UTC_TIMESTAMP(3)',
        [projectId],
      );
      await manager.query(
        'INSERT INTO project_asset_reservations (id, projectId, bytes, expiresAt) VALUES (?, ?, ?, TIMESTAMPADD(MICROSECOND, ?, UTC_TIMESTAMP(3)))',
        [id, projectId, bytes, LEASE_MS * 1000],
      );
      return { id, projectId, bytes };
    };
    return transaction ? reserve(transaction) : this.dataSource.transaction('READ COMMITTED', reserve);
  }

  async consume(manager: EntityManager, reservation: ProjectAssetReservation) {
    const result = await manager.query<{ affectedRows: number }>(
      'DELETE FROM project_asset_reservations WHERE id = ? AND projectId = ? AND bytes = ? AND expiresAt > UTC_TIMESTAMP(3)',
      [reservation.id, reservation.projectId, reservation.bytes],
    );
    return result.affectedRows === 1;
  }

  async release(reservation: Pick<ProjectAssetReservation, 'id'>, manager?: EntityManager) {
    if (manager) {
      await manager.query('DELETE FROM project_asset_reservations WHERE id = ?', [reservation.id]);
      return;
    }
    try {
      await this.dataSource.query('DELETE FROM project_asset_reservations WHERE id = ?', [reservation.id]);
    } catch (error) {
      this.logger.warn(`容量预留 ${reservation.id} 释放失败，将按有效期回收`, error);
    }
  }
}

export function lockAssetProject(manager: EntityManager, projectId: string) {
  return manager.getRepository(Project).findOne({
    where: { id: projectId },
    lock: { mode: 'pessimistic_write' },
  });
}
