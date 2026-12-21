import { Injectable } from '@nestjs/common';
import type {
  cliDraftCommitSchema, cliDraftPlanSchema, cliPageCreateSchema, cliProjectCreateSchema, cliProjectUpdateSchema,
} from '@w3d/contracts/schemas';
import { randomUUID } from 'node:crypto';
import { DataSource, type EntityManager } from 'typeorm';
import type { z } from 'zod';
import { ApiCompatProjectService } from '../api-compat/services/api-compat-project.service';
import { stableId } from '../project-templates/builtin/materialize';
import type { ProjectTemplate } from '../project-templates/entities/project-template.entity';
import { ProjectTemplatesService } from '../project-templates/project-templates.service';
import { Project } from '../projects/entities/project.entity';
import { ProjectsService } from '../projects/projects.service';
import { CliAssets, fixedResourceKey, type BoundModel, type BoundResource, type BoundSceneBackground, type PageMediaType } from './assets';
import { CliLibrary, isLibraryInsert, type LibraryBindings } from './library';
import type { DataAccess } from '../data-access/entities/data-access.entity';
import { DataAccessAnalysisService } from '../data-access/analysis/service';
import { CliDataAccess, type DataAccessBindings } from './data-access';
import { CliDataModels } from './data-models';
import type { DataModel } from '../data-model/entities/model';
import { CliCredentials } from './credentials';
import { approvalStatus } from './approvals';
import { isExportReceipt } from './exports';
import { approvalProjectScope, isCompletedProjectDelete } from './approval-effects';
import { paginate, type Pagination } from './pagination';
import { assertRevision, draftEditorSession, isPageLocked, locatePage, pages } from './draft-target';
import { editorHash, editorPending, editorStatus, type EditorIdentity } from './editor-draft';
import { CliRollout } from './rollout';
import { CliCredential, CliDraftPlan, CliOperation, type CliDraftReceipt, type CliEditorPending } from './entities';
import { CliOperations, isDataWriteReceipt, isLibraryWriteReceipt } from './operations';
import { requirePageFolder } from './page-management';
import {
  applyPageChanges, embeddedScene, embeddedSceneDocument, isEmbeddedScene, layerSummary,
  indexedPage, planPageChanges, readPageDocument, summarizePageChanges,
} from './page-document';
import { inspectPageLayout, layoutDocument } from './page-structure';
import { containerLayoutSummary, inspectAutoLayoutBounds } from './page-container';
import { listPageVariables } from './page-variables';
import { listPageBlocks } from './page-blocks';
import { pageBackgroundMedia, pageMediaReferences, type PageMediaBindings } from './page-media';
import { pageCanvasSettings } from './page-canvas';
import { pageResolutionSettings } from './page-resolutions';
import { componentResolutionOverride } from './page-responsive';
import { inspectPageEvents } from './page-events';
import { CliProjectAccess, requireCliProjectScope, requireCliScope } from './project-access';
import { cliError } from './protocol';
import { CliResourceUploads, isResourceUpload } from './resource-uploads';
import { isStoredRuntimeReceipt, runtimeStatus, storedRuntimeReceiptScope } from './runtime-session';
import { appendCliProjectWrite } from './project-events';
import {
  applySceneChange, createScenePlanner, modelReferenceKey, sceneComponents, sceneComponentSummary, sceneRemovals,
  standaloneScene, type ModelBindings,
} from './scene-document';
import { listSceneVariables } from './scene-variables';
import { inspectSceneEvents } from './scene-events';
import { readSceneCameras } from './scene-camera';
import { sceneLabelRows, sceneLabelSummary } from './scene-labels';
import { readSceneSettings, type SceneBackgroundBindings } from './scene-settings';
import { assertSceneRemovalReferences } from './scene-references';

type DraftInput = z.infer<typeof cliDraftPlanSchema>;
type ProjectUpdate = z.infer<typeof cliProjectUpdateSchema>;
type PageCreation = z.infer<typeof cliPageCreateSchema>;
const standaloneId = 'standalone';

function isPageDraft(input: DraftInput): input is Extract<DraftInput, { target: { kind: 'page' } }> {
  return input.target.kind === 'page';
}

function standaloneProjectScene(project: Project) {
  if (project.projectType !== '3d') throw cliError(409, 'PROJECT_TYPE_UNSUPPORTED', '该命令需要三维工程');
  return standaloneScene(project.config ?? {});
}

function standaloneSummary(project: Project) {
  return { id: standaloneId, kind: 'standalone', name: project.name, readOnly: false };
}

function projectSummary(project: Project) {
  const { id, name, projectType, draftRevision } = project;
  return { id, name, projectType, draftRevision };
}

function pageSummary(page: ReturnType<typeof locatePage>) {
  const { pageUid, pageName, width, height, isHome, pageRole, folderId, sortOrder } = page;
  return {
    pageUid, name: pageName ?? '', width, height, pageRole: pageRole ?? 'display',
    isHome: Number(isHome) === 1, locked: isPageLocked(page), folderId: folderId ?? null, sortOrder: sortOrder ?? 0,
    parentPageUid: page.parentPageUid ?? null, defaultChildPageUid: page.defaultChildPageUid ?? null,
  };
}

function templateSummary(template: ProjectTemplate) {
  const { id, templateName, templateDesc, projectType, releaseId, source, category } = template;
  return { id, name: templateName, description: templateDesc, projectType, releaseId, source, category };
}

