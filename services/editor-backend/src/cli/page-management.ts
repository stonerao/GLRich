import { Injectable } from '@nestjs/common';
import type { cliPageActionSchema, cliPageDeletePlanSchema, cliPageFolderActionSchema } from '@w3d/contracts/schemas';
import { randomUUID } from 'node:crypto';
import type { EntityManager } from 'typeorm';
import { z } from 'zod';
import { ApiCompatProjectService, type CompatPageFolder } from '../api-compat/services/api-compat-project.service';
import type { Project } from '../projects/entities/project.entity';
import { navigationDependents } from '../projects/page-operations';
import { assertPageUnlocked, assertRevision, locatePage, pages } from './draft-target';
import type { CliCredential, CliPageDeleteEffect } from './entities';
import { CliOperations } from './operations';
import { paginate, type Pagination } from './pagination';
import { CliProjectAccess } from './project-access';
import { cliError } from './protocol';

const pageMissing = () => cliError(404, 'RESOURCE_NOT_FOUND', '工程内找不到目标页面');
const folderMissing = () => cliError(404, 'RESOURCE_NOT_FOUND', '工程内找不到目标文件夹');
type PageAction = z.infer<typeof cliPageActionSchema>;
type FolderAction = z.infer<typeof cliPageFolderActionSchema>;
export const cliSubrouteAttachmentPlan = z.strictObject({
  expectedRevision: z.number().int().positive(), parentPageUid: z.uuid(),
  routes: z.strictObject({ childPageUids: z.array(z.uuid()).min(1).max(200), defaultChildPageUid: z.uuid() }),
});
export const cliSubrouteAttachment = cliSubrouteAttachmentPlan.extend({ operationId: z.uuid() });

function pageDetails(page: ReturnType<typeof locatePage>) {
  const { pageUid, pageName, pageCode, description, width, height, pageRole, folderId, sortOrder, isHome } = page;
  return { pageUid, pageName: pageName ?? '', pageCode: pageCode ?? '', description: description ?? '', width, height,
    pageRole: pageRole === 'control' ? 'control' : 'display', folderId: folderId ?? null, sortOrder: sortOrder ?? 0,
    isHome: Number(isHome) === 1 };
}

function currentHomePageUid(project: Project) {
  return pages(project).find((page) => Number(page.isHome) === 1 && page.pageRole !== 'control')?.pageUid ?? null;
}

export function requirePageFolder(folders: CompatPageFolder[], id: string | null | undefined) {
  if (id && !folders.some((folder) => folder.id === id)) throw folderMissing();
}

@Injectable()
export class CliPageManagement {
  constructor(
    private readonly compat: ApiCompatProjectService,
    private readonly access: CliProjectAccess,
    private readonly operations: CliOperations,
  ) {}

  async previewPage(key: CliCredential, projectId: string, input: PageAction) {
    const project = await this.access.require(key, projectId, 'draft:write');
    const page = this.pageTarget(project, input);
    if (input.action === 'page.update') {
      const prepared = this.compat.previewPageUpdate(project, { pageUid: input.pageUid, ...input.changes });
      if (!prepared) throw pageMissing();
      return { before: { ...pageDetails(page), homePageUid: currentHomePageUid(project) },
        after: { ...pageDetails(prepared.page), homePageUid: prepared.homePageUid } };
    }
    if (input.action === 'page.copy') {
      return { before: pageDetails(page), after: {
        pageName: input.pageName ?? `${page.pageName}_副本`, pageRole: 'display', isHome: false, folderId: page.folderId ?? null,
      } };
    }
    return { before: { homePageUid: currentHomePageUid(project) }, after: { homePageUid: input.pageUid } };
  }

