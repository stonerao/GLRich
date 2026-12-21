import { ConflictException } from '@nestjs/common';
import { normalizeProjectPageIds } from './page-identity';

type Page = Record<string, unknown> & { id?: unknown; pageUid?: unknown; lockStatus?: unknown; lockTime?: unknown };
export type PageLockSnapshot = { index: number; status: string; userId: string; sessionId: string; time: string };
const lockFields = ['lockStatus', 'lockUserId', 'lockUsername', 'lockTime', 'lockSessionId'] as const;
const leaseDuration = 5 * 60_000;

export function pageLockCutoff(now = Date.now()) {
  return new Date(now - leaseDuration).toISOString();
}

export function isPageLockActive(page?: { lockStatus?: unknown; lockTime?: unknown }, cutoff = pageLockCutoff()) {
  // 锁接口始终保存 UTC ISO 时间，JavaScript 和数据库可使用同一截止值比较。
  return Number(page?.lockStatus) === 1 && typeof page?.lockTime === 'string' && page.lockTime > cutoff;
}

function pagesOf(config: unknown): Page[] | undefined {
  if (!config || typeof config !== 'object' || Array.isArray(config)) return undefined;
  const pages = (config as Record<string, unknown>).pages;
  return Array.isArray(pages) ? pages as Page[] : undefined;
}

function sessionId(page: Page): string {
  return typeof page?.lockSessionId === 'string' ? page.lockSessionId : '';
}

export function snapshotPageLocks(config: unknown, indexes?: ReadonlySet<number>): PageLockSnapshot[] {
  const pages = pagesOf(config) ?? [];
  return Array.from(indexes ?? pages.keys(), (index) => {
    const page = pages[index];
    return {
      index,
      status: String(page?.lockStatus || 0),
      userId: typeof page?.lockUserId === 'string' ? page.lockUserId : '',
      sessionId: sessionId(page),
      time: typeof page?.lockTime === 'string' ? page.lockTime : '',
    };
  });
}

export function hasActivePageLocks(config: unknown) {
  const cutoff = pageLockCutoff();
  return (pagesOf(config) || []).some((page) => isPageLockActive(page, cutoff));
}

function lockedPageConflict(): never {
  throw new ConflictException({
    code: 'PAGE_LOCK_CONFLICT',
    message: '页面正在其他编辑会话中使用，请重新加载后再修改页面内容',
  });
}

export function assertPageLocksAllowProjectType(config: unknown, projectType?: string) {
  if (projectType && projectType !== '2d' && hasActivePageLocks(config)) {
    lockedPageConflict();
  }
}

function indexedPages(projectId: string, pages: Page[]) {
  if (pages.some((page) => !page || typeof page !== 'object' || Array.isArray(page))) lockedPageConflict();
  const normalized = normalizeProjectPageIds(projectId, pages), indexed = new Map<string, Page>();
  normalized.forEach((page, index) => {
    if (indexed.has(page.pageUid)) lockedPageConflict();
    indexed.set(page.pageUid, pages[index]);
  });
  return { normalized, indexed };
}

/** 保留服务端当前会话锁，不允许整工程保存覆盖已锁页面的正文。 */
export function preservePageLocks(projectId: string, currentConfig: unknown, nextConfig: unknown): unknown {
  const currentPages = pagesOf(currentConfig) || [], nextPages = pagesOf(nextConfig);
  const cutoff = pageLockCutoff();
  const active = currentPages.filter((page) => isPageLockActive(page, cutoff));
  if (!active.length && !currentPages.some(sessionId) && !nextPages?.some(sessionId)) return nextConfig;
  if (!nextPages) {
    if (active.length) lockedPageConflict();
    return nextConfig;
  }
  const current = indexedPages(projectId, currentPages), next = indexedPages(projectId, nextPages);
  current.normalized.forEach((page) => {
    if (!isPageLockActive(page, cutoff)) return;
    const incoming = next.indexed.get(page.pageUid);
    if (!incoming || (incoming.contentJson ?? '') !== (page.contentJson ?? '')) lockedPageConflict();
  });
  const pages = next.normalized.map((page, index) => {
    const incoming = { ...nextPages[index] }, original = current.indexed.get(page.pageUid);
    lockFields.forEach((field) => {
      if (original && Object.hasOwn(original, field)) incoming[field] = original[field];
      else delete incoming[field];
    });
    return incoming;
  });
  return { ...(nextConfig as Record<string, unknown>), pages };
}