@Injectable()
export class CliProjects {
  constructor(
    private readonly dataSource: DataSource,
    private readonly projects: ProjectsService,
    private readonly compat: ApiCompatProjectService,
    private readonly credentials: CliCredentials,
    private readonly templates: ProjectTemplatesService,
    private readonly access: CliProjectAccess,
    private readonly assets: CliAssets,
    private readonly library: CliLibrary,
    private readonly dataModels: CliDataModels,
    private readonly dataAccess: CliDataAccess,
    private readonly operations: CliOperations,
    private readonly resourceUploads: CliResourceUploads,
    private readonly analysis: DataAccessAnalysisService,
    private readonly rollout: CliRollout,
  ) {}

  async list(key: CliCredential, pagination: Pagination) {
    const visible = await this.projects.findVisibleSummariesByUser(key.userId);
    return paginate(visible.map(projectSummary), pagination, (item) => item.id);
  }

  async get(key: CliCredential, id: string) {
    const project = await this.project(key, id);
    return { ...projectSummary(project), description: project.description };
  }

  async listTemplates(key: CliCredential, query: {
    pageNum: number; pageSize: number; keyword?: string; projectType?: '2d' | '3d';
  }) {
    const { records, total, current, size, pages } = await this.templates.list(key.userId, query);
    return { items: records.map(templateSummary), total, page: current, limit: size, pages };
  }

  async getTemplate(key: CliCredential, id: string) {
    return templateSummary(await this.templates.availableTemplate(key.userId, id));
  }

  createProject(principal: CliCredential, input: z.infer<typeof cliProjectCreateSchema>) {
    return this.operations.runLifecycle(principal, 'project.create', input.operationId, input, async (key, manager) => {
      let projectId: string;
      let createdSceneProjectIds: string[] = [];
      if (input.source === 'template') {
        const created = await this.templates.createProject(key.userId, {
          templateId: input.templateId,
          expectedReleaseId: input.expectedReleaseId,
          projectName: input.projectName,
          description: input.description,
          sceneStrategy: input.sceneStrategy,
          dataMode: input.dataMode,
          clientRequestId: stableId(`cli:${key.familyId}:${input.operationId}`),
        }, manager);
        projectId = created.projectId;
        createdSceneProjectIds = created.sceneProjects.map(({ projectId }: { projectId: string }) => projectId);
      } else {
        const created = await this.compat.createProject(key.userId, {
          projectName: input.projectName,
          description: input.description,
          projectType: input.projectType,
          createDefaultPage: input.projectType === '2d',
        }, undefined, manager);
        projectId = created.id;
      }
      const project = await manager.getRepository(Project).findOneByOrFail({ id: projectId, userId: key.userId });
      const home = pages(project).find((page) => Number(page.isHome) === 1);
      return {
        status: 'succeeded', action: 'project.create', operationId: input.operationId,
        projectId, projectType: project.projectType, draftRevision: project.draftRevision,
        ...(home ? { pageUid: home.pageUid } : {}),
        ...(createdSceneProjectIds.length > 0 ? { createdSceneProjectIds } : {}),
      };
    });
  }

  async previewProjectUpdate(key: CliCredential, projectId: string, input: ProjectUpdate) {
    const project = await this.project(key, projectId, true);
    this.assertProjectUpdate(project, key, input.expectedRevision);
    return {
      before: { name: project.name, description: project.description },
      after: { name: input.projectName ?? project.name, description: input.description ?? project.description },
    };
  }

  updateProject(principal: CliCredential, projectId: string, input: ProjectUpdate) {
    const { operationId, expectedRevision, projectName, description } = input;
    return this.operations.runLifecycle(principal, 'project.update', operationId, { projectId, ...input }, async (key, manager) => {
      const project = await this.project(key, projectId, true, manager, true);
      this.assertProjectUpdate(project, key, expectedRevision);
      const now = new Date();
      const updated = await this.projects.updateInTransaction(manager, project, key.userId, {
        name: projectName, description, config: { ...project.config, updateTime: now.toISOString() }, draftUpdatedAt: now,
      }, expectedRevision);
      return {
        status: 'succeeded', action: 'project.update', operationId, projectId,
        previousRevision: expectedRevision, draftRevision: updated.draftRevision, name: updated.name, description: updated.description,
      };
    });
  }

  private assertProjectUpdate(project: Project, key: CliCredential, expectedRevision: number) {
    if (project.userId !== key.userId) throw cliError(403, 'CLI_SCOPE_DENIED', '只有工程所有者可以修改工程信息');
    assertRevision(project, expectedRevision);
  }

  async listPages(key: CliCredential, id: string, pagination: Pagination) {
    const project = await this.project(key, id);
    const result = paginate(pages(project).map(pageSummary), pagination, (item) => item.pageUid);
    return { draftRevision: project.draftRevision, ...result };
  }

  async listSharedComponents(key: CliCredential, projectId: string) {
    await this.project(key, projectId);
    return this.compat.listSharedComponents(projectId, key.userId);
  }