  apply(key: CliCredential, projectId: string, input: PageAction) {
    const { action, operationId, expectedRevision, pageUid } = input;
    return this.operations.runLifecycle(key, action, operationId, { projectId, ...input }, async (active, manager) => {
      const project = await this.access.require(active, projectId, 'draft:write', manager, true);
      this.pageTarget(project, input);
      const payload = { projectId, pageUid, expectedRevision };
      const receipt = { status: 'succeeded' as const, operationId, projectId, previousRevision: expectedRevision };

      if (action === 'page.copy') {
        const copy = await this.compat.copyPage(active.userId, { ...payload, pageName: input.pageName }, manager);
        if (copy.draftRevision === null) throw pageMissing();
        return { ...receipt, action, pageUid: copy.pageUid, sourcePageUid: pageUid, draftRevision: copy.draftRevision };
      }
      if (action === 'page.update') {
        const draftRevision = await this.compat.updatePage(active.userId, { ...payload, ...input.changes }, manager);
        if (draftRevision === null) throw pageMissing();
        return { ...receipt, action, pageUid, draftRevision };
      }
      const draftRevision = await this.compat.setHomePage(active.userId, payload, manager);
      if (draftRevision === null) throw pageMissing();
      return { ...receipt, action, pageUid, draftRevision };
    });
  }

  private pageTarget(project: Project, input: PageAction) {
    assertRevision(project, input.expectedRevision);
    const page = locatePage(project, input.pageUid);
    if (input.action === 'page.update') {
      requirePageFolder(this.compat.getPageFolders(project), input.changes.folderId);
      if (input.changes.width !== undefined || input.changes.height !== undefined) assertPageUnlocked(page);
    }
    if (input.action === 'page.set-home' && page.pageRole === 'control') {
      throw cliError(409, 'CONTROL_PAGE_CANNOT_BE_HOME', '操作页不能设为首页');
    }
    return page;
  }

  async previewSubrouteAttachment(key: CliCredential, projectId: string, input: z.infer<typeof cliSubrouteAttachmentPlan>) {
    const project = await this.access.require(key, projectId, 'draft:write');
    this.require2d(project);
    assertRevision(project, input.expectedRevision);
    const { before, after, viewport, viewportCreated } = this.compat.prepareSubrouteAttachment(project, key.userId, {
      parentPageUid: input.parentPageUid, ...input.routes,
    });
    return { parentPageUid: input.parentPageUid, draftRevision: project.draftRevision, before, after, viewport, viewportCreated };
  }

  attachSubroutes(key: CliCredential, projectId: string, input: z.infer<typeof cliSubrouteAttachment>) {
    const { parentPageUid, routes, operationId, expectedRevision } = input;
    const action = 'page.subroutes.attach' as const;
    return this.operations.runLifecycle(key, action, operationId, { projectId, ...input }, async (active, manager) => {
      const project = await this.access.require(active, projectId, 'draft:write', manager, true);
      this.require2d(project);
      assertRevision(project, expectedRevision);
      const result = await this.compat.attachPageSubroutes(project, active.userId, { parentPageUid, ...routes }, expectedRevision, manager);
      return { status: 'succeeded', action, operationId, projectId, parentPageUid, previousRevision: expectedRevision, ...result };
    });
  }

  async listFolders(key: CliCredential, projectId: string, query: Pagination) {
    const project = await this.access.require(key, projectId, 'project:read');
    this.require2d(project);
    return { ...paginate(this.compat.getPageFolders(project), query, (folder) => folder.id), draftRevision: project.draftRevision };
  }

  async previewFolder(key: CliCredential, projectId: string, input: FolderAction) {
    const project = await this.access.require(key, projectId, 'draft:write');
    const { before, after } = this.folderChange(project, input);
    return { before, after };
  }

