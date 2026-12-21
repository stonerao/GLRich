import { Injectable } from '@nestjs/common';
import type { cliCommunityCopySchema, cliCommunitySubmitPlanSchema } from '@w3d/contracts/schemas';
import type { EntityManager } from 'typeorm';
import type { z } from 'zod';
import type { ProjectCommunityItem } from '../project-community/entities/project-community-item.entity';
import type { QueryCommunityProjectDto } from '../project-community/dto/query-community-project.dto';
import { ProjectCommunityService } from '../project-community/project-community.service';
import type { Project } from '../projects/entities/project.entity';
import { projectRequestHash } from '../projects/project-creation-requests';
import { CliCredentials } from './credentials';
import { pages } from './draft-target';
import type { CliCommunityListing, CliCredential, StoredCommunitySubmitEffect } from './entities';
import { CliOperations } from './operations';
import { cliError } from './protocol';

function summary(item: ProjectCommunityItem) {
  const { id, releaseId, title, description, projectType, category, tags, creatorName, updatedAt } = item;
  return { id, releaseId, title, description, projectType, category, tags, creatorName, updatedAt };
}

type ListingInput = z.infer<typeof cliCommunitySubmitPlanSchema>['listing'];
function approvalListing(item: Omit<CliCommunityListing, 'tags'> & { tags: string[] | null }): CliCommunityListing {
  const { title, description, coverImage, category, tags, status, visibility, creatorName } = item;
  return { title, description, coverImage, category, tags: tags ?? [], status, visibility, creatorName };
}

@Injectable()
export class CliCommunity {
  constructor(
    private readonly community: ProjectCommunityService,
    private readonly credentials: CliCredentials,
    private readonly operations: CliOperations,
  ) {}

  async list(query: QueryCommunityProjectDto) {
    const { records, ...pagination } = await this.community.listPublicItems(query);
    return { ...pagination, records: records.map(summary) };
  }

  async get(id: string) {
    const { item, release } = await this.community.getPublishedRelease(id);
    return { ...summary(item), versionNo: release.versionNo, versionName: release.versionName };
  }

  copy(principal: CliCredential, communityId: string, input: z.infer<typeof cliCommunityCopySchema>) {
    return this.operations.runLifecycle(principal, 'community.copy', input.operationId, { communityId, ...input }, async (key, manager) => {
      const { expectedReleaseId, projectName, description, operationId } = input;
      const project = await this.community.copyPublishedProject(key.userId, { communityId, projectName, description }, manager, expectedReleaseId);
      const home = pages(project).find((page) => Number(page.isHome) === 1);
      return {
        action: 'community.copy', status: 'succeeded', operationId, communityId, sourceReleaseId: expectedReleaseId,
        projectId: project.id, projectType: project.projectType, draftRevision: project.draftRevision,
        ...(home ? { pageUid: home.pageUid } : {}),
      };
    });
  }

  async planSubmit(manager: EntityManager, project: Project, input: z.infer<typeof cliCommunitySubmitPlanSchema>): Promise<StoredCommunitySubmitEffect> {
    const { action, releaseId, listing } = input;
    const { before, next, baselineHash } = await this.readSubmission(manager, project, releaseId, listing);
    return { action, releaseId, listing, before, next, baselineHash };
  }

  async assertSubmission(manager: EntityManager, project: Project, effect: StoredCommunitySubmitEffect) {
    const submission = await this.readSubmission(manager, project, effect.releaseId, effect.listing);
    if (submission.baselineHash !== effect.baselineHash) {
      throw cliError(409, 'COMMUNITY_LISTING_CHANGED', '社区作品或待公开资料已变化，请重新预检');
    }
    return submission.prepared;
  }

  async submit(manager: EntityManager, project: Project, effect: StoredCommunitySubmitEffect) {
    const prepared = await this.assertSubmission(manager, project, effect);
    const item = await this.community.saveSubmission(manager, prepared);
    return { communityId: item.id, releaseId: item.releaseId, visibility: 'PUBLIC' as const };
  }

  private async readSubmission(manager: EntityManager, project: Project, releaseId: string, listing: ListingInput) {
    if (project.currentPublishedReleaseId !== releaseId) {
      throw cliError(409, 'COMMUNITY_RELEASE_CHANGED', '工程当前发布版本已变化，请重新预检', {
        expectedReleaseId: releaseId, currentReleaseId: project.currentPublishedReleaseId,
      });
    }
    const prepared = await this.community.prepareSubmission(manager, project, project.userId, {
      projectId: project.id, expectedReleaseId: releaseId, ...listing,
    });
    const { payload, existing } = prepared;
    const before = existing ? { id: existing.id, ...approvalListing(existing) } : null;
    const next = approvalListing(payload);
    return { before, next, baselineHash: projectRequestHash({ before, payload }), prepared };
  }
}
