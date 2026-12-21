import { BadRequestException } from '@nestjs/common';
import { normalizeProjectPageIds } from '../../../projects/page-identity';
import type { CompatPage, CompatPageRole } from '../../../projects/page-operations';
import type { Project } from '../../../projects/entities/project.entity';
import type { ResponsiveProfile, CompatPageFolder, CompatCollaborator, CompatShare } from './types';

export function getCollaborators(project: Pick<Project, 'config'>): CompatCollaborator[] {
  const collaborators = project?.config?.collaborators;
  if (!Array.isArray(collaborators)) {
    return [];
  }
  return collaborators as CompatCollaborator[];
}

export function getShares(project: any): CompatShare[] {
  const shares = project?.config?.shares;
  if (!Array.isArray(shares)) {
    return [];
  }
  return shares as CompatShare[];
}

export function getPageFolders(project: Pick<Project, 'config'>): CompatPageFolder[] {
  const folders = project?.config?.pageFolders;
  return normalizePageFolders(folders);
}

export function createDefaultPage(
  defaultWidth?: number,
  defaultHeight?: number,
  responsiveEnabled?: boolean,
  responsiveProfiles?: ResponsiveProfile[],
): CompatPage {
  const now = new Date().toISOString();
  return {
    id: globalThis.crypto.randomUUID(),
    pageUid: globalThis.crypto.randomUUID(),
    pageName: '首页',
    pageCode: 'home',
    description: '',
    width: defaultWidth || 1920,
    height: defaultHeight || 1080,
    backgroundColor: '#00000000',
    backgroundImage: '',
    folderId: null,
    sortOrder: 1,
    isHome: 1,
    pageRole: 'display',
    status: 0,
    contentJson: buildDefaultPageContent(
      defaultWidth || 1920,
      defaultHeight || 1080,
      Boolean(responsiveEnabled),
      normalizeResponsiveProfiles(responsiveProfiles),
    ),
    lockStatus: 0,
    createTime: now,
    updateTime: now,
  };
}

export function buildDefaultPageContent(
  defaultWidth: number,
  defaultHeight: number,
  responsiveEnabled: boolean,
  responsiveProfiles: ResponsiveProfile[],
  previewScaleType: 'fit' | 'full' = 'fit',
) {
  return JSON.stringify({
    editCanvasConfig: {
      width: defaultWidth || 1920,
      height: defaultHeight || 1080,
      selectColor: true,
      previewScaleType,
      demoMode: {
        enabled: false,
      },
      responsiveEnabled,
      responsiveProfiles,
    },
    componentList: [],
    requestGlobalConfig: {
      requestOriginUrl: '',
      requestInterval: 30,
      requestIntervalUnit: 'second',
      requestParams: {
        Body: {
          'form-data': {},
          'x-www-form-urlencoded': {},
          json: '',
          xml: '',
        },
        Header: {},
        Params: {},
      },
      requestDataPond: [],
    },
    version: '1.0',
  });
}

export function extractResponsiveConfigFromPage(project: any, pageUid: string) {
  const page = getPages(project).find((item) => item.pageUid === pageUid);
  if (!page?.contentJson) {
    return null;
  }

  try {
    const content = JSON.parse(page.contentJson);
    const editCanvasConfig = content?.editCanvasConfig || {};
    return {
      responsiveEnabled: Boolean(editCanvasConfig.responsiveEnabled),
      responsiveProfiles: normalizeResponsiveProfiles(editCanvasConfig.responsiveProfiles),
    };
  } catch {
    return null;
  }
}

export function normalizeResponsiveProfiles(rawProfiles: any): ResponsiveProfile[] {
  if (!Array.isArray(rawProfiles)) {
    return [];
  }

  return rawProfiles
    .filter((profile) => profile && Number(profile.width) > 0 && Number(profile.height) > 0)
    .map((profile, index) => ({
      key: String(profile.key || `responsive-${index}`),
      name: String(profile.name || `${Number(profile.width)} x ${Number(profile.height)}`),
      width: Number(profile.width),
      height: Number(profile.height),
      previewScaleType: profile.previewScaleType || 'fit',
      componentOverrides:
        profile.componentOverrides && typeof profile.componentOverrides === 'object'
          ? profile.componentOverrides
          : {},
    }));
}

export function getPages(project: any): CompatPage[] {
  const pages = project?.config?.pages;
  if (!Array.isArray(pages)) {
    return [];
  }

  return normalizeProjectPageIds(project.id, pages as CompatPage[]).map((page) => normalizePage(page));
}

export function sortPage(page: CompatPage): CompatPage {
  const normalized = normalizePage(page);
  return {
    ...normalized,
    isHome: normalized.pageRole === 'control' ? 0 : normalized.isHome,
    pageRole: normalized.pageRole,
    folderId: normalized.folderId ?? null,
    sortOrder: normalized.sortOrder ?? 0,
  };
}

export function normalizePage(page: CompatPage): CompatPage {
  return {
    ...page,
    pageRole: normalizePageRole((page as any).pageRole),
    folderId: page.folderId ?? null,
    sortOrder: page.sortOrder ?? 0,
  };
}

export function normalizePageRole(value: unknown): CompatPageRole {
  return value === 'control' ? 'control' : 'display';
}

export function isControlPage(page?: CompatPage | null) {
  return normalizePageRole((page as any)?.pageRole) === 'control';
}

export function normalizePagesForSave(pages: CompatPage[]): CompatPage[] {
  const normalized = pages.map((page) => {
    const next = normalizePage(page);
    if (next.pageRole === 'control' || next.parentPageUid) {
      next.isHome = 0;
    }
    return next;
  });

  const controlPages = normalized.filter((page) => page.pageRole === 'control');
  if (controlPages.length > 1) {
    throw new BadRequestException('一个项目仅支持创建一个操作页面');
  }

  if (normalized.length && !normalized.some((page) => page.isHome === 1)) {
    const fallbackHome = normalized.find((page) => page.pageRole !== 'control' && !page.parentPageUid);
    if (fallbackHome) fallbackHome.isHome = 1;
  }

  return normalized;
}

export function isDemoModeEnabled(page: CompatPage) {
  if (!page?.contentJson) {
    return false;
  }

  try {
    const content = JSON.parse(page.contentJson);
    return Boolean(content?.editCanvasConfig?.demoMode?.enabled);
  } catch {
    return false;
  }
}

export function normalizePageFolders(rawFolders: any): CompatPageFolder[] {
  if (!Array.isArray(rawFolders)) {
    return [];
  }

  const seen = new Set<string>();
  return rawFolders
    .filter((folder) => folder && folder.id && !seen.has(String(folder.id)))
    .map((folder: any, index: number) => {
      const id = String(folder.id);
      seen.add(id);
      return {
        id,
        name: String(folder.name || `文件夹${index + 1}`),
        parentId: folder.parentId ? String(folder.parentId) : null,
        order: Number.isFinite(Number(folder.order)) ? Number(folder.order) : index,
      };
    })
    .map((folder) => ({
      ...folder,
      parentId:
        folder.parentId && seen.has(folder.parentId) && folder.parentId !== folder.id
          ? folder.parentId
          : null,
    }));
}

export function normalizeFolderId(
  folderId: string | null | undefined,
  validFolderIds: Set<string>,
): string | null {
  if (!folderId) {
    return null;
  }
  return validFolderIds.has(folderId) ? folderId : null;
}
