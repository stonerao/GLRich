import { BadRequestException, ForbiddenException } from '@nestjs/common';
import type { ProjectsService } from '../../../projects/projects.service';
import { rewritePageNavigationReferences, rewriteSharedComponentNavigation } from '../../../projects/navigation-references';
import type { CompatPage } from '../../../projects/page-operations';
import { Project } from '../../../projects/entities/project.entity';
import { createProjectOnce, projectFileHash } from '../../../projects/project-creation-requests';
import type { DataSource, EntityManager } from 'typeorm';
import { unzipSync } from 'fflate';
import { isUUID } from 'class-validator';
import { sharedComponents } from '../shared-components';
import type { CompatPageFolder } from './types';
import { getCollaborators, getPages, getShares, isControlPage, normalizePageFolders, normalizePageRole, normalizePagesForSave } from './document';

export class ProjectTransfer {
  constructor(
    private readonly projectsService: ProjectsService,
    private readonly dataSource: DataSource,
  ) {}

  async exportProject(userId: string, id: string): Promise<{ buffer: Buffer; fileName: string }> {
    const project = await this.projectsService.findOneAccessibleByUser(id, userId);
    if (!(await this.projectsService.canEditProject(project, userId))) {
      throw new ForbiddenException('无权导出该项目');
    }
    return this.buildProjectExport(project);
  }

  buildProjectExport(project: Pick<Project, 'id' | 'name' | 'description' | 'projectType' | 'config'>) {
    const payload = {
      version: 'v1',
      exportTime: new Date().toISOString(),
      project: {
        id: project.id,
        projectName: project.name,
        description: project.description || '',
        projectType: project.projectType || '2d',
        config: project.config || {},
      },
      pages: getPages(project),
      collaborators: getCollaborators(project),
      shares: getShares(project),
    };

    return {
      buffer: Buffer.from(JSON.stringify(payload, null, 2), 'utf8'),
      fileName: `${this.sanitizeExportFileName(project.name || 'project')}_project_${Date.now()}.json`,
    };
  }

  async importProjectFromJson(userId: string, data: any, legacyType?: string, requestId?: string): Promise<string> {
    const project = await createProjectOnce(this.dataSource, userId, requestId, 'import',
      () => ({ kind: 'json', data, legacyType: legacyType ?? null }),
      (manager) => this.createImportedProject(userId, data, legacyType, manager));
    return project.id;
  }

  async createImportedProject(
    userId: string, data: any, legacyType?: string, manager?: EntityManager, normalizePageUids = false,
  ): Promise<Project> {
    return this.createProjectFromAuthorDocument(userId, data, { legacyType, manager, normalizePageUids });
  }

  async createCopiedProject(userId: string, data: unknown, copyName: string, manager: EntityManager) {
    return this.createProjectFromAuthorDocument(userId, data, { manager, normalizePageUids: true, copyName });
  }

