import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { LessThan, Repository } from 'typeorm';
import { AgentRunStatus } from './agent.types';
import { AgentRun } from './entities/agent-run.entity';
import { AgentRunService } from './agent-run.service';

const STALE_PLANNING_MS = 20 * 60 * 1000;

/** 进程在 Provider 调用中退出时，将长期 PLANNING 的 Run 收敛为可解释失败。 */
@Injectable()
export class AgentRunRecoveryService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AgentRunRecoveryService.name);
  private recoveryTimer: NodeJS.Timeout | null = null;

  constructor(
    @InjectRepository(AgentRun)
    private readonly runRepository: Repository<AgentRun>,
    private readonly runService: AgentRunService,
  ) {}

  onModuleInit() {
    void this.recoverStalePlanning();
    this.recoveryTimer = setInterval(() => {
      void this.recoverStalePlanning();
    }, 60_000);
    this.recoveryTimer.unref();
  }

  onModuleDestroy() {
    if (this.recoveryTimer) clearInterval(this.recoveryTimer);
    this.recoveryTimer = null;
  }

  private async recoverStalePlanning() {
    try {
      const runs = await this.runRepository.find({
        where: {
          status: AgentRunStatus.PLANNING,
          updatedAt: LessThan(new Date(Date.now() - STALE_PLANNING_MS)),
        },
        order: { updatedAt: 'ASC' },
        take: 100,
      });
      for (const run of runs) {
        await this.runService.failPlanning(
          run.userId,
          run.id,
          'AGENT_PLANNING_INTERRUPTED',
          'Agent 规划进程中断或超时，请重新提交任务',
        );
      }
    } catch (error) {
      this.logger.warn(
        `Agent 规划恢复扫描失败：${error instanceof Error ? error.message : 'unknown'}`,
      );
    }
  }
}
