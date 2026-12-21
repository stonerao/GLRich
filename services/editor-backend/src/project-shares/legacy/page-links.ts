import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import type { CompatShare } from '../../api-compat/services/api-compat-project.service';
import { Project } from '../../projects/entities/project.entity';
import { ProjectRelease } from '../../project-releases/entities/project-release.entity';
import { ProjectReleasePage } from '../../project-releases/entities/project-release-page.entity';
import { ProjectShare } from '../entities/project-share.entity';
import { ShareLink } from '../../share-links/entities/share-link.entity';
import { lockPublicationSource } from '../../projects/deletion';

export async function syncLegacyPageLinks(
  manager: EntityManager,
  share: ProjectShare,
  release: ProjectRelease,
  legacy: CompatShare,
  previous?: CompatShare,
) {
  const pages = await manager.getRepository(ProjectReleasePage).find({ where: { releaseId: release.id } });
  const byUid = new Map(pages.map((page) => [page.pageUid, page]));
  const oldPages = new Map(previous?.pageShares.map((page) => [page.id, page]));
  for (const page of legacy.pageShares) {
    const before = oldPages.get(page.id);
    if (before && before.shortCode === page.shortCode && before.status === page.status) continue;
    const link = await manager.getRepository(ShareLink).findOne({
      where: { id: page.id, shareId: share.id },
      lock: { mode: 'pessimistic_write' },
    });
    const target = byUid.get(page.pageUid);
    if (!page.shortCode || !target) {
      if (link) await manager.delete(ShareLink, { id: link.id });
      continue;
    }
    if (await manager.getRepository(ProjectShare).existsBy({ shareCode: page.shortCode })) {
      throw new BadRequestException('页面短码与分享码冲突');
    }
    const occupied = await manager.getRepository(ShareLink).findOneBy({ code: page.shortCode });
    if (occupied && occupied.id !== page.id) throw new BadRequestException('页面短码已被其它短链占用');
    const changes = {
      code: page.shortCode,
      fullPath: `/view/share/${page.shortCode}`,
      releaseId: release.id,
      releasePageId: target.id,
      targetPageUid: target.pageUid,
      linkType: 'PAGE' as const,
      status: page.status,
    };
    if (link) {
      await manager.update(ShareLink, link.id, changes);
    } else {
      await manager.insert(ShareLink, {
        id: page.id,
        shareId: share.id,
        projectId: share.projectId,
        ...changes,
        expireTime: null,
        maxVisitCount: null,
        visitCount: 0,
        createdBy: share.createdBy,
      });
    }
  }
  release.configSnapshot = { ...release.configSnapshot, legacyPageLinksVersion: 1 };
}

export function legacyPageShares(
  legacy: CompatShare,
  release: ProjectRelease,
  links: ShareLink[],
): CompatShare['pageShares'] {
  if (release.configSnapshot?.legacyPageLinksVersion !== 1) return legacy.pageShares;
  const byId = new Map(links.map((link) => [link.id, link]));
  return legacy.pageShares.map((page) => {
    const link = byId.get(page.id);
    const matches = link?.linkType === 'PAGE' && link.targetPageUid === page.pageUid;
    return {
      ...page,
      shortCode: matches ? link.code : '',
      shortUrl: matches ? `/view/share/${link.code}` : '',
      status: matches ? link.status : page.status,
    };
  });
}

export async function ensureLegacyPageLinks(manager: EntityManager, share: ProjectShare) {
  const pending = await manager.getRepository(ProjectRelease).createQueryBuilder('release')
    .where('release.id = :id', { id: share.releaseId })
    .andWhere("JSON_TYPE(JSON_EXTRACT(release.configSnapshot, '$.legacyShareMetadata')) = 'OBJECT'")
    .andWhere("COALESCE(JSON_EXTRACT(release.configSnapshot, '$.legacyPageLinksVersion'), 0) <> 1")
    .getExists();
  if (!pending) return;
  return manager.transaction('READ COMMITTED', async (transaction) => {
    if (await lockPublicationSource(transaction, share.projectId)) return;
    const current = await transaction.getRepository(ProjectShare).findOne({
      where: { id: share.id }, lock: { mode: 'pessimistic_write' },
    });
    if (!current) throw new NotFoundException('分享不存在');
    const release = await transaction.getRepository(ProjectRelease).findOneBy({ id: current.releaseId });
    const legacy = release?.configSnapshot?.legacyShareMetadata as CompatShare | undefined;
    if (!release || !legacy || release.configSnapshot?.legacyPageLinksVersion === 1) return;
    await syncLegacyPageLinks(transaction, current, release, legacy);
    await transaction.save(ProjectRelease, release);
  });
}

export async function backfillLegacyPageLink(manager: EntityManager, code: string) {
  const shares = await manager.getRepository(ProjectShare).createQueryBuilder('share')
    .innerJoin(ProjectRelease, 'release', 'release.id = share.releaseId')
    .leftJoin(Project, 'source', 'source.id = share.projectId')
    .where('source.id IS NULL')
    .andWhere("COALESCE(JSON_EXTRACT(release.configSnapshot, '$.legacyPageLinksVersion'), 0) <> 1")
    .andWhere("JSON_CONTAINS(release.configSnapshot, :match, '$.legacyShareMetadata') = 1", {
      match: JSON.stringify({ pageShares: [{ shortCode: code }] }),
    })
    .getMany();
  if (shares.length > 1) throw new BadRequestException('页面短码对应多个分享，请使用完整分享地址');
  if (shares.length) await ensureLegacyPageLinks(manager, shares[0]);
}
