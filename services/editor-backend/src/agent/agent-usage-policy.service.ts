import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { AgentRunStatus } from './agent.types';
import { AgentAttachment } from './entities/agent-attachment.entity';
import { AgentRun } from './entities/agent-run.entity';

const MAX_RUNS_PER_MINUTE = 10;
const MAX_CONCURRENT_PLANS = 2;
const MAX_UPLOAD_FILES_PER_MINUTE = 50;
const MAX_USER_ATTACHMENT_BYTES = 500 * 1024 * 1024;

/** MySQL 用户级 advisory lock 保证检查与占用串行，避免多实例 TOCTOU。 */
@Injectable()
export class AgentUsagePolicyService {
  constructor(private readonly dataSource: DataSource) {}

  async withPlanningLock<T>(
    userId: string,
    operation: (manager: EntityManager) => Promise<T>,
  ): Promise<T> {
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    try {
      return await this.withUserLock(
        queryRunner.manager,
        'plan',
        userId,
        async () => {
          await queryRunner.startTransaction();
          try {
            const result = await operation(queryRunner.manager);
            await queryRunner.commitTransaction();
            return result;
          } catch (error) {
            if (queryRunner.isTransactionActive) {
              await queryRunner.rollbackTransaction();
            }
            throw error;
          }
        },
      );
    } finally {
      await queryRunner.release();
    }
  }

  async assertPlanningQuota(
    manager: EntityManager,
    userId: string,
    currentRunId: string,
  ): Promise<void> {
    const minuteAgo = new Date(Date.now() - 60_000);
    const repository = manager.getRepository(AgentRun);
    const [recentRuns, activePlans] = await Promise.all([
      repository
        .createQueryBuilder('run')
        .where('run.userId = :userId', { userId })
        .andWhere('run.id <> :currentRunId', { currentRunId })
        .andWhere('run.startedAt >= :minuteAgo', { minuteAgo })
        .getCount(),
      repository
        .createQueryBuilder('run')
        .where('run.userId = :userId', { userId })
        .andWhere('run.id <> :currentRunId', { currentRunId })
        .andWhere('run.status = :status', {
          status: AgentRunStatus.PLANNING,
        })
        .getCount(),
    ]);
    if (
      recentRuns >= MAX_RUNS_PER_MINUTE ||
      activePlans >= MAX_CONCURRENT_PLANS
    ) {
      this.reject('AGENT_PLAN_RATE_LIMITED', 'Agent 请求过于频繁，请稍后重试');
    }
  }

  async withUploadQuota<T>(
    userId: string,
    incomingBytes: number,
    incomingFiles: number,
    operation: () => Promise<T>,
  ): Promise<T> {
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    try {
      return await this.withUserLock(
        queryRunner.manager,
        'upload',
        userId,
        async () => {
          const minuteAgo = new Date(Date.now() - 60_000);
          const repository = queryRunner.manager.getRepository(AgentAttachment);
          const [recentFiles, usage] = await Promise.all([
            repository
              .createQueryBuilder('attachment')
              .where('attachment.userId = :userId', { userId })
              .andWhere('attachment.createdAt >= :minuteAgo', { minuteAgo })
              .getCount(),
            repository
              .createQueryBuilder('attachment')
              .select('COALESCE(SUM(attachment.fileSize), 0)', 'totalBytes')
              .where('attachment.userId = :userId', { userId })
              .getRawOne<{ totalBytes: string | number }>(),
          ]);
          const totalBytes = Number(usage?.totalBytes ?? 0);
          if (recentFiles + incomingFiles > MAX_UPLOAD_FILES_PER_MINUTE) {
            this.reject(
              'AGENT_UPLOAD_RATE_LIMITED',
              '附件上传过于频繁，请稍后重试',
            );
          }
          if (totalBytes + incomingBytes > MAX_USER_ATTACHMENT_BYTES) {
            this.reject(
              'AGENT_ATTACHMENT_QUOTA_EXCEEDED',
              'Agent 私有附件已达到 500MB 配额，请联系管理员清理旧附件后重试',
            );
          }
          return operation();
        },
      );
    } finally {
      await queryRunner.release();
    }
  }

  private async withUserLock<T>(
    manager: EntityManager,
    metric: 'plan' | 'upload',
    userId: string,
    operation: () => Promise<T>,
  ): Promise<T> {
    const lockName = `agent-${metric}:${userId}`;
    const rows = await manager.query<
      Array<{ acquired: string | number | null }>
    >('SELECT GET_LOCK(?, 5) AS acquired', [lockName]);
    if (Number(rows[0]?.acquired) !== 1) {
      this.reject('AGENT_USAGE_LOCK_BUSY', 'Agent 请求较多，请稍后重试');
    }
    try {
      return await operation();
    } finally {
      await manager.query('SELECT RELEASE_LOCK(?)', [lockName]);
    }
  }

  private reject(code: string, message: string): never {
    throw new HttpException({ code, message }, HttpStatus.TOO_MANY_REQUESTS);
  }
}
