import { HttpException, Injectable } from '@nestjs/common';
import type { cliReleaseCreateSchema } from '@w3d/contracts/schemas';
import { DataSource } from 'typeorm';
import type { z } from 'zod';
import { ProjectRelease } from '../project-releases/entities/project-release.entity';
import { ProjectReleasePage } from '../project-releases/entities/project-release-page.entity';
import { ProjectReleasesService } from '../project-releases/project-releases.service';
import type { Project } from '../projects/entities/project.entity';
import { assertRevision, locatePage, pages } from './draft-target';
import type { CliCredential } from './entities';
import { FixedDataDiagnostics, type ProjectDiagnostic } from './fixed-data-diagnostics';
import { CliOperations } from './operations';
import { embeddedSceneDocument, isEmbeddedScene, readPageDocument } from './page-document';
import { CliProjectAccess, requireCliScope } from './project-access';
import { cliError } from './protocol';
import { sceneComponents, standaloneScene } from './scene-document';

type PreviewTarget =
  | { mode: 'draft'; page?: string; expectedRevision?: number }
  | { mode: 'release'; page?: string; releaseId: string };

const releaseFields = [
  'id', 'projectId', 'versionNo', 'versionName', 'versionRemark', 'projectType', 'isCurrentPublished', 'createdAt',
] as const;

function releaseSummary(project: Project, release: ProjectRelease) {
  const { id, projectId, versionNo, versionName, versionRemark, projectType, createdAt } = release;
  const currentPublished = project.currentPublishedReleaseId
    ? project.currentPublishedReleaseId === id
    : release.isCurrentPublished === 1;
  return { id, projectId, versionNo, versionName, versionRemark, projectType, currentPublished, createdAt };
}

function previewPath(projectId: string, projectType: '2d' | '3d', params: Record<string, string>) {
  const route = projectType === '2d' ? 'chart/preview' : 'w3d-preview';
  return '/react/glrich/' + route + '/' + encodeURIComponent(projectId) + '?' + new URLSearchParams(params);
}

function previewScene(config: Record<string, unknown>) {
  const { document } = standaloneScene(config);
  if (!Object.keys(document).length) throw cliError(409, 'PREVIEW_DOCUMENT_UNAVAILABLE', '该工程还没有已保存的三维场景');
  return sceneComponents(document);
}

function assertPreviewType(projectType: string): asserts projectType is '2d' | '3d' {
  if (projectType !== '2d' && projectType !== '3d') throw cliError(409, 'PROJECT_TYPE_UNSUPPORTED', '该工程类型尚未接入预览');
}

@Injectable()
export class CliReleases {
  constructor(
    private readonly dataSource: DataSource,
    private readonly access: CliProjectAccess,
    private readonly versions: ProjectReleasesService,
    private readonly operations: CliOperations,
  ) {}

  async list(key: CliCredential, id: string, { page, limit }: { page: number; limit: number }) {
    const project = await this.manageable(key, id);
    const [records, total] = await this.dataSource.getRepository(ProjectRelease).findAndCount({
      where: { projectId: id }, order: { versionNo: 'DESC' }, select: releaseFields.slice(),
      take: limit, skip: (page - 1) * limit,
    });
    return { items: records.map((release) => releaseSummary(project, release)), page, limit, total, pages: Math.ceil(total / limit) };
  }

  async get(key: CliCredential, id: string, releaseId: string) {
    const project = await this.manageable(key, id);
    return releaseSummary(project, await this.requireRelease(id, releaseId));
  }

  async current(key: CliCredential, id: string) {
    const project = await this.manageable(key, id);
    const repository = this.dataSource.getRepository(ProjectRelease);
    const current = project.currentPublishedReleaseId
      ? await repository.findOne({ where: { projectId: id, id: project.currentPublishedReleaseId }, select: releaseFields.slice() })
      : await repository.findOne({
        where: { projectId: id, isCurrentPublished: 1 }, order: { versionNo: 'DESC' }, select: releaseFields.slice(),
      });
    if (!current) throw cliError(404, 'CURRENT_RELEASE_NOT_FOUND', '此工程还没有线上版本');
    return releaseSummary(project, current);
  }

  create(principal: CliCredential, projectId: string, input: z.infer<typeof cliReleaseCreateSchema>) {
    return this.operations.runLifecycle(principal, 'release.create', input.operationId, { projectId, ...input }, async (key, manager) => {
      const project = await this.access.require(key, projectId, 'release:create', manager, true);
      const { id: releaseId, versionNo, versionName } = await this.versions.createSnapshotInTransaction(
        manager, project, key.userId, input.remark, false, input.expectedRevision, input.name,
      );
      return {
        status: 'succeeded', action: 'release.create', operationId: input.operationId,
        projectId, draftRevision: project.draftRevision, releaseId, versionNo, versionName,
      };
    });
  }

  async preview(key: CliCredential, id: string, target: PreviewTarget) {
    if (target.mode === 'release') {
      const project = await this.manageable(key, id);
      const release = await this.requireRelease(id, target.releaseId, true);
      assertPreviewType(release.projectType);
      const pageUid = await this.releasePreviewTarget(release, target.page);
      return {
        mode: target.mode, ...releaseSummary(project, release), releaseId: release.id, ...(pageUid ? { pageUid } : {}),
        path: previewPath(id, release.projectType, { releaseId: release.id, ...(pageUid ? { pageUid } : {}) }),
      };
    }
    const project = await this.access.require(key, id);
    const { draftRevision, projectType } = project;
    if (target.expectedRevision !== undefined) assertRevision(project, target.expectedRevision);
    assertPreviewType(projectType);
    const pageUid = this.draftPreviewTarget(project, target.page);
    return {
      mode: target.mode, projectId: id, projectType, draftRevision, ...(pageUid ? { pageUid } : {}),
      path: previewPath(id, projectType, { mode: 'draft', expectedRevision: String(draftRevision), ...(pageUid ? { pageUid } : {}) }),
    };
  }