  private async createProjectFromAuthorDocument(
    userId: string, data: unknown,
    { legacyType, manager, normalizePageUids, copyName }: {
      legacyType?: string; manager?: EntityManager; normalizePageUids: boolean; copyName?: string;
    },
  ) {
    const normalized = this.normalizeImportPayload(data, legacyType, copyName !== undefined);
    const targetProjectId = globalThis.crypto.randomUUID();
    const projectReference = {
      sourceId: normalized.sourceProjectId || '',
      targetId: targetProjectId,
    };
    const now = new Date().toISOString();
    const homePage = normalized.pages.find((page) => !isControlPage(page) && page.isHome === 1);
    const pages = normalized.pages.map((page, index) => ({
      ...page,
      id: globalThis.crypto.randomUUID(),
      pageUid: normalizePageUids
        ? isUUID(page.pageUid) ? page.pageUid.toLowerCase() : globalThis.crypto.randomUUID()
        : page.pageUid || globalThis.crypto.randomUUID(),
      sortOrder: page.sortOrder ?? index + 1,
      isHome: page === homePage ? 1 : 0,
      pageRole: normalizePageRole(page.pageRole),
      createTime: page.createTime || now,
      updateTime: now,
      lockStatus: 0,
      lockUserId: '',
      lockUsername: '',
      lockTime: '',
      lockSessionId: '',
    }));
    if (new Set(pages.map(({ pageUid }) => pageUid)).size !== pages.length) {
      throw new BadRequestException('导入文件中的页面标识重复');
    }
    const pageReferences = normalized.pages.map((page, index) => ({
      sourceId: page.id,
      sourceUid: page.pageUid,
      sourceName: page.pageName,
      sourceIsControl: isControlPage(page),
      targetId: pages[index].id,
      targetUid: pages[index].pageUid,
    }));
    const importedPageUid = new Map(pageReferences.map((page) => [page.sourceUid, page.targetUid]));
    for (const page of pages) {
      if (page.parentPageUid) page.parentPageUid = importedPageUid.get(page.parentPageUid) ?? null;
      if (page.defaultChildPageUid) page.defaultChildPageUid = importedPageUid.get(page.defaultChildPageUid) ?? null;
      if (typeof page.contentJson === 'string') {
        page.contentJson = rewritePageNavigationReferences(
          page.contentJson,
          pageReferences,
          undefined,
          projectReference,
        );
      }
    }

    const config = {
      ...(normalized.config || {}),
      ...(normalized.config?.sharedComponents ? { sharedComponents: rewriteSharedComponentNavigation(normalized.config.sharedComponents, pageReferences, undefined, projectReference) } : {}),
      pageFolders: normalized.pageFolders || [],
      pages: normalizePagesForSave(pages),
      collaborators: [],
      shares: [],
      status: 0,
      createTime: now,
      updateTime: now,
    };

    return this.projectsService.create(
      userId,
      {
        name: copyName ?? this.buildImportedProjectName(normalized.projectName),
        description: normalized.description || '',
        projectType: normalized.projectType,
        config,
        draftUpdatedAt: new Date(),
      },
      targetProjectId,
      manager,
    );
  }

  async importProjectFromZipFile(userId: string, file: Express.Multer.File, legacyType?: string, requestId?: string): Promise<string> {
    if (!file) {
      throw new BadRequestException('请上传文件');
    }

    const project = await createProjectOnce(this.dataSource, userId, requestId, 'import',
      () => ({ kind: 'file', digest: projectFileHash(file.buffer), legacyType: legacyType ?? null }),
      (manager) => this.createImportedProject(userId, this.parseImportFile(file.buffer), legacyType, manager));
    return project.id;
  }

  private parseImportFile(buffer: Buffer): any {
    if (this.isZipBuffer(buffer)) {
      return this.parseImportZip(buffer);
    }

    try {
      return JSON.parse(buffer.toString('utf8'));
    } catch {
      throw new BadRequestException('导入文件格式不正确，当前仅支持由本系统导出的项目文件');
    }
  }

  private parseImportZip(buffer: Buffer): any {
    let files: Record<string, Uint8Array>;
    try {
      files = unzipSync(new Uint8Array(buffer));
    } catch {
      throw new BadRequestException('导入文件格式不正确，当前仅支持由本系统导出的项目文件');
    }

    if (files['project-data.json'] && files['index.html']) {
      throw new BadRequestException('项目打包文件不能作为项目文件导入，请使用“导出项目”生成的项目文件');
    }

    const importFilePath = [
      'project.json',
      'project-export.json',
      'data/project.json',
    ].find((filePath) => files[filePath]);

    if (!importFilePath) {
      throw new BadRequestException('导入文件格式不正确，当前仅支持由本系统导出的项目文件');
    }

    try {
      return JSON.parse(Buffer.from(files[importFilePath]).toString('utf8'));
    } catch {
      throw new BadRequestException('导入文件格式不正确，当前仅支持由本系统导出的项目文件');
    }
  }

  private isZipBuffer(buffer: Buffer) {
    return buffer.length >= 4 && buffer[0] === 0x50 && buffer[1] === 0x4b;
  }

