import type { Project } from '../projects/entities/project.entity';
import { normalizeProjectPageIds } from '../projects/page-identity';
import { isPageLockActive } from '../projects/page-lock';
import { cliError } from './protocol';

export type DraftPage = {
  id: string; pageUid?: string; pageName?: string; contentJson?: string;
  width?: number; height?: number; isHome?: number; pageRole?: string; lockStatus?: number; lockSessionId?: string;
  lockUserId?: string; lockTime?: string; folderId?: string | null; sortOrder?: number; description?: string; pageCode?: string;
  parentPageUid?: string | null; defaultChildPageUid?: string | null;
};

export function isPageLocked(page: DraftPage) {
  return isPageLockActive(page);
}

export function assertPageUnlocked(page: DraftPage) {
  if (isPageLocked(page)) throw cliError(409, 'PAGE_LOCK_CONFLICT', '目标页面由浏览器编辑会话锁定');
}

export function draftEditorSession(page: DraftPage, userId: string) {
  if (isPageLocked(page) && page.lockSessionId && page.lockUserId === userId) return page.lockSessionId;
  assertPageUnlocked(page);
  return undefined;
}

export function pages(project: Project) {
  const source: unknown = project.config?.pages;
  return Array.isArray(source) ? normalizeProjectPageIds(project.id, source as DraftPage[]) : [];
}

export function locatePage(project: Project, pageUid: string) {
  if (project.projectType !== '2d') throw cliError(409, 'PROJECT_TYPE_UNSUPPORTED', '该命令需要二维工程');
  const matches = pages(project).filter((page) => page.pageUid === pageUid);
  if (matches.length > 1) throw cliError(409, 'PAGE_DOCUMENT_INVALID', '存在相同的页面标识');
  if (!matches.length) throw cliError(404, 'RESOURCE_NOT_FOUND', '工程内找不到目标页面');
  return matches[0];
}

export function assertRevision(project: Project, expectedRevision: number) {
  if (project.draftRevision !== expectedRevision) {
    throw cliError(409, 'PROJECT_REVISION_CONFLICT', '工程版本已变化，请重新读取工程', {
      expectedRevision, currentRevision: project.draftRevision,
    });
  }
}