  applySharedComponent(principal: CliCredential, projectId: string, input: { operationId: string; expectedRevision: number; change: unknown }) {
    return this.operations.runLifecycle(principal, 'shared-component.apply', input.operationId, { projectId, ...input }, async (key, manager) => {
      await this.project(key, projectId, true, manager, true);
      const result = await this.compat.applySharedComponent(projectId, key.userId, input.expectedRevision, input.change, undefined, manager);
      return {
        status: 'succeeded', action: 'shared-component.apply', operationId: input.operationId, projectId,
        componentId: result.componentId, pageUids: result.pageUids, draftRevision: result.draftRevision, previousRevision: input.expectedRevision,
      };
    });
  }

  async inspectPage(key: CliCredential, id: string, uid: string, pagination: Pagination, resolution?: string, includeLayout = false) {
    const project = await this.project(key, id);
    const page = locatePage(project, uid);
    const source = readPageDocument(page.contentJson);
    const tools = await import('@w3d/screen-core/author-layers');
    const { view, resolutions, canvas, profile } = inspectPageLayout(source.document, { width: page.width, height: page.height }, tools, resolution ?? null);
    const { layers } = resolution === undefined ? source : indexedPage(view);
    const bounds = includeLayout ? inspectAutoLayoutBounds(layoutDocument(view, canvas), tools) : undefined;
    const components = paginate(
      layers.map(layer => {
        const containerLayout = containerLayoutSummary(layer);
        const layoutBounds = bounds?.get(layer.id);
        return {
          ...layerSummary(layer), ...(profile ? { resolutionOverride: componentResolutionOverride(profile, layer.id) } : {}),
          ...(containerLayout ? { containerLayout } : {}), ...(layoutBounds ? { layoutBounds } : {}),
          ...(layer.component.layoutItem ? { layoutItem: layer.component.layoutItem } : {}),
        };
      }),
      pagination,
      (item) => item.id,
    );
    return {
      ...pageSummary(page), projectId: id, draftRevision: project.draftRevision,
      description: page.description ?? '', pageCode: page.pageCode ?? '', canvas, resolutions, components,
      backgroundMedia: pageBackgroundMedia(source.document), canvasSettings: pageCanvasSettings(source.document),
      resolutionSettings: pageResolutionSettings(source.document, { width: page.width, height: page.height }, tools),
    };
  }

  async listVariables(key: CliCredential, id: string, uid: string, pagination: Pagination, includeValues: boolean) {
    const project = await this.project(key, id);
    const page = locatePage(project, uid);
    const { document } = readPageDocument(page.contentJson);
    const { variables, canvasBindings } = listPageVariables(document, includeValues);
    return { projectId: id, pageUid: page.pageUid, draftRevision: project.draftRevision, canvasBindings, ...paginate(variables, pagination, item => item.id) };
  }

  async listBlocks(key: CliCredential, id: string, uid: string, pagination: Pagination) {
    const project = await this.project(key, id);
    const page = locatePage(project, uid);
    const { layers } = readPageDocument(page.contentJson);
    return { projectId: id, pageUid: page.pageUid, draftRevision: project.draftRevision,
      pageLocked: isPageLocked(page), ...paginate(listPageBlocks(layers), pagination, item => item.id) };
  }

  async listEvents(key: CliCredential, id: string, uid: string, componentId: string) {
    const project = await this.project(key, id);
    const page = locatePage(project, uid);
    const { layers } = readPageDocument(page.contentJson);
    const layer = layers.find(item => item.id === componentId);
    if (!layer) throw cliError(404, 'RESOURCE_NOT_FOUND', '页面内找不到目标组件');
    const tools = await import('@w3d/screen-core/blueprint');
    return {
      projectId: id, pageUid: page.pageUid, draftRevision: project.draftRevision,
      componentId, locked: layer.locked, ...inspectPageEvents(layer.component, tools),
    };
  }

  async listScenes(key: CliCredential, id: string, uid: string | undefined, pagination: Pagination) {
    const project = await this.project(key, id);
    if (uid === undefined) {
      standaloneProjectScene(project);
      return {
        projectId: id, draftRevision: project.draftRevision,
        ...paginate([standaloneSummary(project)], pagination, (scene) => scene.id),
      };
    }
    const page = locatePage(project, uid);
    const { layers } = readPageDocument(page.contentJson);
    const scenes = layers.filter(isEmbeddedScene).map((layer) => {
      const scene = embeddedScene(layer);
      return { ...scene, readOnly: scene.readOnly || isPageLocked(page) };
    });
    return {
      projectId: id, pageUid: uid, draftRevision: project.draftRevision,
      ...paginate(scenes, pagination, (scene) => scene.id),
    };
  }

  private sceneTarget(project: Project, uid: string | undefined, sceneId: string) {
    if (uid === undefined) {
      if (sceneId !== standaloneId) throw cliError(400, 'INVALID_ARGUMENT', '查询内嵌场景需要页面标识');
      const { document } = standaloneProjectScene(project);
      return { summary: standaloneSummary(project), document, parentVariables: undefined };
    }
    const page = locatePage(project, uid);
    const { layers, document } = readPageDocument(page.contentJson);
    const layer = layers.find((item) => item.id === sceneId && isEmbeddedScene(item));
    if (!layer) throw cliError(404, 'RESOURCE_NOT_FOUND', '页面内找不到目标三维图层');
    const scene = embeddedScene(layer);
    return {
      summary: { ...scene, pageUid: uid, readOnly: scene.readOnly || isPageLocked(page) },
      document: embeddedSceneDocument(layer),
      parentVariables: (document.editCanvasConfig as Record<string, unknown> | undefined)?.variables,
    };
  }