  private sanitizeExportFileName(value: string) {
    return String(value || 'project')
      .replace(/[\\/:*?"<>|]/g, '_')
      .replace(/\s+/g, '_')
      .slice(0, 80) || 'project';
  }

  private normalizeImportPayload(data: any, legacyType?: string, allowEmptyPages = false): {
    sourceProjectId?: string;
    projectName: string;
    description?: string;
    projectType: '2d' | '3d';
    config?: Record<string, any>;
    pages: CompatPage[];
    pageFolders?: CompatPageFolder[];
  } {
    if (!data || typeof data !== 'object') {
      throw new BadRequestException('导入数据不能为空');
    }

    const rawProject = (data.project || data) as Record<string, any>;
    const rawConfig = (rawProject.config || data.config || {}) as Record<string, any>;
    const explicitType = rawProject.projectType ?? data.projectType;
    if (explicitType != null && explicitType !== '' && explicitType !== '2d' && explicitType !== '3d') {
      throw new BadRequestException('导入项目类型不受支持');
    }
    if (legacyType && legacyType !== '2d' && legacyType !== '3d') {
      throw new BadRequestException('旧项目类型不受支持');
    }
    const standaloneScene = rawConfig.w3dProjectData;
    const hasSceneData = standaloneScene && typeof standaloneScene === 'object' && !Array.isArray(standaloneScene)
      && ['scene', 'components', 'variables', 'alarmRules'].some((key) => Object.hasOwn(standaloneScene, key));
    const projectType = explicitType === '3d' || (!explicitType && (legacyType === '3d' || (!legacyType && hasSceneData))) ? '3d' : '2d';
    const rawPages = Array.isArray(data.pages)
      ? data.pages
      : Array.isArray(rawConfig.pages)
        ? rawConfig.pages
        : [];
    const pageFolders = normalizePageFolders(
      Array.isArray(data.pageFolders)
        ? data.pageFolders
        : Array.isArray(rawConfig.pageFolders)
          ? rawConfig.pageFolders
          : [],
    );

    if (!allowEmptyPages && !rawPages.length && projectType === '2d') {
      throw new BadRequestException('导入项目至少需要一个页面');
    }

    const pages = rawPages.map((item: any, index: number) => ({
      id: item.id || globalThis.crypto.randomUUID(),
      pageUid: item.pageUid || globalThis.crypto.randomUUID(),
      pageName: item.pageName || `页面${index + 1}`,
      pageCode: item.pageCode || '',
      description: item.description || '',
      width: Number(item.width || 1920),
      height: Number(item.height || 1080),
      backgroundColor: item.backgroundColor || '#00000000',
      backgroundImage: item.backgroundImage || '',
      folderId: item.folderId || null,
      sortOrder: Number(item.sortOrder || index + 1),
      isHome: Number(item.isHome ?? 0),
      pageRole: normalizePageRole(item.pageRole),
      parentPageUid: typeof item.parentPageUid === 'string' ? item.parentPageUid : null,
      defaultChildPageUid: typeof item.defaultChildPageUid === 'string' ? item.defaultChildPageUid : null,
      status: Number(item.status || 0),
      contentJson: item.contentJson || '',
      lockStatus: 0,
      createTime: item.createTime || new Date().toISOString(),
      updateTime: item.updateTime || new Date().toISOString(),
    })) as CompatPage[];
    const ids = new Set<string>(), uids = new Set<string>();
    for (const page of pages) {
      if (typeof page.id !== 'string' || !page.id.trim() || typeof page.pageUid !== 'string' || !page.pageUid.trim() || page.pageUid.length > 64) {
        throw new BadRequestException('导入文件中的页面标识无效');
      }
      if (ids.has(page.id) || uids.has(page.pageUid)) {
        throw new BadRequestException('导入文件中的页面标识重复');
      }
      ids.add(page.id);
      uids.add(page.pageUid);
    }
    for (const page of pages) {
      if (page.parentPageUid) {
        const parent = pages.find((item) => item.pageUid === page.parentPageUid);
        if (!parent || parent.parentPageUid || isControlPage(parent) || isControlPage(page)) {
          throw new BadRequestException('导入文件中的子路由父页面无效');
        }
      }
      if (page.defaultChildPageUid && !pages.some((item) => item.pageUid === page.defaultChildPageUid && item.parentPageUid === page.pageUid)) {
        throw new BadRequestException('导入文件中的默认子路由无效');
      }
    }

    return {
      sourceProjectId:
        typeof rawProject.id === 'string' && rawProject.id.trim()
          ? rawProject.id
          : undefined,
      projectName: String(rawProject.projectName || rawProject.name || '导入项目'),
      description: String(rawProject.description || ''),
      projectType,
      config: rawConfig,
      pages,
      pageFolders,
    };
  }

  private buildImportedProjectName(baseName: string) {
    const suffix = '_导入';
    if (!baseName) {
      return `导入项目${suffix}`;
    }
    return baseName.endsWith(suffix) ? baseName : `${baseName}${suffix}`;
  }
}
