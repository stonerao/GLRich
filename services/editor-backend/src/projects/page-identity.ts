import { ConflictException } from '@nestjs/common';
import { createHash } from 'node:crypto';

type PageIdentity = { id?: unknown; pageUid?: unknown };

function legacyPageUid(projectId: string, pageId: string): string {
  const hex = createHash('sha256')
    .update(JSON.stringify(['w3d-legacy-page-v1', projectId, pageId]))
    .digest('hex');
  const variant = (8 + (parseInt(hex[16], 16) & 3)).toString(16);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

export function normalizeProjectPageIds<T extends PageIdentity>(projectId: string, pages: T[]): Array<T & { pageUid: string }> {
  const used = new Set<string>();
  for (const page of pages) {
    if (page.pageUid === undefined || page.pageUid === null || page.pageUid === '') continue;
    if (typeof page.pageUid !== 'string') throw new ConflictException('页面标识无效，无法安全读取');
    used.add(page.pageUid);
  }
  return pages.map((page) => {
    if (typeof page.pageUid === 'string' && page.pageUid) return page as T & { pageUid: string };
    if (!projectId || typeof page.id !== 'string' || !page.id) throw new ConflictException('旧页面缺少有效标识，无法安全读取');
    const pageUid = legacyPageUid(projectId, page.id);
    if (used.has(pageUid)) throw new ConflictException('旧页面标识冲突，无法安全读取');
    used.add(pageUid);
    return { ...page, pageUid };
  });
}
