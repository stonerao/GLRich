import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { ApiCompatProjectService } from '../api-compat/services/api-compat-project.service';
import { normalizeProjectPageIds } from '../projects/page-identity';
import type { CompatPage } from '../projects/page-operations';
import { ProjectsService } from '../projects/projects.service';
import type { ProjectPage } from './entities/project-page.entity';

type PageInput = Partial<ProjectPage> & { expectedRevision?: number };

// /project-draft/page 保留旧响应字段，所有写入都经过编辑器同一套草稿与编辑锁校验。
@Injectable()
export class ProjectPagesService {
  constructor(
    private readonly projects: ProjectsService,
    private readonly editor: ApiCompatProjectService,
  ) {}

  async listPages(userId: string, projectId: string, manager?: EntityManager) {
    const { project } = await this.projects.findEditorProject(projectId, userId, false, undefined, manager);
    const pages = normalizeProjectPageIds(projectId, (project.config?.pages ?? []) as CompatPage[]);
    return pages.map((page) => ({
      ...page, projectId, draftRevision: project.draftRevision,
      createdAt: page.createTime, updatedAt: page.updateTime,
    })).sort((a, b) => a.sortOrder - b.sortOrder || (a.createdAt ?? '').localeCompare(b.createdAt ?? ''));
  }

  async getPageDetail(userId: string, projectId: string, pageUid: string, manager?: EntityManager) {
    const pages = await this.listPages(userId, projectId, manager);
    const page = pages.find((item) => item.pageUid === pageUid);
    if (!page) throw new NotFoundException('页面不存在');
    return page;
  }

  async createPage(userId: string, projectId: string, payload: PageInput) {
    const { pageName, pageCode, description, width, height, backgroundColor, backgroundImage,
      folderId, sortOrder, isHome, pageRole, contentJson, expectedRevision } = payload;
    if (contentJson != null && typeof contentJson !== 'string') throw new BadRequestException('页面内容须为字符串');
    return this.projects.withLockedProject(projectId, async (_, manager) => {
      const { pageUid } = await this.editor.createPage(userId, {
        projectId, expectedRevision, pageName, pageCode, description, width, height,
        backgroundColor, backgroundImage, folderId, sortOrder, isHome, pageRole,
      }, manager, contentJson ?? '');
      return this.getPageDetail(userId, projectId, pageUid, manager);
    });
  }

  async savePage(userId: string, projectId: string, pageUid: string, contentJson: string,
    expectedRevision?: number, lockSessionId?: string) {
    if (typeof contentJson !== 'string') throw new BadRequestException('页面内容须为字符串');
    if (expectedRevision == null) throw new BadRequestException('请提供操作所依据的工程版本');
    return this.projects.withLockedProject(projectId, async (_, manager) => {
      await this.editor.savePage(userId, { projectId, pageUid, contentJson, expectedRevision, lockSessionId }, manager);
      return this.getPageDetail(userId, projectId, pageUid, manager);
    });
  }
}
