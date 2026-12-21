import { Injectable, NotFoundException } from '@nestjs/common';
import type { cliTemplateCreatePlanSchema, cliTemplateUpdatePlanSchema } from '@w3d/contracts/schemas';
import type { EntityManager } from 'typeorm';
import type { z } from 'zod';
import type { QueryProjectTemplateDto } from '../project-templates/dto/query-project-template.dto';
import { ProjectTemplate } from '../project-templates/entities/project-template.entity';
import { ProjectTemplatesService } from '../project-templates/project-templates.service';
import type { Project } from '../projects/entities/project.entity';
import { projectRequestHash } from '../projects/project-creation-requests';
import type { CliCredential, CliTemplateListing, StoredTemplateEffect } from './entities';
import { cliError } from './protocol';

type CreatePlan = z.infer<typeof cliTemplateCreatePlanSchema>;
type UpdatePlan = z.infer<typeof cliTemplateUpdatePlanSchema>;

function listing(template: ProjectTemplate): CliTemplateListing {
  const { templateName, templateDesc, coverImage, category, tags, status, visibility, creatorName } = template;
  return { name: templateName, description: templateDesc, coverImage, category, tags: tags ?? [], status, visibility, creatorName };
}

@Injectable()
export class CliTemplates {
  constructor(private readonly templates: ProjectTemplatesService) {}

  async listManaged(key: CliCredential, query: QueryProjectTemplateDto) {
    // 模板维护不再逐 Key 授权：与 Web 一致，按账号自身可见的模板范围列出。
    const { records, total, current, size, pages } = await this.templates.list(key.userId, query);
    return {
      items: records.map(template => ({
        id: template.id, projectId: template.projectId, releaseId: template.releaseId,
        projectType: template.projectType, source: template.source, ...listing(template),
      })),
      total, page: current, limit: size, pages,
    };
  }

  async plan(manager: EntityManager, project: Project, input: CreatePlan | UpdatePlan): Promise<StoredTemplateEffect> {
    if (input.action === 'template.create') {
      const { next, baselineHash } = await this.prepareCreate(manager, project, input.releaseId, input.listing);
      return { action: input.action, releaseId: input.releaseId, input: input.listing, before: null, next, baselineHash };
    }
    const { template, before, next, baselineHash } = await this.prepareUpdate(manager, project, input.templateId, input.changes);
    return { action: input.action, templateId: input.templateId, releaseId: template.releaseId, input: input.changes, before, next, baselineHash };
  }

  async assertPlan(manager: EntityManager, project: Project, effect: StoredTemplateEffect) {
    const prepared = effect.action === 'template.create'
      ? await this.prepareCreate(manager, project, effect.releaseId, effect.input)
      : await this.prepareUpdate(manager, project, effect.templateId, effect.input);
    if (prepared.baselineHash !== effect.baselineHash) {
      throw cliError(409, 'TEMPLATE_LISTING_CHANGED', '模板或待公开资料已变化，请重新预检');
    }
    return prepared;
  }

  async apply(manager: EntityManager, project: Project, effect: StoredTemplateEffect) {
    const prepared = await this.assertPlan(manager, project, effect);
    const { template, next } = prepared;
    if (prepared.patch) {
      await manager.update(ProjectTemplate, template.id, prepared.patch);
    } else {
      await manager.save(ProjectTemplate, template);
    }
    return { templateId: template.id, releaseId: template.releaseId, status: next.status, visibility: next.visibility };
  }

  private async prepareCreate(manager: EntityManager, project: Project, releaseId: string, input: CreatePlan['listing']) {
    if (project.currentPublishedReleaseId !== releaseId) {
      throw cliError(409, 'TEMPLATE_RELEASE_CHANGED', '工程当前发布版本已变化，请重新预检', {
        expectedReleaseId: releaseId, currentReleaseId: project.currentPublishedReleaseId,
      });
    }
    const { name, description, coverImage, category, tags, visibility } = input;
    const template = await this.templates.prepareCreate(manager, project, project.userId, {
      projectId: project.id, expectedReleaseId: releaseId, templateName: name, templateDesc: description,
      coverImage, category, tags, visibility,
    });
    const next = listing(template);
    return { template, next, patch: null, baselineHash: projectRequestHash({ next, releaseId }) };
  }

  private async prepareUpdate(manager: EntityManager, project: Project, templateId: string, changes: UpdatePlan['changes']) {
    const template = await this.templates.lockTemplate(manager, project.userId, { id: templateId, projectId: project.id, source: 'USER' })
      .catch(error => {
        if (error instanceof NotFoundException) throw cliError(404, 'RESOURCE_NOT_FOUND', '找不到该工程的用户模板');
        throw error;
      });
    const { name, description, coverImage, category, tags, status } = changes;
    const patch = this.templates.prepareUpdate(template, { templateName: name, templateDesc: description, coverImage, category, tags, status });
    const before = listing(template), next = listing({ ...template, ...patch });
    const baselineHash = projectRequestHash({ before, next, releaseId: template.releaseId, createdBy: template.createdBy });
    return { template, patch, before, next, baselineHash };
  }
}