  async inspectScene(key: CliCredential, id: string, uid: string | undefined, sceneId: string, pagination: Pagination) {
    const project = await this.project(key, id);
    const { summary, document } = this.sceneTarget(project, uid, sceneId);
    const components = paginate(sceneComponents(document).map(sceneComponentSummary), pagination, component => component.id);
    return { ...summary, projectId: id, draftRevision: project.draftRevision, components };
  }

  async listSceneVariables(key: CliCredential, id: string, uid: string | undefined, sceneId: string, pagination: Pagination, includeValues: boolean) {
    const project = await this.project(key, id);
    const { summary, document, parentVariables } = this.sceneTarget(project, uid, sceneId);
    return {
      ...summary, projectId: id, sceneId, draftRevision: project.draftRevision,
      ...paginate(listSceneVariables(document, parentVariables, includeValues), pagination, item => item.scope + '/' + item.name + '/' + item.id),
    };
  }

  async listSceneEvents(key: CliCredential, id: string, uid: string | undefined, sceneId: string, componentId: string) {
    const project = await this.project(key, id);
    const { summary, document } = this.sceneTarget(project, uid, sceneId);
    const component = sceneComponents(document).find(item => item.id === componentId);
    if (!component) throw cliError(404, 'RESOURCE_NOT_FOUND', '场景内找不到目标组件');
    return {
      ...summary, projectId: id, sceneId, componentId, draftRevision: project.draftRevision,
      locked: component.locked === true, ...inspectSceneEvents(component),
    };
  }

  async inspectSceneCamera(key: CliCredential, id: string, uid: string | undefined, sceneId: string, pagination: Pagination) {
    const project = await this.project(key, id);
    const { summary, document } = this.sceneTarget(project, uid, sceneId);
    const { views, ...camera } = readSceneCameras(document);
    return {
      ...summary, projectId: id, sceneId, draftRevision: project.draftRevision, ...camera,
      views: paginate(views, pagination, item => String(item.index).padStart(12, '0')),
    };
  }

  async listSceneLabels(key: CliCredential, id: string, uid: string | undefined, sceneId: string, componentId: string, pagination: Pagination) {
    const project = await this.project(key, id);
    const { summary, document } = this.sceneTarget(project, uid, sceneId);
    const component = sceneComponents(document).find(item => item.id === componentId);
    if (!component) throw cliError(404, 'RESOURCE_NOT_FOUND', '场景内找不到目标组件');
    if (component.type !== 'Label3D') throw cliError(422, 'COMPONENT_TYPE_UNAVAILABLE', '此操作需要三维标签组件');
    const labels = sceneLabelRows(component.config).map(sceneLabelSummary);
    return {
      ...summary, projectId: id, sceneId, componentId, draftRevision: project.draftRevision, locked: component.locked === true,
      ...paginate(labels, pagination, item => String(item.index).padStart(12, '0')),
    };
  }

  async inspectSceneSettings(key: CliCredential, id: string, uid: string | undefined, sceneId: string) {
    const project = await this.project(key, id);
    const { summary, document } = this.sceneTarget(project, uid, sceneId);
    return { ...summary, projectId: id, sceneId, draftRevision: project.draftRevision, settings: readSceneSettings(document) };
  }

  async previewPageCreation(key: CliCredential, projectId: string, input: PageCreation) {
    const project = await this.project(key, projectId, true);
    this.assertPageCreation(project, input);
    this.compat.assertPageRoleAvailable(pages(project), input.pageRole);
    const { pageName, description, width, height, folderId, pageRole } = input;
    return { before: null, after: { pageName, description, width, height, folderId: folderId ?? null, pageRole } };
  }

  createPage(principal: CliCredential, projectId: string, input: PageCreation) {
    return this.operations.runLifecycle(principal, 'page.create', input.operationId, { projectId, ...input }, async (key, manager) => {
      const project = await this.project(key, projectId, true, manager, true);
      this.assertPageCreation(project, input);
      const { pageUid, draftRevision } = await this.compat.createPage(key.userId, { ...input, projectId }, manager);
      return {
        status: 'succeeded', action: 'page.create', operationId: input.operationId,
        projectId, pageUid, previousRevision: input.expectedRevision, draftRevision,
      };
    });
  }

  private assertPageCreation(project: Project, input: PageCreation) {
    if (project.projectType !== '2d') throw cliError(409, 'PROJECT_TYPE_UNSUPPORTED', '该命令需要二维工程');
    assertRevision(project, input.expectedRevision);
    requirePageFolder(this.compat.getPageFolders(project), input.folderId);
  }

