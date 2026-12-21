import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'crypto';
import { Repository, type EntityManager } from 'typeorm';
import { ProjectReleasePage } from '../project-releases/entities/project-release-page.entity';
import { ProjectsService } from '../projects/projects.service';
import { ProjectShare } from '../project-shares/entities/project-share.entity';
import { ShareLink } from './entities/share-link.entity';
import { lockOwnedShare } from '../project-shares/ownership';
import { backfillLegacyPageLink, ensureLegacyPageLinks } from '../project-shares/legacy/page-links';

type CreateShareLinkBody = {
  shareId: string;
  linkType: 'PROJECT' | 'PAGE';
  code?: string;
  targetPageUid?: string;
  expireTime?: string | number | Date | null;
  maxVisitCount?: number | null;
};

type UpdateShareLinkBody = {
  id: string;
  linkType?: 'PROJECT' | 'PAGE';
  targetPageUid?: string;
  expireTime?: string | number | Date | null;
  maxVisitCount?: number | null;
};

@Injectable()
export class ShareLinksService {
  constructor(
    @InjectRepository(ShareLink)
    private readonly shareLinkRepository: Repository<ShareLink>,
    @InjectRepository(ProjectShare)
    private readonly projectShareRepository: Repository<ProjectShare>,
    @InjectRepository(ProjectReleasePage)
    private readonly releasePageRepository: Repository<ProjectReleasePage>,
    private readonly projectsService: ProjectsService,
  ) {}

  async list(userId: string, shareId: string) {
    const share = await this.projectShareRepository.findOne({
      where: { id: shareId },
    });
    if (!share) {
      throw new NotFoundException('分享不存在');
    }
    await this.projectsService.findOwnedPublicationSource(share.projectId, userId, share.createdBy);
    await ensureLegacyPageLinks(this.shareLinkRepository.manager, share);
    return this.shareLinkRepository.find({
      where: { shareId },
      order: { createdAt: 'DESC' },
    });
  }

