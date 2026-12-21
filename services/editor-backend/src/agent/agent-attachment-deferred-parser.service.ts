import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import { Worker } from 'node:worker_threads';
import { In, Repository } from 'typeorm';
import { AGENT_ATTACHMENT_STORAGE_ROOT } from './agent-attachment.constants';
import {
  AgentAttachmentStatus,
  AgentAttachmentType,
} from './agent-attachment.types';
import { AgentAttachment } from './entities/agent-attachment.entity';

type AttachmentWorkerResult =
  | { ok: true; text: string }
  | { ok: false; error: string };

const DEFERRED_TYPES = [
  AgentAttachmentType.PDF,
  AgentAttachmentType.DOCX,
  AgentAttachmentType.SPREADSHEET,
];
const PARSE_LEASE_TIMEOUT_MS = 2 * 60 * 1000;

@Injectable()
export class AgentAttachmentDeferredParserService
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(
    AgentAttachmentDeferredParserService.name,
  );
  private readonly queue: string[] = [];
  private readonly queuedIds = new Set<string>();
  private activeWorkers = 0;
  private recoveryTimer: NodeJS.Timeout | null = null;
  private lastRecoveryWarningAt = 0;

  constructor(
    @InjectRepository(AgentAttachment)
    private readonly attachmentRepository: Repository<AgentAttachment>,
  ) {}

  /** 应用重启后持续补扫未完成任务；数据表尚未迁移时不阻断启动。 */
  async onModuleInit() {
    await this.recoverPending();
    this.recoveryTimer = setInterval(() => {
      void this.recoverPending();
    }, 30_000);
    this.recoveryTimer.unref();
  }

  onModuleDestroy() {
    if (this.recoveryTimer) clearInterval(this.recoveryTimer);
    this.recoveryTimer = null;
  }

  private async recoverPending() {
    try {
      const staleBefore = new Date(Date.now() - PARSE_LEASE_TIMEOUT_MS);
      await this.attachmentRepository
        .createQueryBuilder()
        .update(AgentAttachment)
        .set({ status: AgentAttachmentStatus.PENDING_PARSE })
        .where('status = :status', { status: AgentAttachmentStatus.PARSING })
        .andWhere('updatedAt < :staleBefore', { staleBefore })
        .execute();
      const pending = await this.attachmentRepository.find({
        where: {
          status: AgentAttachmentStatus.PENDING_PARSE,
          fileType: In(DEFERRED_TYPES),
        },
        take: 100,
        order: { createdAt: 'ASC' },
      });
      this.schedule(pending);
    } catch (error) {
      const now = Date.now();
      if (now - this.lastRecoveryWarningAt < 60_000) return;
      this.lastRecoveryWarningAt = now;
      this.logger.warn(
        `Agent 附件恢复扫描暂不可用：${error instanceof Error ? error.message : 'unknown'}`,
      );
    }
  }

  schedule(attachments: AgentAttachment[]) {
    for (const attachment of attachments) {
      if (
        attachment.status !== AgentAttachmentStatus.PENDING_PARSE ||
        !DEFERRED_TYPES.includes(attachment.fileType) ||
        this.queuedIds.has(attachment.id)
      ) {
        continue;
      }
      this.queuedIds.add(attachment.id);
      this.queue.push(attachment.id);
    }
    this.pump();
  }

  private pump() {
    while (this.activeWorkers < 2 && this.queue.length) {
      const attachmentId = this.queue.shift();
      if (!attachmentId) return;
      this.activeWorkers += 1;
      void this.parseOne(attachmentId).finally(() => {
        this.activeWorkers -= 1;
        this.queuedIds.delete(attachmentId);
        this.pump();
      });
    }
  }

  private async parseOne(attachmentId: string) {
    const claim = await this.attachmentRepository
      .createQueryBuilder()
      .update(AgentAttachment)
      .set({
        status: AgentAttachmentStatus.PARSING,
        parseError: null,
      })
      .where('id = :attachmentId', { attachmentId })
      .andWhere('status = :status', {
        status: AgentAttachmentStatus.PENDING_PARSE,
      })
      .execute();
    if (claim.affected !== 1) return;

    const attachment = await this.attachmentRepository
      .createQueryBuilder('attachment')
      .addSelect('attachment.storageKey')
      .where('attachment.id = :attachmentId', { attachmentId })
      .andWhere('attachment.status = :status', {
        status: AgentAttachmentStatus.PARSING,
      })
      .getOne();
    if (!attachment) return;

    const claimedRevision = attachment.revision;
    let status: AgentAttachmentStatus;
    let extractedText: string | null;
    let parseError: string | null;
    try {
      const result = await this.runWorker(attachment);
      if (!result.ok) throw new Error(result.error);
      extractedText = result.text;
      parseError = null;
      status = AgentAttachmentStatus.READY;
    } catch (error) {
      extractedText = null;
      parseError = (
        error instanceof Error ? error.message : 'ATTACHMENT_PARSE_FAILED'
      ).slice(0, 2000);
      status = AgentAttachmentStatus.FAILED;
    }
    await this.attachmentRepository
      .createQueryBuilder()
      .update(AgentAttachment)
      .set({
        extractedText,
        parseError,
        parserVersion: 'isolated-v1',
        status,
      })
      .where('id = :attachmentId', { attachmentId })
      .andWhere('status = :status', { status: AgentAttachmentStatus.PARSING })
      .andWhere('revision = :claimedRevision', { claimedRevision })
      .execute();
  }

  private runWorker(
    attachment: AgentAttachment,
  ): Promise<AttachmentWorkerResult> {
    const workerPath = resolve(
      __dirname,
      'workers',
      'agent-attachment.worker.js',
    );
    const filePath = this.resolveStoragePath(attachment.storageKey);

    return new Promise((resolvePromise, rejectPromise) => {
      const worker = new Worker(workerPath, {
        workerData: { filePath, fileType: attachment.fileType },
        resourceLimits: {
          maxOldGenerationSizeMb: 160,
          maxYoungGenerationSizeMb: 32,
          stackSizeMb: 4,
        },
      });
      let settled = false;
      const timeout = setTimeout(() => {
        if (settled) return;
        settled = true;
        void worker.terminate();
        rejectPromise(new Error('ATTACHMENT_PARSE_TIMEOUT'));
      }, 30_000);

      const finish = (callback: () => void) => {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);
        callback();
        void worker.terminate();
      };
      worker.once('message', (result: AttachmentWorkerResult) =>
        finish(() => resolvePromise(result)),
      );
      worker.once('error', (error) => finish(() => rejectPromise(error)));
      worker.once('exit', (code) => {
        if (!settled && code !== 0) {
          finish(() =>
            rejectPromise(new Error(`ATTACHMENT_WORKER_EXIT_${code}`)),
          );
        }
      });
    });
  }

  private resolveStoragePath(storageKey: string): string {
    const filePath = resolve(AGENT_ATTACHMENT_STORAGE_ROOT, storageKey);
    const relativePath = relative(AGENT_ATTACHMENT_STORAGE_ROOT, filePath);
    if (
      !relativePath ||
      relativePath.startsWith(`..${sep}`) ||
      relativePath === '..' ||
      isAbsolute(relativePath)
    ) {
      throw new Error('INVALID_ATTACHMENT_STORAGE_PATH');
    }
    return filePath;
  }
}