  async plan(key: CliCredential, input: DraftInput) {
    const { projectId } = input.target;
    const project = await this.project(key, projectId, true);
    const baseRevision = input.expectedRevision ?? project.draftRevision;
    assertRevision(project, baseRevision);
    const pageUid = 'pageUid' in input.target ? input.target.pageUid : null;
    if (pageUid !== null) draftEditorSession(locatePage(project, pageUid), key.userId);
    const target = pageUid === null ? { projectId, sceneId: standaloneId } : { projectId, pageUid };
    const models = new Map<string, BoundModel>();
    const dataModels = new Map<string, DataModel>();
    const accesses = new Map<string, DataAccess>();
    const accessRevisions = new Map<string, string>();
    const backgrounds = new Map<string, BoundSceneBackground>();
    const media = new Map<string, BoundResource<PageMediaType>>();
    for (const operation of input.operations) {
      if (operation.op === 'page.media.bind') {
        requireCliScope(key, 'asset:read');
        for (const { type, reference } of pageMediaReferences(operation.binding)) {
          const id = fixedResourceKey(type, reference);
          if (!media.has(id)) media.set(id, await this.assets.resolvePageMedia(key, projectId, type, reference, this.dataSource.manager));
        }
      }
      if (operation.op === 'scene.settings.update') {
        const { background } = operation.patch;
        if (background && 'resource' in background) {
          const { type, resource } = background;
          const id = fixedResourceKey(type, resource);
          if (!backgrounds.has(id)) {
            backgrounds.set(id, await this.assets.resolveSceneBackground(key, projectId, type, resource, this.dataSource.manager));
          }
        }
      }
      if (operation.op === 'page.component.bind-model') {
        const { id, version } = operation.dataModel;
        const prior = dataModels.get(id);
        if (prior && prior.version !== version) {
          throw cliError(400, 'INVALID_ARGUMENT', '同一数据模型在计划中只能使用一个版本');
        }
        if (!prior) dataModels.set(id, await this.dataModels.forBinding(key, id, version));
      }
      if ((operation.op === 'scene.component.bind-data-access' || operation.op === 'page.component.bind-data-access' ||
          operation.op === 'page.component.configure-table-query' || operation.op === 'page.component.configure-chart-query') && operation.dataAccess) {
        const { id, revision } = operation.dataAccess;
        const previous = accessRevisions.get(id);
        if (previous && previous !== revision) {
          throw cliError(400, 'INVALID_ARGUMENT', '同一数据接入在计划中只能使用一个版本');
        }
        if (!previous) {
          accesses.set(id, await this.dataAccess.forBinding(key, project.userId, operation.dataAccess));
          accessRevisions.set(id, revision);
        }
      }
      if (!('model' in operation)) continue;
      const id = modelReferenceKey(operation.model);
      if (!models.has(id)) {
        models.set(id, await this.assets.resolveModel(key, projectId, operation.model, this.dataSource.manager));
      }
    }
    const library = await this.library.prepare(key, input.operations.filter(isLibraryInsert));
    const changes = await this.planChanges(project, input, models, dataModels, accesses, library, backgrounds, media);
    if (changes.length === 0) return { status: 'no_change', ...target, baseRevision, changes };
    const planId = randomUUID();
    const expiresAt = new Date(Date.now() + 15 * 60_000);
    await this.dataSource.getRepository(CliDraftPlan).insert({
      id: planId, keyId: key.id, projectId, pageUid, baseRevision, changes, expiresAt,
    });
    return {
      status: 'planned', planId, ...target, baseRevision,
      changes: summarizePageChanges(changes), expiresAt,
    };
  }

  async commit(principal: CliCredential, input: z.infer<typeof cliDraftCommitSchema>) {
    const receipt = await this.commitDraft(principal, input);
    if (!editorPending(receipt)) return receipt;
    // 等候画布时不持有数据库事务。慢速或后台标签页可通过原操作 ID 继续查询。
    const deadline = Date.now() + 8000;
    let result: CliOperation['receipt'] = receipt;
    while (Date.now() < deadline && (editorPending(result) && result.status === 'running' || 'editorSynced' in result && result.editorSynced === false)) {
      await new Promise(resolve => setTimeout(resolve, 350));
      const row = await this.dataSource.getRepository(CliOperation).findOneByOrFail({ familyId: principal.familyId, operationId: input.operationId });
      result = editorPending(row.receipt) ? editorStatus(row.receipt) : row.receipt;
    }
    if (editorPending(result) && result.error) throw cliError(409, result.error.code, result.error.message, { operationId: result.operationId });
    return result;
  }

