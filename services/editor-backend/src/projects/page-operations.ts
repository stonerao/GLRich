import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { rewritePageNavigationReferences } from './navigation-references';
import { normalizeProjectPageIds } from './page-identity';
import { isPageLockActive, snapshotPageLocks } from './page-lock';
import type { DraftUpdate, ConfigPatch } from './project-draft';
import type { Project } from './entities/project.entity';
import { legacyPagePatches, type EditorProject } from './project-projection';

export type CompatPageRole = 'display' | 'control';

export type CompatPage = {
  id: string;
  pageUid: string;
  pageName: string;
  pageCode?: string;
  description?: string;
  width?: number;
  height?: number;
  backgroundColor?: string;
  backgroundImage?: string;
  folderId?: string | null;
  parentPageUid?: string | null;
  defaultChildPageUid?: string | null;
  sortOrder: number;
  isHome: number;
  pageRole?: CompatPageRole;
  status: number;
  contentJson?: string;
  lockStatus?: number;
  lockUserId?: string;
  lockUsername?: string;
  lockTime?: string;
  lockSessionId?: string;
  createTime: string;
  updateTime: string;
};

export function requirePageRevision(project: Pick<Project, 'draftRevision'>, expectedRevision: unknown) {
  if (typeof expectedRevision !== 'number' || !Number.isSafeInteger(expectedRevision) || expectedRevision < 1) {
    throw new BadRequestException('请提供操作所依据的工程版本');
  }
  if (expectedRevision !== project.draftRevision) {
    throw new ConflictException({
      code: 'PROJECT_REVISION_CONFLICT', message: '工程草稿已变化，请刷新后重试',
      currentRevision: project.draftRevision, expectedRevision,
    });
  }
  return expectedRevision;
}

type PageReference = {
  id: string; pageUid: string; pageName?: string; pageRole?: string; contentJson?: string;
};

export function navigationDependents(projectId: string, pages: PageReference[], targetUid: string) {
  const identities = pages.map((page) => ({
    sourceId: page.id, targetId: page.id, sourceUid: page.pageUid, targetUid: page.pageUid,
    sourceName: page.pageName, sourceIsControl: page.pageRole === 'control',
  }));
  return pages.filter((page) => {
    if (page.pageUid === targetUid || !page.contentJson) return false;
    let referenced = false;
    rewritePageNavigationReferences(page.contentJson, identities, undefined, { sourceId: projectId, targetId: projectId },
      (uid) => { if (uid === targetUid) referenced = true; });
    return referenced;
  }).map((page) => page.pageUid);
}

export function assertPageDeletable(projectId: string, pages: CompatPage[], targetUid: string, userId: string, sessionId?: string) {
  const target = pages.find((page) => page.pageUid === targetUid);
  if (!target) throw new NotFoundException('页面不存在');
  if (isPageLockActive(target) && (!sessionId || target.lockSessionId !== sessionId || target.lockUserId !== userId)) {
    throw new ConflictException({ code: 'PAGE_LOCK_CONFLICT', message: '页面正在其他编辑会话中使用，无法删除' });
  }
  if (pages.some((page) => page.parentPageUid === targetUid)) {
    throw new BadRequestException('请先删除此页面下的子路由');
  }
  if (navigationDependents(projectId, pages, targetUid).length) {
    throw new ConflictException({ code: 'PAGE_NAVIGATION_REFERENCE', message: '其他页面仍有指向目标的导航，请先更新这些引用' });
  }
}

const writableFields: (keyof CompatPage)[] = [
  'pageUid', 'pageRole', 'folderId', 'sortOrder', 'isHome', 'parentPageUid', 'defaultChildPageUid',
  'contentJson', 'updateTime', 'width', 'height', 'pageName', 'pageCode', 'description', 'backgroundColor', 'backgroundImage',
];

// 目录排序用 sortOrder，物理下标只在追加或删除时变化。先按原下标打补丁，最后再删除。
export type PageChanges = {
  folders?: unknown[];
  editorUid?: string;
  sessionId?: string;
  guardedUids?: readonly string[];
};

export function pageDraft(
  project: EditorProject,
  pages: CompatPage[],
  { folders, editorUid, sessionId, guardedUids = [] }: PageChanges,
): DraftUpdate {
  const draftUpdatedAt = new Date();
  const configPatches: ConfigPatch[] = [...legacyPagePatches(project), { path: '$.updateTime', value: draftUpdatedAt.toISOString() }];
  if (folders) configPatches.push({ path: '$.pageFolders', value: folders });
  const draft: DraftUpdate = { config: project.config, draftUpdatedAt, configPatches, migrateStoredPages: project.pagesFromTable };
  const original: CompatPage[] = project.config?.pages ?? [];
  if (!original.length) {
    configPatches.push({ path: '$.pages', value: pages });
    return draft;
  }
  const previous = normalizeProjectPageIds(project.id, original);
  const byUid = new Map(pages.map((page) => [page.pageUid, page]));
  const guarded = new Set(guardedUids);
  const indexes = new Set<number>();
  if (byUid.size !== pages.length || new Set(previous.map((page) => page.pageUid)).size !== previous.length) {
    throw new ConflictException('页面标识重复，无法安全保存');
  }
  previous.forEach(({ pageUid }, index) => {
    const page = byUid.get(pageUid);
    if (!page) {
      if (draft.removePageIndex !== undefined) throw new BadRequestException('每次只能删除一个页面');
      draft.removePageIndex = index;
      indexes.add(index);
      return;
    }
    byUid.delete(pageUid);
    if (editorUid === pageUid) draft.pageLock = { index, sessionId: sessionId || '' };
    else if (guarded.has(pageUid) || page.contentJson !== original[index].contentJson) indexes.add(index);
    for (const field of writableFields) {
      if (page[field] !== undefined && page[field] !== original[index][field]) {
        configPatches.push({ path: `$.pages[${index}].${field}`, value: page[field] });
      }
    }
  });
  let next = original.length;
  for (const page of byUid.values()) configPatches.push({ path: `$.pages[${next++}]`, value: page });
  if (indexes.size) draft.pageLockSnapshot = snapshotPageLocks(project.config, indexes);
  return draft;
}