  applyFolder(key: CliCredential, projectId: string, input: FolderAction) {
    const { action, operationId, expectedRevision } = input;
    return this.operations.runLifecycle(key, action, operationId, { projectId, ...input }, async (active, manager) => {
      const project = await this.access.require(active, projectId, 'draft:write', manager, true);
      const { folders, index, after } = this.folderChange(project, input);
      const folderId = input.action === 'page.folder.create' ? randomUUID() : input.folderId;
      if (!after) folders.splice(index, 1);
      else if (index < 0) folders.push({ ...after, id: folderId });
      else folders[index] = { ...after, id: folderId };
      const pageFolderMap = Object.fromEntries(pages(project).map((page) => [page.id, page.folderId ?? null]));
      const { draftRevision } = await this.compat.savePageTree(active.userId, {
        projectId, pageFolders: folders, pageFolderMap, expectedRevision,
      }, manager);
      return { status: 'succeeded', action, operationId, projectId, folderId, previousRevision: expectedRevision, draftRevision };
    });
  }

  private folderChange(project: Project, input: FolderAction) {
    this.require2d(project);
    assertRevision(project, input.expectedRevision);
    const folders = this.compat.getPageFolders(project);
    if (input.action === 'page.folder.create') {
      requirePageFolder(folders, input.parentId);
      return { folders, index: -1, before: null, after: { name: input.name, parentId: input.parentId ?? null, order: input.order ?? folders.length } };
    }
    const { folderId } = input;
    const index = folders.findIndex((folder) => folder.id === folderId);
    if (index < 0) throw folderMissing();
    const before = folders[index];
    if (input.action === 'page.folder.delete') {
      if (folders.some((folder) => folder.parentId === folderId) || pages(project).some((page) => page.folderId === folderId)) {
        throw cliError(409, 'PAGE_FOLDER_NOT_EMPTY', '请先移出文件夹内的页面与子文件夹');
      }
      return { folders, index, before, after: null };
    }
    requirePageFolder(folders, input.changes.parentId);
    this.assertNoFolderCycle(folders, folderId, input.changes.parentId);
    return { folders, index, before, after: { ...before, ...input.changes } };
  }

  planDelete(project: Project, input: z.infer<typeof cliPageDeletePlanSchema>): CliPageDeleteEffect {
    const page = this.assertDelete(project, input);
    return {
      action: input.action, pageUid: page.pageUid, pageName: page.pageName ?? '',
      pageRole: page.pageRole ?? 'display', isHome: Number(page.isHome) === 1, expectedRevision: input.expectedRevision,
    };
  }

  assertDelete(project: Project, effect: Pick<CliPageDeleteEffect, 'pageUid' | 'expectedRevision'>) {
    assertRevision(project, effect.expectedRevision);
    const target = locatePage(project, effect.pageUid);
    assertPageUnlocked(target);
    const dependents = navigationDependents(project.id, pages(project), target.pageUid);
    if (dependents.length) {
      throw cliError(409, 'PAGE_NAVIGATION_REFERENCE', '其他页面仍有指向目标的导航，请先更新这些引用', {
        pageUids: dependents,
      });
    }
    return target;
  }

  async delete(manager: EntityManager, project: Project, userId: string, effect: CliPageDeleteEffect) {
    this.assertDelete(project, effect);
    const { pageUid, expectedRevision } = effect;
    const draftRevision = await this.compat.deletePage(userId, { projectId: project.id, pageUid, expectedRevision }, manager);
    return { pageUid, previousRevision: expectedRevision, draftRevision };
  }

  private require2d(project: Project) {
    if (project.projectType !== '2d') throw cliError(409, 'PROJECT_TYPE_UNSUPPORTED', '该命令需要二维工程');
  }

  private assertNoFolderCycle(folders: CompatPageFolder[], folderId: string, parentId: string | null | undefined) {
    const parents = new Map(folders.map((folder) => [folder.id, folder.parentId]));
    const seen = new Set([folderId]);
    for (let id = parentId; id; id = parents.get(id)) {
      if (seen.has(id)) throw cliError(409, 'PAGE_FOLDER_CYCLE', '文件夹不能移动到自身或其后代');
      seen.add(id);
    }
  }
}
