import { ConflictException, NotFoundException } from '@nestjs/common';
import type { ProjectReleasePage } from '../project-releases/entities/project-release-page.entity';
import { normalizeProjectPageIds } from '../projects/page-identity';

export type CommunityPageFolder = {
  id: string;
  name: string;
  parentId?: string | null;
  order?: number;
};

export type CommunityPageSnapshot = Pick<
  ProjectReleasePage,
  | 'sourcePageId'
  | 'pageUid'
  | 'pageName'
  | 'pageCode'
  | 'description'
  | 'width'
  | 'height'
  | 'backgroundColor'
  | 'backgroundImage'
  | 'folderId'
  | 'sortOrder'
  | 'isHome'
  | 'pageRole'
  | 'contentJson'
> & { legacyMetadata?: Record<string, unknown> };

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new ConflictException('社区作品的页面或文件夹配置无效');
  return value as Record<string, unknown>;
}

function integer(value: unknown, fallback: number): number {
  const result = value === undefined || value === null ? fallback : Number(value);
  if (!Number.isInteger(result) || result < -2147483648 || result > 2147483647)
    throw new ConflictException('社区作品的页面尺寸或排序无效');
  return result;
}

export function readLegacyCommunitySnapshot(
  projectId: string,
  snapshot: Record<string, unknown>,
  releaseFolders: unknown,
): { pages: CommunityPageSnapshot[]; folders: CommunityPageFolder[] } {
  if (!Array.isArray(snapshot.pages) || !snapshot.pages.length)
    throw new NotFoundException('社区作品缺少发布页面快照，无法复制');
  const sourcePages = snapshot.pages.map(record),
    ids = new Set<string>();
  for (const page of sourcePages) {
    if (page.id !== undefined && page.id !== null && page.id !== '') {
      if (typeof page.id !== 'string' || !page.id.trim() || ids.has(page.id))
        throw new ConflictException('社区作品的页面记录标识无效或重复');
      ids.add(page.id);
    }
    if (
      page.pageUid !== undefined &&
      page.pageUid !== null &&
      page.pageUid !== '' &&
      (typeof page.pageUid !== 'string' || !page.pageUid.trim() || page.pageUid.length > 64)
    )
      throw new ConflictException('社区作品的页面标识无效');
  }
  const normalized = normalizeProjectPageIds(projectId, sourcePages),
    uids = new Set<string>();
  for (const page of normalized) {
    if (uids.has(page.pageUid))
      throw new ConflictException('社区作品的页面标识重复');
    uids.add(page.pageUid);
  }
  const folderInput =
    Array.isArray(releaseFolders) && releaseFolders.length
      ? releaseFolders
      : snapshot.pageFolders ?? [];
  if (!Array.isArray(folderInput))
    throw new ConflictException('社区作品的页面文件夹配置无效');
  const folders = folderInput.map((value): CommunityPageFolder => {
    const folder = record(value);
    if (typeof folder.id !== 'string' || !folder.id.trim())
      throw new ConflictException('社区作品的页面文件夹标识无效');
    return {
      id: folder.id,
      name: typeof folder.name === 'string' ? folder.name : '',
      parentId: folder.parentId ? String(folder.parentId) : null,
      order: integer(folder.order, 0),
    };
  });
  const parents = new Map<string, string | null>();
  for (const folder of folders) {
    if (parents.has(folder.id))
      throw new ConflictException('社区作品的页面文件夹标识重复');
    parents.set(folder.id, folder.parentId || null);
  }
  for (const folder of folders) {
    const visited = new Set<string>();
    let id: string | null = folder.id;
    while (id) {
      if (visited.has(id) || !parents.has(id))
        throw new ConflictException('社区作品的页面文件夹层级无效');
      visited.add(id);
      id = parents.get(id) || null;
    }
  }
  const controls = normalized.filter((page) => page.pageRole === 'control');
  if (controls.length > 1)
    throw new ConflictException('社区作品包含多个操作页面，无法安全复制');
  const homeIndex = normalized.findIndex(
    (page) => page.pageRole !== 'control' && Number(page.isHome) === 1,
  );
  const home = homeIndex < 0
    ? normalized.findIndex((page) => page.pageRole !== 'control')
    : homeIndex;
  const pages = normalized.map((page, index): CommunityPageSnapshot => {
    const folderId = page.folderId ? String(page.folderId) : null;
    if (folderId && !parents.has(folderId))
      throw new ConflictException('社区作品的页面引用了不存在的文件夹');
    if (page.contentJson != null && typeof page.contentJson !== 'string')
      throw new ConflictException('社区作品的页面内容格式无效');
    return {
      sourcePageId: typeof page.id === 'string' ? page.id : '',
      pageUid: page.pageUid,
      pageName: typeof page.pageName === 'string' && page.pageName ? page.pageName : `页面${index + 1}`,
      pageCode: typeof page.pageCode === 'string' ? page.pageCode : null,
      description: typeof page.description === 'string' ? page.description : null,
      width: integer(page.width, 1920),
      height: integer(page.height, 1080),
      backgroundColor: typeof page.backgroundColor === 'string' ? page.backgroundColor : null,
      backgroundImage: typeof page.backgroundImage === 'string' ? page.backgroundImage : null,
      folderId,
      sortOrder: integer(page.sortOrder, index + 1),
      isHome: index === home ? 1 : 0,
      pageRole: page.pageRole === 'control' ? 'control' : 'display',
      contentJson: page.contentJson || '',
      legacyMetadata: page,
    };
  });
  return { pages, folders };
}