  commitDraft(principal: Pick<CliCredential, 'id'>, { planId, operationId }: z.infer<typeof cliDraftCommitSchema>, editor?: EditorIdentity) {
    return this.dataSource.transaction('READ COMMITTED', async (manager) => {
      const key = await this.credentials.lockActive(principal, manager);
      const operations = manager.getRepository(CliOperation);
      const previous = await operations.findOneBy({ familyId: key.familyId, operationId });
      if (previous) {
        if (previous.planId !== planId || 'approvalId' in previous.receipt || !('projectId' in previous.receipt)) {
          throw cliError(409, 'OPERATION_ID_REUSED', '操作 ID 已用于其他计划');
        }
        await this.project(key, previous.receipt.projectId, true, manager);
        if (!editor || !editorPending(previous.receipt)) return editorPending(previous.receipt) ? editorStatus(previous.receipt) : previous.receipt;
        if (previous.requestHash !== editorHash(editor) || key.userId !== editor.userId) throw cliError(409, 'PAGE_LOCK_CONFLICT', '画布会话已变化');
        const status = editorStatus(previous.receipt);
        if (status.status !== 'running') return status;
      }

      const plan = await manager.getRepository(CliDraftPlan).findOneBy({ id: planId, keyId: key.id });
      if (!plan) throw cliError(404, 'RESOURCE_NOT_FOUND', '找不到当前凭据的计划');
      if (plan.expiresAt.getTime() <= Date.now()) throw cliError(410, 'PLAN_EXPIRED', '计划过期，请重新预检');
      if (!previous && await operations.existsBy({ planId })) throw cliError(409, 'PLAN_ALREADY_USED', '计划已执行，请查询原操作回执');

      const project = await this.project(key, plan.projectId, true, manager, true);
      assertRevision(project, plan.baseRevision);
      const sessionId = plan.pageUid === null ? undefined : draftEditorSession(locatePage(project, plan.pageUid), key.userId);
      if (editor) {
        this.rollout.assertWrites();
        if (!previous || sessionId !== editor.sessionId || project.id !== editor.projectId || plan.pageUid !== editor.pageUid) {
          throw cliError(409, 'PAGE_LOCK_CONFLICT', '计划所属的画布会话已变化');
        }
      } else if (sessionId && plan.pageUid) {
        const pending: CliEditorPending = { status: 'running', action: 'draft.editor', operationId, projectId: project.id, pageUid: plan.pageUid,
          baseRevision: plan.baseRevision, draftCommitted: false, expiresAt: new Date(Math.min(plan.expiresAt.getTime(), Date.now() + 60000)).toISOString() };
        await operations.insert({ familyId: key.familyId, keyId: key.id, operationId, planId, receipt: pending,
          requestHash: editorHash({ userId: key.userId, projectId: project.id, pageUid: plan.pageUid, sessionId }) });
        return pending;
      }
      await this.assertDraftDependencies(key, project, plan, manager);
      await this.library.verify(key, plan.changes.flatMap((change) =>
        'kind' in change && change.kind === 'add' && change.library ? [change.library] : []), manager);
      for (const change of plan.changes) {
        if ('kind' in change && change.kind === 'data-binding') {
          const { modelId, modelVersion } = change.next;
          await this.dataModels.forBinding(key, modelId, modelVersion, manager);
        }
      }
      const draftRevision = await this.saveDraftChanges(project, key.userId, plan, manager, editor?.sessionId);
      const removedLayers = new Set(plan.changes.flatMap(change => 'kind' in change && change.kind === 'structure'
        ? change.differences.filter(layer => layer.next === null).map(layer => layer.id) : []));
      const addedComponents = plan.changes.flatMap<NonNullable<CliDraftReceipt['addedComponents']>[number]>((change) => {
        if (!('kind' in change)) return [];
        if (change.kind === 'structure' && change.copy && change.step.operation === 'page.component.copy') {
          const { ref } = change.step;
          const sources = new Map(change.copy.mappings.map(({ sourceId, id }) => [id, sourceId]));
          return change.copy.roots.filter(({ id }) => !removedLayers.has(id)).map(({ id, key, chartConfig }) => ({
            id, type: chartConfig?.key || key || '', copiedFrom: sources.get(id), ...(id === change.id && ref ? { ref } : {}),
          }));
        }
        if (removedLayers.has(change.id)) return [];
        if (change.kind === 'structure' && change.step.operation === 'page.component.group') {
          const { groupId: id, container, ref } = change.step;
          return [{ id, type: container ? 'Container' : 'group', ...(ref === undefined ? {} : { ref }) }];
        }
        if (change.kind !== 'add') return [];
        const { id, type, ref, library } = change;
        return [{
          id, type, ...(ref === undefined ? {} : { ref }),
          ...(library ? { library: { id: library.id, kind: library.kind, version: library.version } } : {}),
        }];
      });
      const removedComponentIds = [...new Set(plan.changes.flatMap(change => 'kind' in change && change.kind === 'structure' &&
        change.step.operation === 'page.component.remove' ? change.differences.flatMap(({ id, next }) => next === null ? [id] : []) : []))];
      const sceneComponentsChanged = plan.changes.flatMap((change) => {
        if (!('kind' in change) || change.kind !== 'scene' || removedLayers.has(change.id)) return [];
        return change.differences.map(item => ({ ...item, sceneId: change.id }));
      });
      const sceneKey = ({ sceneId, id }: { sceneId: string; id: string }) => JSON.stringify([sceneId, id]);
      const sceneAdded = sceneComponentsChanged.filter(({ previous }) => !previous);
      const sceneRemoved = sceneComponentsChanged.filter(({ next }) => next === null);
      const sceneAddedIds = new Set(sceneAdded.map(sceneKey)), sceneRemovedIds = new Set(sceneRemoved.map(sceneKey));
      const addedSceneComponents = sceneAdded.filter(item => !sceneRemovedIds.has(sceneKey(item)))
        .map(({ sceneId, id, type, ref, copiedFrom }) => ({
          sceneId, id, type, ...(ref === undefined ? {} : { ref }), ...(copiedFrom === undefined ? {} : { copiedFrom }),
        }));
      const removedSceneComponents = sceneRemoved.filter(item => !sceneAddedIds.has(sceneKey(item)))
        .map(({ sceneId, id, type }) => ({ sceneId, id, type }));
      const sceneChangedIds = new Set(sceneComponentsChanged.map(sceneKey));
      for (const id of sceneAddedIds) if (sceneRemovedIds.has(id)) sceneChangedIds.delete(id);
      const layers = new Set<string>(), variables = new Set<string>(), sceneEvents = new Set<string>(), sceneCameras = new Set<string>();
      const sceneSettings = new Set<string>();
      const blocks = new Set<string>(), mediaBindings = new Set<string>();
      let changedVariableBindings = 0, changedCameraViews = 0, canvasSettingsChanged = false, resolutionSettingsChanged = false;
      for (const change of plan.changes) {
        if ('kind' in change && change.kind === 'scene') {
          change.variables?.forEach(variable => variables.add(change.id + '/' + variable.id));
          change.events?.forEach(event => sceneEvents.add(JSON.stringify([change.id, event.componentId, event.eventId])));
          if (change.settings?.length) sceneSettings.add(change.id);
          for (const entry of change.cameras ?? []) {
            if (entry.camera || entry.selection) sceneCameras.add(change.id);
            if (entry.view) changedCameraViews++;
          }
          changedVariableBindings += change.steps.filter(step => step.kind === 'variable-binding').length;
        }
        else if ('kind' in change && change.kind === 'structure') change.differences.forEach(layer => layers.add(layer.id));
        else if ('kind' in change && change.kind === 'page-variable') {
          if (change.step.kind === 'bind') changedVariableBindings++;
          else variables.add(change.id);
          change.effects.componentIds.forEach(id => layers.add(id));
        }
        else if ('kind' in change && change.kind === 'page-block') {
          blocks.add(change.id);
          if (change.channels.length) layers.add(change.id);
          change.writes.forEach(({ componentId }) => layers.add(componentId));
        }
        else if ('kind' in change && change.kind === 'page-media') {
          mediaBindings.add(JSON.stringify([change.id, change.slot]));
          if (change.slot !== 'background') layers.add(change.id);
        }
        else if ('kind' in change && change.kind === 'page-canvas') canvasSettingsChanged = true;
        else if ('kind' in change && change.kind === 'page-resolution') resolutionSettingsChanged = true;
        else layers.add(change.id);
      }
      const changedComponents = layers.size + sceneChangedIds.size;
      const receipt: CliDraftReceipt = {
        status: 'succeeded', operationId, projectId: project.id,
        ...(plan.pageUid === null ? { sceneId: standaloneId } : { pageUid: plan.pageUid }),
        previousRevision: plan.baseRevision, draftRevision, changedComponents, draftCommitted: true,
        ...(editor ? { editorSynced: false } : {}),
        ...(variables.size ? { changedVariables: variables.size } : {}),
        ...(changedVariableBindings ? { changedVariableBindings } : {}),
        ...(blocks.size ? { changedBlocks: blocks.size } : {}),
        ...(mediaBindings.size ? { changedMediaBindings: mediaBindings.size } : {}),
        ...(canvasSettingsChanged ? { canvasSettingsChanged: true } : {}),
        ...(resolutionSettingsChanged ? { resolutionSettingsChanged: true } : {}),
        ...(sceneEvents.size ? { changedSceneEvents: sceneEvents.size } : {}),
        ...(sceneCameras.size ? { changedSceneCameras: sceneCameras.size } : {}),
        ...(sceneSettings.size ? { changedSceneSettings: sceneSettings.size } : {}),
        ...(changedCameraViews ? { changedCameraViews } : {}),
        ...(addedComponents.length ? { addedComponents } : {}),
        ...(removedComponentIds.length ? { removedComponentIds } : {}),
        ...(addedSceneComponents.length ? { addedSceneComponents } : {}),
        ...(removedSceneComponents.length ? { removedSceneComponents } : {}),
      };
      if (previous) await operations.update({ familyId: key.familyId, operationId }, { receipt });
      else await operations.insert({ familyId: key.familyId, operationId, keyId: key.id, planId, receipt });
      await appendCliProjectWrite(manager, receipt);
      return receipt;
    });
  }

