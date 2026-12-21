import { Injectable } from '@nestjs/common';
import type { cliShareActionPlanSchema } from '@w3d/contracts/schemas';
import { randomBytes } from 'node:crypto';
import { DataSource, MoreThan, type EntityManager } from 'typeorm';
import type { z } from 'zod';
import type { Project } from '../projects/entities/project.entity';
import { projectRequestHash } from '../projects/project-creation-requests';
import { ProjectShare } from '../project-shares/entities/project-share.entity';
import { ProjectSharesService } from '../project-shares/project-shares.service';
import { ShareLink } from '../share-links/entities/share-link.entity';
import type { StoredShareEffect } from './approval-effects';
import type { CliCredential, CliShareSettings } from './entities';
import { CliProjectAccess } from './project-access';
import { cliError } from './protocol';

export type ShareInput = z.infer<typeof cliShareActionPlanSchema>;

const fields = ['id', 'projectId', 'releaseId', 'shareName', 'shareCode', 'hasPassword', 'expireTime', 'maxVisitCount', 'visitCount', 'status'] as const;
const shareNotFound = () => cliError(404, 'RESOURCE_NOT_FOUND', '该工程中没有找到分享');
const sharePath = (code: string) => '/react/glrich/share/' + encodeURIComponent(code);

function settings(row: ProjectShare): CliShareSettings {
  return {
    releaseId: row.releaseId, name: row.shareName, expireAt: row.expireTime?.toISOString() ?? null,
    maxVisits: row.maxVisitCount, hasPassword: row.hasPassword === 1, active: row.status === 1,
  };
}

function summary(row: ProjectShare) {
  return { id: row.id, projectId: row.projectId, ...settings(row), visitCount: row.visitCount, publicPath: sharePath(row.shareCode) };
}

function plannedExpiry(when: string | null) {
  if (when === null) return null;
  const time = Math.floor(Date.parse(when) / 1000) * 1000;
  if (!Number.isFinite(time)) throw cliError(400, 'INVALID_ARGUMENT', '分享过期时间无效');
  if (time <= Date.now()) {
    throw cliError(409, 'SHARE_EXPIRY_PASSED', '分享有效期已过，请重新预检');
  }
  return new Date(time).toISOString();
}

@Injectable()
export class CliShares {
  constructor(
    private readonly db: DataSource,
    private readonly access: CliProjectAccess,
    private readonly domain: ProjectSharesService,
  ) {}

  async list(key: CliCredential, projectId: string, { cursor, limit }: { cursor?: string; limit: number }) {
    await this.access.require(key, projectId, 'share:manage');
    const rows = await this.db.getRepository(ProjectShare).find({
      where: { projectId, ...(cursor ? { id: MoreThan(cursor) } : {}) }, order: { id: 'ASC' },
      take: limit + 1, select: [...fields],
    });
    return { items: rows.slice(0, limit).map(summary), nextCursor: rows.length > limit ? rows[limit - 1].id : null };
  }

  async get(key: CliCredential, projectId: string, id: string) {
    await this.access.require(key, projectId, 'share:manage');
    const row = await this.db.getRepository(ProjectShare).findOne({ where: { id, projectId }, select: [...fields] });
    if (!row) throw shareNotFound();
    return summary(row);
  }