  async validate(key: CliCredential, id: string, { page, expectedRevision, releaseId, dataAccess }: {
    page?: string; expectedRevision?: number; releaseId?: string; dataAccess?: 'true';
  }) {
    const project = releaseId ? await this.manageable(key, id) : await this.access.require(key, id);
    if (expectedRevision !== undefined) assertRevision(project, expectedRevision);
    if (dataAccess) {
      requireCliScope(key, 'data:read');
      if (project.userId !== key.userId) throw cliError(403, 'CLI_SCOPE_DENIED', '只有工程所有者可以检查固定接入配置');
    }
    const release = releaseId ? await this.requireRelease(id, releaseId, true) : undefined;
    const projectType = release?.projectType ?? project.projectType;
    assertPreviewType(projectType);
    const diagnostics: ProjectDiagnostic[] = [];
    const fixed = dataAccess ? new FixedDataDiagnostics() : undefined;
    const check = (validate: () => void, target?: { pageUid?: string; componentId?: string }) => {
      try {
        validate();
      } catch (error) {
        if (!(error instanceof HttpException)) throw error;
        const details = error.getResponse() as { code: string; message: string };
        diagnostics.push({ ...target, code: details.code, message: details.message });
      }
    };
    if (projectType === '3d') {
      if (page) throw cliError(400, 'INVALID_ARGUMENT', '三维工程验证无需页面标识');
      check(() => {
        const components = previewScene((release ? release.configSnapshot : project.config) ?? {});
        fixed?.scene(components, { sceneId: 'standalone' });
      });
    } else {
      const candidates = release ? await this.dataSource.getRepository(ProjectReleasePage).find({
        where: { projectId: id, releaseId: release.id, ...(page ? { pageUid: page } : {}) },
        select: ['pageUid', 'contentJson'], order: { pageUid: 'ASC' },
      }) : page ? [locatePage(project, page)] : pages(project);
      if (release && page && !candidates.length) throw cliError(404, 'RESOURCE_NOT_FOUND', '找不到所选快照的页面');
      if (!candidates.length) diagnostics.push({ code: 'PREVIEW_PAGE_UNAVAILABLE', message: '工程还没有已保存的页面' });
      for (const { pageUid, contentJson } of candidates) {
        check(() => {
          const { document, layers } = readPageDocument(contentJson);
          for (const layer of layers) {
            const { attr, option } = layer.component;
            if (![attr, option].every((value) => value && typeof value === 'object' && !Array.isArray(value))) {
              diagnostics.push({ pageUid, componentId: layer.id, code: 'PAGE_COMPONENT_DOCUMENT_INVALID', message: '图层缺少布局属性或渲染配置' });
            }
            fixed?.page(layer.component, document.requestGlobalConfig, { pageUid, componentId: layer.id });
            if (isEmbeddedScene(layer)) check(() => {
              const components = sceneComponents(embeddedSceneDocument(layer));
              fixed?.scene(components, { pageUid, sceneId: layer.id });
            }, { pageUid, componentId: layer.id });
          }
        }, { pageUid });
      }
    }
    if (fixed) diagnostics.push(...await fixed.inspect(this.dataSource, project.userId));
    return { projectId: id, ...(release ? { releaseId: release.id } : { draftRevision: project.draftRevision }),
      valid: !diagnostics.length, diagnostics, ...(fixed ? { dataAccessChecked: true } : {}) };
  }

  private async manageable(key: CliCredential, id: string) {
    const project = await this.access.require(key, id);
    await this.versions.assertCanManageProject(project, key.userId);
    return project;
  }

  private async requireRelease(projectId: string, releaseId: string, includeScene = false) {
    const release = await this.dataSource.getRepository(ProjectRelease).findOne({
      where: { projectId, id: releaseId },
      select: includeScene ? [...releaseFields, 'configSnapshot'] : releaseFields.slice(),
    });
    if (!release) throw cliError(404, 'RESOURCE_NOT_FOUND', '找不到该工程的版本快照');
    return release;
  }

  private draftPreviewTarget(project: Project, page?: string) {
    if (project.projectType === '3d') {
      if (page) throw cliError(400, 'INVALID_ARGUMENT', '三维工程预览无需页面标识');
      previewScene(project.config ?? {});
      return;
    }
    if (page) return locatePage(project, page).pageUid;
    const candidates = pages(project);
    const selected = candidates.find((item) => Number(item.isHome) === 1) ?? candidates[0];
    if (!selected) throw cliError(409, 'PREVIEW_PAGE_UNAVAILABLE', '工程还没有已保存的页面');
    return locatePage(project, selected.pageUid).pageUid;
  }

  private async releasePreviewTarget(release: ProjectRelease, page?: string) {
    if (release.projectType === '3d') {
      if (page) throw cliError(400, 'INVALID_ARGUMENT', '三维工程预览无需页面标识');
      previewScene(release.configSnapshot ?? {});
      return;
    }
    const row = await this.dataSource.getRepository(ProjectReleasePage).findOne({
      where: { releaseId: release.id, projectId: release.projectId, ...(page ? { pageUid: page } : {}) },
      order: { isHome: 'DESC', sortOrder: 'ASC', createdAt: 'ASC', pageUid: 'ASC' }, select: ['pageUid'],
    });
    if (!row) throw cliError(page ? 404 : 409, page ? 'RESOURCE_NOT_FOUND' : 'PREVIEW_PAGE_UNAVAILABLE', '找不到所选快照的页面');
    return row.pageUid;
  }
}