  private planChanges(
    project: Project, input: DraftInput, models: ModelBindings,
    dataModels: ReadonlyMap<string, DataModel>, accesses: DataAccessBindings, library: LibraryBindings | undefined, backgrounds: SceneBackgroundBindings,
    media: PageMediaBindings,
  ) {
    if (isPageDraft(input)) {
      const page = locatePage(project, input.target.pageUid);
      const pageIds = new Set(pages(project).flatMap(item => item.pageUid ? [item.pageUid] : []));
      return planPageChanges(page.contentJson, input.operations, models, dataModels, accesses, library, { width: page.width, height: page.height }, pageIds, backgrounds, media, this.analysis);
    }
    const { document } = standaloneProjectScene(project);
    const planner = createScenePlanner(document, models, accesses, undefined, undefined, backgrounds);
    input.operations.forEach((operation) => planner.add(operation));
    const change = planner.change(standaloneId);
    return change ? [change] : [];
  }

  private async assertDraftDependencies(key: CliCredential, project: Project, plan: CliDraftPlan, manager: EntityManager) {
    const models = new Map<string, BoundModel>();
    const accesses = new Map<string, string>();
    const resources = new Map<string, { usage: 'page'; asset: BoundResource<PageMediaType> } | { usage: 'scene'; asset: BoundSceneBackground }>();
    for (const change of plan.changes) {
      if (!('kind' in change)) continue;
      const fixed = change.kind === 'page-data-access' ? change.config.fixedBinding
        : change.kind === 'page-table-query' || change.kind === 'page-chart-query' ? change.binding?.reference : undefined;
      if (fixed) {
        const { id, revision } = fixed;
        if (accesses.get(id) !== revision) {
          await this.dataAccess.forBinding(key, project.userId, { id, revision }, manager);
          accesses.set(id, revision);
        }
      }
      if (change.kind === 'page-media') {
        requireCliScope(key, 'asset:read');
        for (const asset of change.resources) resources.set(fixedResourceKey(asset.type, asset.reference), { usage: 'page', asset });
      }
      if (change.kind !== 'scene') continue;
      for (const step of change.steps) {
        if (step.kind === 'data-access' && accesses.get(step.dataAccess.id) !== step.dataAccess.revision) {
          await this.dataAccess.forBinding(key, project.userId, step.dataAccess, manager);
          accesses.set(step.dataAccess.id, step.dataAccess.revision);
        }
        if (step.kind === 'settings' && step.background) {
          const { type, reference } = step.background;
          resources.set(fixedResourceKey(type, reference), { usage: 'scene', asset: step.background });
        }
        if (!('model' in step) || !step.model) continue;
        models.set(modelReferenceKey(step.model.reference), step.model);
      }
    }
    for (const id of [...resources.keys()].sort()) {
      const entry = resources.get(id)!;
      const { reference, url } = entry.asset;
      const current = entry.usage === 'page'
        ? await this.assets.resolvePageMedia(key, project.id, entry.asset.type, reference, manager)
        : await this.assets.resolveSceneBackground(key, project.id, entry.asset.type, reference, manager);
      if (current.url !== url || current.fontFamily !== entry.asset.fontFamily) {
        throw cliError(409, 'ASSET_VERSION_CONFLICT', '资源文件或字体名称与预检不一致');
      }
    }
    for (const id of [...models.keys()].sort()) {
      const { reference, url, format } = models.get(id)!;
      const current = await this.assets.resolveModel(key, project.id, reference, manager);
      if (current.url !== url || current.format !== format) {
        throw cliError(409, 'ASSET_VERSION_CONFLICT', '模型文件与预检不一致');
      }
    }
  }