  async plan(manager: EntityManager, input: ShareInput): Promise<{ effect: StoredShareEffect; releaseId: string }> {
    if (input.action === 'share.create') {
      const next: CliShareSettings = {
        releaseId: input.releaseId, name: input.name ?? null, expireAt: plannedExpiry(input.expireAt ?? null),
        maxVisits: input.maxVisits ?? null, hasPassword: input.protection === 'set', active: true,
      };
      return { releaseId: input.releaseId, effect: { action: input.action, next, protection: input.protection } };
    }
    const { share, linkCount, baselineHash } = await this.baseline(manager, input.projectId, input.shareId);
    const before = settings(share);
    if (input.action === 'share.revoke') {
      return { releaseId: share.releaseId, effect: { action: input.action, shareId: share.id, before, linkCount, baselineHash } };
    }
    const next: CliShareSettings = {
      ...before,
      releaseId: input.releaseId ?? before.releaseId,
      name: input.name ?? before.name,
      expireAt: input.expireAt === undefined ? before.expireAt : plannedExpiry(input.expireAt),
      maxVisits: input.maxVisits === undefined ? before.maxVisits : input.maxVisits,
      hasPassword: input.protection === 'keep' ? before.hasPassword : input.protection === 'set',
    };
    if (input.protection === 'keep' && projectRequestHash(before) === projectRequestHash(next)) {
      throw cliError(400, 'INVALID_ARGUMENT', '请选择要修改的分享设置');
    }
    return { releaseId: next.releaseId, effect: { action: input.action, shareId: share.id, before, next, linkCount, baselineHash, protection: input.protection } };
  }

  async assertBaseline(manager: EntityManager, projectId: string, effect: StoredShareEffect) {
    if (effect.action === 'share.create') {
      plannedExpiry(effect.next.expireAt);
      return;
    }
    const { baselineHash } = await this.baseline(manager, projectId, effect.shareId);
    if (baselineHash !== effect.baselineHash) throw cliError(409, 'SHARE_CHANGED', '分享设置或短链已变化，请重新预检');
    if (effect.action === 'share.update' && effect.before.expireAt !== effect.next.expireAt) plannedExpiry(effect.next.expireAt);
  }

  async apply(manager: EntityManager, project: Project, userId: string, effect: StoredShareEffect, password?: string) {
    if (effect.action === 'share.revoke') {
      await this.domain.setStatusInTransaction(manager, userId, effect.shareId, 0, true);
      return { shareId: effect.shareId, active: false };
    }
    const next = effect.next;
    if (effect.action === 'share.create') {
      const created = await this.domain.createInTransaction(manager, project, userId, {
        projectId: project.id, releaseId: next.releaseId, shareName: next.name ?? undefined,
        expireTime: next.expireAt, maxVisitCount: next.maxVisits, password,
        shareCode: randomBytes(16).toString('hex'),
      });
      return { shareId: created.id, active: true, publicPath: sharePath(created.shareCode) };
    }
    const updated = await this.domain.updateInTransaction(manager, userId, {
      id: effect.shareId, expectedReleaseId: effect.before.releaseId,
      ...(next.releaseId !== effect.before.releaseId ? { releaseId: next.releaseId } : {}),
      ...(next.name !== effect.before.name ? { shareName: next.name ?? undefined } : {}),
      ...(next.expireAt !== effect.before.expireAt ? { expireTime: next.expireAt } : {}),
      ...(next.maxVisits !== effect.before.maxVisits ? { maxVisitCount: next.maxVisits } : {}),
      ...(effect.protection === 'clear' ? { password: '' } : effect.protection === 'set' ? { password } : {}),
    });
    return { shareId: updated.id, active: updated.status === 1, publicPath: sharePath(updated.shareCode) };
  }

  private async baseline(manager: EntityManager, projectId: string, id: string) {
    const share = await manager.getRepository(ProjectShare).findOne({
      where: { id, projectId }, lock: { mode: 'pessimistic_write' },
    });
    if (!share) throw shareNotFound();
    const links = await manager.getRepository(ShareLink).find({
      where: { shareId: id }, order: { id: 'ASC' },
      select: ['id', 'releaseId', 'targetPageUid', 'releasePageId', 'code', 'expireTime', 'maxVisitCount', 'status'],
    });
    const baselineHash = projectRequestHash([
      settings(share), share.shareCode, share.routeNavConfig, share.password,
      links.map(({ expireTime, ...link }) => [link, expireTime?.toISOString()]),
    ]);
    return { share, linkCount: links.length, baselineHash };
  }
}