  async create(userId: string, body: CreateShareLinkBody) {
    return this.shareLinkRepository.manager.transaction(async (manager) => {
      const { share } = await lockOwnedShare(
        manager,
        this.projectsService,
        body.shareId,
        userId,
      );
      const code = await this.generateUniqueCode(body.code, manager);
      let targetPageUid: string | null = null;
      let releasePageId: string | null = null;

      if (body.linkType === 'PAGE') {
        if (!body.targetPageUid) {
          throw new BadRequestException('页面短链缺少目标页面');
        }
        const releasePage = await manager
          .withRepository(this.releasePageRepository)
          .findOne({
            where: { releaseId: share.releaseId, pageUid: body.targetPageUid },
          });
        if (!releasePage) {
          throw new NotFoundException('发布页面不存在');
        }
        targetPageUid = releasePage.pageUid;
        releasePageId = releasePage.id;
      }

      const link = this.shareLinkRepository.create({
        id: randomUUID(),
        shareId: share.id,
        projectId: share.projectId,
        releaseId: share.releaseId,
        releasePageId,
        linkType: body.linkType,
        code,
        fullPath: `/s/${code}`,
        targetPageUid,
        expireTime: body.expireTime ? new Date(body.expireTime) : null,
        maxVisitCount: body.maxVisitCount ?? null,
        visitCount: 0,
        status: 1,
        createdBy: userId,
      });

      return manager.save(ShareLink, link);
    });
  }
  async updateStatus(userId: string, id: string, status: number) {
    await this.withManagedLink(userId, id, async (link, _share, manager) => {
      await manager.update(ShareLink, link.id, { status });
    });
    return { success: true };
  }
  async update(userId: string, body: UpdateShareLinkBody) {
    await this.withManagedLink(
      userId,
      body.id,
      async (link, share, manager) => {
        link.expireTime =
          body.expireTime === undefined
            ? link.expireTime
            : body.expireTime
              ? new Date(body.expireTime)
              : null;
        link.maxVisitCount =
          body.maxVisitCount === undefined
            ? link.maxVisitCount
            : (body.maxVisitCount ?? null);

        if (body.linkType === 'PAGE' || body.targetPageUid !== undefined) {
          if (!body.targetPageUid) {
            throw new BadRequestException('页面短链缺少目标页面');
          }
          const releasePage = await manager
            .withRepository(this.releasePageRepository)
            .findOne({
              where: {
                releaseId: share.releaseId,
                pageUid: body.targetPageUid,
              },
            });
          if (!releasePage) {
            throw new NotFoundException('发布页面不存在');
          }
          link.linkType = 'PAGE';
          link.targetPageUid = releasePage.pageUid;
          link.releasePageId = releasePage.id;
        } else if (body.linkType === 'PROJECT') {
          link.linkType = 'PROJECT';
          link.targetPageUid = null;
          link.releasePageId = null;
        }

        await manager.update(ShareLink, link.id, {
          expireTime: link.expireTime,
          maxVisitCount: link.maxVisitCount,
          linkType: link.linkType,
          targetPageUid: link.targetPageUid,
          releasePageId: link.releasePageId,
        });
      },
    );
    return { success: true };
  }
  async remove(userId: string, id: string) {
    await this.withManagedLink(userId, id, async (link, _share, manager) => {
      await manager.delete(ShareLink, link.id);
    });
    return { success: true };
  }
  async resolve(code: string) {
    await backfillLegacyPageLink(this.shareLinkRepository.manager, code);
    let link = await this.shareLinkRepository.findOne({
      where: { code, status: 1 },
    });
    if (!link && code !== code.toLowerCase()) {
      link = await this.shareLinkRepository.findOne({ where: { code: code.toLowerCase(), status: 1 } });
    }
    if (!link) {
      throw new NotFoundException('短链不存在');
    }

    if (link.expireTime && link.expireTime.getTime() < Date.now()) {
      throw new BadRequestException('短链已过期');
    }
    if (link.maxVisitCount && link.visitCount >= link.maxVisitCount) {
      throw new BadRequestException('短链访问次数已达上限');
    }

    const share = await this.projectShareRepository.findOne({
      where: { id: link.shareId, status: 1 },
    });
    if (!share) {
      throw new NotFoundException('分享不存在');
    }
    if (share.expireTime && share.expireTime.getTime() <= Date.now()) {
      throw new BadRequestException('分享已过期');
    }

    const counted = await this.shareLinkRepository
      .createQueryBuilder()
      .update(ShareLink)
      .set({ visitCount: () => 'visitCount + 1' })
      .where('id = :id AND status = 1', { id: link.id })
      .andWhere(
        '(maxVisitCount IS NULL OR maxVisitCount = 0 OR visitCount < maxVisitCount)',
      )
      .andWhere('(expireTime IS NULL OR expireTime >= :now)', {
        now: new Date(),
      })
      .execute();
    if (!counted.affected)
      throw new BadRequestException('短链已失效或访问次数已达上限');

    return {
      shareCode: share.shareCode,
      targetPageUid: link.targetPageUid,
      linkType: link.linkType,
      fullPath: link.fullPath,
    };
  }
  private async withManagedLink<T>(
    userId: string,
    id: string,
    operation: (
      link: ShareLink,
      share: ProjectShare,
      manager: EntityManager,
    ) => Promise<T>,
  ) {
    const initial = await this.shareLinkRepository.findOne({ where: { id } });
    if (!initial) throw new NotFoundException('短链不存在');
    return this.shareLinkRepository.manager.transaction(async (manager) => {
      const { share } = await lockOwnedShare(
        manager,
        this.projectsService,
        initial.shareId,
        userId,
      );
      const link = await manager
        .getRepository(ShareLink)
        .findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
      if (!link) throw new NotFoundException('短链不存在');
      return operation(link, share, manager);
    });
  }
  private async generateUniqueCode(input?: string, manager?: EntityManager) {
    const candidate = (input || Math.random().toString(36).slice(2, 10))
      .trim()
      .toLowerCase();

    if (!/^[a-z0-9][a-z0-9-_]{3,63}$/.test(candidate)) {
      throw new BadRequestException(
        '短链格式非法。参考规则：仅支持小写字母、数字、中划线(-)、下划线(_)，必须以字母或数字开头，长度 4-64 位。',
      );
    }

    const repository = manager
      ? manager.withRepository(this.shareLinkRepository)
      : this.shareLinkRepository;
    const exists = await repository.findOne({
      where: { code: candidate },
    });
    if (exists) {
      throw new BadRequestException('短链已存在');
    }

    return candidate;
  }

}