  private async saveDraftChanges(project: Project, userId: string, plan: CliDraftPlan, manager: EntityManager, lockSessionId?: string) {
    if (plan.pageUid !== null) {
      const page = locatePage(project, plan.pageUid);
      const contentJson = await applyPageChanges(page.contentJson, plan.changes, { width: page.width, height: page.height });
      const { draftRevision } = await this.compat.savePage(userId, {
        projectId: project.id, pageUid: page.pageUid, contentJson, expectedRevision: plan.baseRevision, lockSessionId,
      }, manager);
      return draftRevision;
    }
    const [change] = plan.changes;
    if (!change || !('kind' in change) || change.kind !== 'scene') throw new Error('Invalid CLI scene plan');
    const { document, save } = standaloneProjectScene(project);
    const scene = applySceneChange(document, change);
    const removed = sceneRemovals(change);
    if (removed.length) assertSceneRemovalReferences(scene, scene.components, removed);
    const config = save(scene);
    const { draftRevision } = await this.projects.updateDraftWithExpectedRevision(
      project.id, userId, plan.baseRevision, { config, draftUpdatedAt: new Date() }, manager,
    );
    return draftRevision;
  }

  async operation(key: CliCredential, operationId: string) {
    const operation = await this.dataSource.getRepository(CliOperation).findOneBy({ familyId: key.familyId, operationId });
    if (!operation) throw cliError(404, 'OPERATION_NOT_FOUND', '没有找到操作回执');
    const { receipt } = operation;
    if (editorPending(receipt)) {
      await this.project(key, receipt.projectId, true);
      return editorStatus(receipt);
    }
    if (isStoredRuntimeReceipt(receipt)) {
      await this.access.require(key, receipt.projectId, storedRuntimeReceiptScope(receipt));
      return runtimeStatus(receipt);
    }
    if (isLibraryWriteReceipt(receipt)) return this.operations.readLibraryReceipt(key, receipt);
    if (isDataWriteReceipt(receipt)) {
      await this.operations.assertDataReceiptAccess(key, receipt);
      if (receipt.action === 'data-source.update-file' && receipt.status === 'running') {
        const { uploadId: _uploadId, ...pending } = receipt;
        return pending;
      }
      return receipt;
    }
    if ('action' in receipt && receipt.action === 'library.publish') {
      await this.operations.readLibraryReceipt(key, receipt);
      return approvalStatus(receipt);
    }
    if (isResourceUpload(receipt)) return this.resourceUploads.readOperation(key, receipt);
    const approval = 'approvalId' in receipt;
    if (approval && isCompletedProjectDelete(receipt)) {
      requireCliProjectScope(key, receipt.projectId, 'project:delete');
      return receipt;
    }
    const scope = isExportReceipt(receipt) ? 'export:read' : approval ? approvalProjectScope(receipt) : 'project:read';
    await this.access.require(key, receipt.projectId, scope);
    return 'approvalId' in receipt ? approvalStatus(receipt) : receipt;
  }

  private project(
    key: CliCredential, id: string, write = false,
    manager: EntityManager = this.dataSource.manager, lock = false,
  ) {
    return this.access.require(key, id, write ? 'draft:write' : 'project:read', manager, lock);
  }
}
