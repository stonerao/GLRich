import { Injectable } from '@nestjs/common';
import type { cliProjectCopySchema, cliProjectDeletePlanSchema } from '@w3d/contracts/schemas';
import type { EntityManager } from 'typeorm';
import type { z } from 'zod';
import { ApiCompatProjectService } from '../api-compat/services/api-compat-project.service';
import { ProjectPage } from '../project-pages/entities/project-page.entity';
import { ProjectReleasesService } from '../project-releases/project-releases.service';
import { clearTemplateOwnership } from '../project-templates/scene-copy';
import { projectReleaseRetention } from '../projects/deletion';
import type { Project } from '../projects/entities/project.entity';
import { hasActivePageLocks } from '../projects/page-lock';
import { projectRequestHash } from '../projects/project-creation-requests';
import { ProjectsService } from '../projects/projects.service';
import type { StoredProjectDeleteEffect } from './approval-effects';
import { CliCredentials } from './credentials';
import { assertRevision, pages } from './draft-target';
import type { CliCredential } from './entities';
import { normalizeProjectDocument } from './import-document';
import { CliImports } from './imports';
import { CliOperations } from './operations';
import { CliProjectAccess } from './project-access';
import { cliError } from './protocol';

@Injectable()
export class CliProjectLifecycle {
  constructor(
    private readonly access: CliProjectAccess,
    private readonly operations: CliOperations,
    private readonly imports: CliImports,
    private readonly compat: ApiCompatProjectService,
    private readonly releases: ProjectReleasesService,
    private readonly projects: ProjectsService,
    private readonly credentials: CliCredentials,
  ) {}

  copy(principal: CliCredential, projectId: string, input: z.infer<typeof cliProjectCopySchema>) {
    return this.operations.runLifecycle(principal, 'project.copy', input.operationId, { projectId, ...input }, async (key, manager) => {
      const project = await this.access.require(key, projectId, 'project:read', manager, true);
      if (project.userId !== key.userId) throw cliError(403, 'CLI_SCOPE_DENIED', '只有工程所有者可以复制工程');
      if (input.source === 'draft') assertRevision(project, input.expectedRevision);
      const snapshot = await this.releases.captureExportProject(manager, project, input.source === 'release' ? input.releaseId : undefined);
      clearTemplateOwnership(snapshot.config);
      for (const field of ['legacyShareMetadata', 'legacyShareSource', 'publishTime']) delete snapshot.config[field];
      snapshot.config.isPublic = 0;
      const { document, pageDocuments } = normalizeProjectDocument({ project: snapshot });
      await this.imports.checkReferences(key, manager, document, pageDocuments, 'copy');
      const name = input.projectName ?? Array.from(project.name).slice(0, 252).join('') + '_副本';
      const created = await this.compat.createCopiedProject(key.userId, document, name, manager);
      const home = pages(created).find((page) => Number(page.isHome) === 1);
      return {
        action: 'project.copy', status: 'succeeded', operationId: input.operationId,
        projectId: created.id, projectType: created.projectType, draftRevision: created.draftRevision, sourceProjectId: projectId,
        source: input.source === 'draft' ? { kind: 'draft', draftRevision: input.expectedRevision } : { kind: 'release', releaseId: input.releaseId },
        ...(home ? { pageUid: home.pageUid } : {}),
      };
    });
  }

  planDelete(manager: EntityManager, project: Project, input: z.infer<typeof cliProjectDeletePlanSchema>) {
    return this.captureDeleteEffect(manager, project, input.expectedRevision);
  }

  async assertDelete(manager: EntityManager, project: Project, effect: StoredProjectDeleteEffect) {
    const latest = await this.captureDeleteEffect(manager, project, effect.expectedRevision);
    if (latest.baselineHash !== effect.baselineHash) {
      throw cliError(409, 'PROJECT_DELETE_IMPACT_CHANGED', '工程的版本或发布引用已变化，请重新预检');
    }
  }

  async delete(manager: EntityManager, project: Project, ownerId: string, effect: StoredProjectDeleteEffect) {
    await this.assertDelete(manager, project, effect);
    await this.projects.removeInTransaction(manager, project, ownerId);
    return { deleted: true as const, previousRevision: effect.expectedRevision };
  }

  private async captureDeleteEffect(manager: EntityManager, project: Project, expectedRevision: number): Promise<StoredProjectDeleteEffect> {
    assertRevision(project, expectedRevision);
    if (hasActivePageLocks(project.config)) {
      throw cliError(409, 'PAGE_LOCK_CONFLICT', '工程内还有网页编辑会话，请先保存并关闭相应页面');
    }
    const { releases, retained, templates, community, shares } = await projectReleaseRetention(manager, project.id);
    const pageCount = Array.isArray(project.config?.pages) ? project.config.pages.length
      : await manager.countBy(ProjectPage, { projectId: project.id });
    const legacyShares: unknown[] = Array.isArray(project.config?.shares) ? project.config.shares : [];
    const retainedReleaseCount = releases.filter((release) => retained.has(release.id)).length;
    const impact = {
      pageCount, retainedReleaseCount, unreferencedReleaseCount: releases.length - retainedReleaseCount,
      shareCount: shares.length, templateCount: templates.length, communityCount: community.length, legacyShareCount: legacyShares.length,
    };
    return {
      action: 'project.delete', projectName: project.name, projectType: project.projectType, expectedRevision, impact,
      baselineHash: projectRequestHash({
        name: project.name, type: project.projectType, owner: project.userId, currentReleaseId: project.currentPublishedReleaseId,
        releaseIds: releases.map(({ id }) => id).sort(), retainedIds: [...retained].sort(), pageCount,
        shares, templates, community, legacyShares,
      }),
    };
  }
}
