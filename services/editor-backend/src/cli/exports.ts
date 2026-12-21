import { HttpException, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import type { cliExportStartSchema } from '@w3d/contracts/schemas';
import { createHash, randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, open, rename, rm, writeFile } from 'node:fs/promises';
import { DataSource, In, IsNull, LessThanOrEqual, MoreThan, Not, type EntityManager } from 'typeorm';
import type { z } from 'zod';
import { ApiCompatProjectService } from '../api-compat/services/api-compat-project.service';
import { ApiCompatRuntimeExportService } from '../api-compat/services/api-compat-runtime-export.service';
import { ProjectReleasesService } from '../project-releases/project-releases.service';
import { projectRequestHash } from '../projects/project-creation-requests';
import { cliArtifactPath, cliArtifactRoot } from './artifact-storage';
import { CliCredentials } from './credentials';
import { assertRevision } from './draft-target';
import { CliExportJob, CliOperation, type CliCredential, type CliExportArtifact, type CliExportReceipt } from './entities';
import { CliProjectAccess, requireCliScope } from './project-access';
import { cliError } from './protocol';
import { isRuntimeReceipt } from './runtime-session';

const BUILD_LIMIT = 5 * 60_000;
const LEASE_TTL = BUILD_LIMIT + 60_000;
const ARTIFACT_TTL = 24 * 60 * 60_000;
const SNAPSHOT_LIMIT = 16 * 1024 * 1024;
const ARTIFACT_LIMIT = 512 * 1024 * 1024;
const unavailable = () => cliError(404, 'ARTIFACT_NOT_FOUND', '没有找到可下载的导出产物');
const revoked = { code: 'EXPORT_ACCESS_REVOKED', message: '申请导出的凭据或工程权限已变更' };
const incomplete = new Set(['queued', 'running']);

export function isExportReceipt(receipt: CliOperation['receipt']): receipt is CliExportReceipt {
  return 'action' in receipt && receipt.action === 'export.start';
}

function unauthorized(error: unknown) {
  return error instanceof HttpException && [401, 403, 404].includes(error.getStatus());
}

type Claim = { job: CliExportJob; receipt: CliExportReceipt; token: string; previousToken: string | null };

@Injectable()
export class CliExports implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger(CliExports.name);
  private readonly stopping = new AbortController();
  private timer?: NodeJS.Timeout;
  private active?: Promise<void>;
  private running?: { id: string; controller: AbortController };
  private nextSweep = 0;

  constructor(
    private readonly db: DataSource,
    private readonly credentials: CliCredentials,
    private readonly access: CliProjectAccess,
    private readonly releases: ProjectReleasesService,
    private readonly projects: ApiCompatProjectService,
    private readonly runtime: ApiCompatRuntimeExportService,
  ) {}

  onModuleInit() {
    this.timer = setInterval(() => this.wake(), 2_000).unref();
  }

  async onModuleDestroy() {
    clearInterval(this.timer);
    this.stopping.abort();
    await this.active;
  }

  async start(principal: CliCredential, input: z.infer<typeof cliExportStartSchema>) {
    const receipt = await this.db.transaction('READ COMMITTED', async (manager) => {
      const key = await this.credentials.lockActive(principal, manager);
      requireCliScope(key, 'export:read');
      const { projectId, format, operationId } = input;
      const requestHash = projectRequestHash({ action: 'export.start', input });
      const scope = { familyId: key.familyId, operationId };
      const existing = await manager.findOneBy(CliOperation, scope);
      if (existing) {
        if (!isExportReceipt(existing.receipt) || existing.requestHash !== requestHash) {
          throw cliError(409, 'OPERATION_ID_REUSED', '操作 ID 已用于其他请求');
        }
        await this.access.require(key, projectId, 'export:read', manager);
        return existing.receipt;
      }
      const project = await this.access.require(key, projectId, 'export:read', manager, true);
      if (input.source === 'draft') assertRevision(project, input.expectedRevision);
      const jobs = manager.getRepository(CliExportJob);
      const active = await jobs.countBy({ familyId: key.familyId, purpose: 'export', status: In(['queued', 'running']) });
      const stored = await jobs.countBy({ familyId: key.familyId, purpose: 'export', status: 'succeeded', expiresAt: MoreThan(new Date()) });
      if (active >= 3 || active + stored >= 10) {
        throw cliError(429, 'EXPORT_LIMIT_REACHED', '待处理或保留中的导出已达上限');
      }
      const snapshot = await this.releases.captureExportProject(manager, project, input.source === 'release' ? input.releaseId : undefined);
      if (Buffer.byteLength(JSON.stringify(snapshot)) > SNAPSHOT_LIMIT) {
        throw cliError(413, 'EXPORT_SOURCE_TOO_LARGE', '工程文档超过 CLI 导出限制');
      }
      const receipt: CliExportReceipt = {
        action: 'export.start', status: 'queued', projectId, operationId, format,
        source: input.source === 'draft'
          ? { kind: 'draft', draftRevision: input.expectedRevision }
          : { kind: 'release', releaseId: input.releaseId },
      };
      await jobs.insert({
        id: randomUUID(), ...scope, keyId: key.id, projectId, purpose: 'export', status: 'queued', snapshot,
        leaseToken: null, leaseUntil: null, expiresAt: null, attempts: 0,
      });
      await manager.insert(CliOperation, { ...scope, keyId: key.id, planId: null, requestHash, receipt });
      return receipt;
    });
    this.wake();
    return receipt;
  }

  async cancel(principal: CliCredential, operationId: string) {
    const { id, receipt } = await this.db.transaction('READ COMMITTED', async (manager) => {
      const key = await this.credentials.lockActive(principal, manager);
      requireCliScope(key, 'export:read');
      const job = await manager.getRepository(CliExportJob).findOne({
        where: { familyId: key.familyId, operationId, purpose: 'export' }, lock: { mode: 'pessimistic_write' },
      });
      if (!job) throw cliError(404, 'OPERATION_NOT_FOUND', '没有找到导出作业');
      await this.access.require(key, job.projectId, 'export:read', manager);
      const receipt = await this.receipt(manager, job);
      if (incomplete.has(receipt.status)) {
        receipt.status = 'cancelled';
        await this.record(manager, job, receipt, { snapshot: null, leaseUntil: null, expiresAt: job.leaseUntil ?? new Date() });
      }
      return { id: job.id, receipt };
    });
    if (receipt.status === 'cancelled' && this.running?.id === id) this.running.controller.abort();
    return receipt;
  }

  async metadata(key: CliCredential, artifactId: string) {
    const { artifact } = await this.artifact(key, artifactId);
    return artifact;
  }

  async download(key: CliCredential, artifactId: string) {
    const { artifact, token } = await this.artifact(key, artifactId);
    const file = await open(cliArtifactPath(artifactId, token), 'r').catch((error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') throw cliError(410, 'ARTIFACT_UNAVAILABLE', '产物文件已不可用');
      throw error;
    });
    try {
      const stat = await file.stat();
      if (!stat.isFile() || stat.size !== artifact.bytes) {
        throw cliError(410, 'ARTIFACT_UNAVAILABLE', '产物文件与记录不一致，请重新导出');
      }
      return { artifact, stream: file.createReadStream() };
    } catch (error) {
      await file.close();
      throw error;
    }
  }

  private async artifact(key: CliCredential, id: string) {
    const job = await this.db.getRepository(CliExportJob).findOneBy({ id, familyId: key.familyId, status: 'succeeded' });
    if (!job) throw unavailable();
    await this.access.require(key, job.projectId, job.purpose === 'runtime-capture' ? 'runtime:capture' : 'export:read');
    if (job.expiresAt && job.expiresAt.getTime() <= Date.now()) {
      throw cliError(410, 'ARTIFACT_EXPIRED', '产物已过期，请重新导出');
    }
    const operation = await this.db.manager.findOneBy(CliOperation, { familyId: job.familyId, operationId: job.operationId });
    const receipt = operation?.receipt;
    const artifact = receipt && (isExportReceipt(receipt) || isRuntimeReceipt(receipt)) ? receipt.artifact : undefined;
    if (!artifact || artifact.artifactId !== id || !job.leaseToken) throw unavailable();
    return { artifact, token: job.leaseToken };
  }

  private wake() {
    if (this.active || this.stopping.signal.aborted) return;
    this.active = this.runNext().catch((error: unknown) => {
      this.log.error('CLI export worker: ' + (error instanceof Error ? error.name : 'UnknownError'));
    }).finally(() => { this.active = undefined; });
  }

  private async runNext() {
    if (Date.now() >= this.nextSweep) {
      this.nextSweep = Date.now() + 60_000;
      await this.sweep();
    }
    const claim = await this.claim();
    if (!claim) return;
    const { job, token, previousToken, receipt } = claim;
    const controller = new AbortController();
    this.running = { id: job.id, controller };
    const signal = AbortSignal.any([this.stopping.signal, controller.signal, AbortSignal.timeout(BUILD_LIMIT)]);
    const destination = cliArtifactPath(job.id, token);
    let keepFile = false;
    try {
      if (previousToken) await rm(cliArtifactPath(job.id, previousToken), { force: true });
      if (job.attempts > 2) {
        await this.finish(claim, { status: 'failed', error: { code: 'EXPORT_RETRY_EXHAUSTED', message: '导出作业重试次数已用完' } });
        return;
      }
      const key = await this.db.transaction('READ COMMITTED', async (manager) => {
        const key = await this.credentials.lockActive({ id: job.keyId }, manager);
        await this.access.require(key, job.projectId, 'export:read', manager);
        return key;
      });
      signal.throwIfAborted();
      const snapshot = job.snapshot;
      if (!snapshot) throw new Error('CLI export snapshot is missing');
      await mkdir(cliArtifactRoot(), { recursive: true });
      let fileName: string, contentType: CliExportArtifact['contentType'], warningCount = 0;
      if (receipt.format === 'runtime') {
        const packaged = await this.runtime.packageRuntimeProject(key.userId, snapshot, { signal, managedResourcesOnly: true });
        try {
          await rename(packaged.filePath, destination);
          fileName = packaged.fileName;
          contentType = 'application/zip';
          warningCount = packaged.warnings.length;
        } finally {
          await packaged.cleanup();
        }
      } else {
        const exported = this.projects.buildProjectExport(snapshot);
        await writeFile(destination, exported.buffer, { flag: 'wx', signal });
        fileName = exported.fileName;
        contentType = 'application/json';
      }

      const hash = createHash('sha256');
      let bytes = 0;
      for await (const chunk of createReadStream(destination, { signal })) {
        bytes += chunk.length;
        if (bytes > ARTIFACT_LIMIT) throw cliError(413, 'ARTIFACT_TOO_LARGE', '导出产物超过 CLI 下载大小限制');
        hash.update(chunk);
      }
      const artifact: CliExportArtifact = {
        artifactId: job.id, fileName, contentType, bytes, sha256: hash.digest('hex'),
        expiresAt: new Date(Date.now() + ARTIFACT_TTL).toISOString(),
      };
      signal.throwIfAborted();
      // 提交响应不确定时保留文件。已提交的作业继续下载，未提交的作业由下一次租约回收文件。
      keepFile = true;
      keepFile = await this.finish(claim, { status: 'succeeded', artifact, warningCount });
    } catch (error) {
      if (keepFile) throw error;
      if (this.stopping.signal.aborted) await this.requeue(claim);
      else if (!controller.signal.aborted) await this.finish(claim, { status: 'failed', error: this.failure(error, signal.aborted) });
    } finally {
      this.running = undefined;
      if (!keepFile) await rm(destination, { force: true });
    }
  }

  private async claim(): Promise<Claim | undefined> {
    return this.db.transaction('READ COMMITTED', async (manager) => {
      const jobs = manager.getRepository(CliExportJob);
      // 排序时只取 ID，避免大型 JSON 快照耗尽 MySQL 的排序缓冲区。
      const next = await jobs.findOne({
        select: { id: true },
        where: [{ purpose: 'export', status: 'queued' }, { purpose: 'export', status: 'running', leaseUntil: LessThanOrEqual(new Date()) }],
        order: { createdAt: 'ASC', id: 'ASC' }, lock: { mode: 'pessimistic_write', onLocked: 'skip_locked' },
      });
      if (!next) return;
      const job = await jobs.findOneByOrFail({ id: next.id });
      const token = randomUUID();
      const receipt = { ...await this.receipt(manager, job), status: 'running' as const };
      const attempts = job.attempts + 1;
      await this.record(manager, job, receipt, { leaseToken: token, leaseUntil: new Date(Date.now() + LEASE_TTL), attempts });
      return { job: { ...job, attempts }, token, receipt, previousToken: job.leaseToken };
    });
  }

  private async finish(claim: Claim, outcome: Pick<CliExportReceipt, 'status' | 'artifact' | 'warningCount' | 'error'>) {
    return this.db.transaction('READ COMMITTED', async (manager) => {
      let key: CliCredential | undefined;
      if (outcome.artifact) {
        try {
          key = await this.credentials.lockActive({ id: claim.job.keyId }, manager);
        } catch (error) {
          if (!unauthorized(error)) throw error;
        }
      }
      const job = await this.lockClaim(manager, claim);
      if (!job) return false;
      if (outcome.artifact) {
        try {
          if (!key) throw cliError(401, 'CLI_KEY_INVALID', '凭据已失效');
          await this.access.require(key, job.projectId, 'export:read', manager, true);
        } catch (error) {
          if (!unauthorized(error)) throw error;
          outcome = { status: 'failed', error: revoked };
        }
      }
      const receipt = { ...claim.receipt, ...outcome };
      await this.record(manager, job, receipt, {
        snapshot: null, leaseUntil: null, expiresAt: outcome.artifact ? new Date(outcome.artifact.expiresAt) : new Date(),
      });
      return outcome.status === 'succeeded';
    });
  }

  private async requeue(claim: Claim) {
    await this.db.transaction('READ COMMITTED', async (manager) => {
      const job = await this.lockClaim(manager, claim);
      if (!job) return;
      await this.record(manager, job, { ...claim.receipt, status: 'queued' }, { leaseUntil: null, leaseToken: null });
    });
  }

  private async lockClaim(manager: EntityManager, { job, token }: Claim) {
    const current = await manager.getRepository(CliExportJob).findOne({
      where: { id: job.id }, lock: { mode: 'pessimistic_write' },
    });
    return current?.status === 'running' && current.leaseToken === token ? current : null;
  }

  private async receipt(manager: EntityManager, { familyId, operationId }: CliExportJob) {
    const { receipt } = await manager.findOneByOrFail(CliOperation, { familyId, operationId });
    if (!isExportReceipt(receipt)) throw new Error('CLI export receipt is missing');
    return receipt;
  }

  private async record(
    manager: EntityManager, job: CliExportJob, receipt: CliExportReceipt,
    patch: Partial<Pick<CliExportJob, 'snapshot' | 'leaseToken' | 'leaseUntil' | 'attempts' | 'expiresAt'>>,
  ) {
    await manager.update(CliExportJob, { id: job.id }, { ...patch, status: receipt.status });
    await manager.update(CliOperation, { familyId: job.familyId, operationId: job.operationId }, { receipt });
  }

  private async sweep() {
    const jobs = this.db.getRepository(CliExportJob);
    const expired = await jobs.find({
      where: { expiresAt: LessThanOrEqual(new Date()), leaseToken: Not(IsNull()) },
      order: { expiresAt: 'ASC' }, take: 25, select: ['id', 'leaseToken'],
    });
    for (const { id, leaseToken } of expired) {
      if (!leaseToken) continue;
      await this.db.transaction(async (manager) => {
        const job = await manager.findOne(CliExportJob, { where: { id }, lock: { mode: 'pessimistic_write' } });
        if (job?.leaseToken !== leaseToken || !job.expiresAt || job.expiresAt.getTime() > Date.now()) return;
        await rm(cliArtifactPath(id, leaseToken), { force: true });
        const abandonedCapture = job.purpose === 'runtime-capture' && job.status !== 'succeeded';
        await manager.update(CliExportJob, { id }, { leaseToken: null, ...(abandonedCapture ? { status: 'failed' } : {}) });
      });
    }
  }

  private failure(error: unknown, timedOut: boolean): NonNullable<CliExportReceipt['error']> {
    if (timedOut) return { code: 'EXPORT_TIMEOUT', message: '导出作业超时，可重新提交' };
    if (unauthorized(error)) return revoked;
    if (error instanceof HttpException && error.getStatus() === 413) {
      return { code: 'ARTIFACT_TOO_LARGE', message: '导出产物超过 CLI 下载大小限制' };
    }
    if (error instanceof HttpException && error.getStatus() === 400) {
      return { code: 'EXPORT_CONTENT_UNAVAILABLE', message: '无法打包此版本，请检查运行时基础包、数据和工程资源权限' };
    }
    this.log.error('CLI export stopped: ' + (error instanceof Error ? error.name : 'UnknownError'));
    return { code: 'EXPORT_FAILED', message: '生成导出产物失败' };
  }
}
