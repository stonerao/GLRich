import {
  Body, CanActivate, Controller, Delete, ExecutionContext, Get, HttpCode, Injectable, Module, Param, Post, Query, Req, Res, StreamableFile,
  UploadedFile, UploadedFiles, UseFilters, UseGuards, UseInterceptors,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { FileFieldsInterceptor, FileInterceptor, MulterModule } from '@nestjs/platform-express';
import type { Response } from 'express';
import { sharedComponentWriteSchema } from '../api-compat/services/shared-components';
import {
  cliAssetIdSchema, cliCredentialIssueSchema, cliDraftCommitSchema, cliDraftPlanSchema, cliModelUploadSchema, cliPageCreateSchema,
  cliPageDraftSchema, cliProjectCreateSchema, cliProjectIdSchema, cliSceneDraftSchema, cliSceneIdSchema,
  cliLayerCopySchema, cliLayerRemoveSchema, cliLayerSetLockedSchema, cliLayerOrderSchema, cliLayerGroupSchema, cliLayerUngroupSchema, cliLayerReparentSchema, cliLayerPlaceSchema,
  cliLayerAlignSchema, cliLayerDistributeSchema, cliLayerMoveSchema, cliLayerRectSchema, cliLayerResolutionSchema,
  cliResolutionAddSchema, cliResolutionUpdateSchema, cliResolutionRemoveSchema, cliResolutionClearSchema, cliResolutionEnableSchema,
  cliComponentResponsiveSchema, cliComponentResolutionOverrideSchema,
  cliVariableAddSchema, cliVariableBindSchema, cliVariableRemoveSchema, cliVariableResetSchema, cliVariableUpdateSchema,
  cliEventComponentIdSchema, cliEventRemoveSchema, cliEventSetEnabledSchema, cliEventUpsertSchema,
  cliSceneAddSchema, cliSceneCopySchema, cliSceneDataAccessSchema, cliSceneModelAddSchema, cliSceneModelBindSchema, cliSceneRemoveSchema, cliSceneUpdateSchema,
  cliSceneSetLockedSchema, cliPageCanvasUpdateSchema, cliPageContainerLayoutSchema, cliPageAppearanceSchema, cliPageDataUnbindSchema, cliSceneDataUnbindSchema,
  cliSceneVariableAddSchema, cliSceneVariableBindSchema, cliSceneVariableRemoveSchema, cliSceneVariableResetSchema, cliSceneVariableUpdateSchema,
  cliSceneEventRemoveSchema, cliSceneEventSetEnabledSchema, cliSceneEventUpsertSchema,
  cliSceneCameraUpdateSchema, cliSceneCameraViewAddSchema, cliSceneCameraViewApplySchema,
  cliSceneCameraViewRemoveSchema, cliSceneCameraViewUpdateSchema, cliSceneSettingsUpdateSchema, cliSceneTourAddSchema, cliSceneTourUpdateSchema,
  cliSceneLabelAddSchema, cliSceneLabelAppendSchema, cliSceneLabelUpdateSchema,
  cliDataBindingSchema, cliDataModelIdSchema, cliDataQuerySchema, cliPageComparisonSchema, cliPageTableAnalysisSchema, cliPageTableQuerySchema, cliPageChartQuerySchema,
  cliDataModelCreateSchema, cliDataModelUpdateSchema, cliDataSourceKindSchema, cliModelSourceKindSchema,
  cliDataSourceCreateSchema, cliDataSourceUpdateSchema, cliManagedDataSourceKindSchema,
  cliDbSourceConnectionPlanSchema, cliDbSourceCreateSchema,
  cliFileSourceImportSchema, cliFileSourceUpdateSchema, cliFileSourceMappingSchema,
  cliDataModelGraphPlanSchema, cliDataModelQueryCreateSchema, cliDataModelQueryPlanSchema,
  cliDataAccessCreateSchema, cliDataAccessUpdatePlanSchema,
  cliDataAccessQueryCreateSchema, cliDataAccessQueryPlanSchema, cliDataAccessExecuteSchema,
  cliApprovalDecisionSchema, cliApprovalRequestSchema, cliReleaseActionPlanSchema, cliReleaseCreateSchema,
  cliActionPlanSchema, cliShareActionPlanSchema,
  cliCollaboratorActionPlanSchema, cliCollaboratorTargetTypeSchema,
  cliPageActionSchema, cliPageDeletePlanSchema, cliPageFolderActionSchema, cliProjectUpdateSchema,
  cliProjectCopySchema, cliProjectDeletePlanSchema, cliCommunityCopySchema, cliCommunitySubmitPlanSchema,
  cliCombinationIdSchema, cliCombinationSourceSchema,
  cliTemplateCreatePlanSchema, cliTemplateUpdatePlanSchema,
  cliResourceUploadSchema,
  cliAssetDeletePlanSchema, cliAssetKindSchema, cliAssetRenameSchema, cliAssetScopeSchema,
  cliCombinationInsertSchema, cliCustomComponentInsertSchema, cliLibraryKindSchema, cliPageBlockUpdateSchema, cliPageMediaSchema, cliPageMediaStreamSchema, cliPageDataAccessSchema, cliPageDisplaySchema, cliPageStaticDataSchema,
  cliLibraryCreateSchema, cliLibraryUpdateSchema, cliLibraryPublishPlanSchema,
  cliExportStartSchema, cliProjectImportSchema,
  cliRuntimeControlInvokeSchema, cliRuntimeCaptureInvokeSchema, cliRuntimeLayerListSchema, cliRuntimeLayerVisibilityInvokeSchema, cliRuntimeModelTargetsInvokeSchema,
  cliRuntimeCameraFocusInvokeSchema, cliRuntimeCameraInspectSchema, cliRuntimeTourInvokeSchema, cliRuntimeAnimationInvokeSchema, cliRuntimeComponentListSchema, cliRuntimeComponentVisibilityInvokeSchema,
  cliRuntimeVariableInvokeSchema, cliRuntimeVariableListSchema, cliRuntimePageControlInvokeSchema, cliRuntimePageControlListSchema,
  cliRuntimeComponentInspectSchema, cliRuntimeLayerInspectSchema,
} from '@w3d/contracts/schemas';
import { z } from 'zod';
import { ApiCompatModule } from '../api-compat/api-compat.module';
import { AssetCleanupModule } from '../asset-cleanup/module';
import { AuthModule } from '../auth/auth.module';
import { ComponentCombinationsModule } from '../component-combinations/component-combinations.module';
import { publicComponentEntries } from '../component-catalog/catalog';
import { CustomComponentsModule } from '../custom-components/custom-components.module';
import { DataModelModule } from '../data-model/module';
import { DataAccessModule } from '../data-access/data-access.module';
import { ModelsModule } from '../models/models.module';
import { PermissionsModule } from '../permissions/permissions.module';
import { UsersModule } from '../users/users.module';
import { createModelMulterOptions } from '../models/upload/limits';
import { ModelUploadSlotsInterceptor } from '../models/upload/slots.interceptor';
import { ProjectCommunityModule } from '../project-community/project-community.module';
import { ProjectTemplatesModule } from '../project-templates/project-templates.module';
import { ProjectReleasesModule } from '../project-releases/project-releases.module';
import { ProjectSharesModule } from '../project-shares/project-shares.module';
import { ProjectsModule } from '../projects/projects.module';
import { ResourcesModule } from '../resources/resources.module';
import { CliAssets } from './assets';
import { CliAssetMaintenance } from './asset-maintenance';
import { CliApprovals } from './approvals';
import { CliCollaborators } from './collaborators';
import { CliCommunity } from './community';
import { CliTemplates } from './templates';
import { CliExports } from './exports';
import { CliDistribution, CliDistributionController } from './distribution';
import { CLI_IMPORT_BYTES } from './import-document';
import { CliImports } from './imports';
import { CliCredentialGuard, CliCredentials, credentialView } from './credentials';
import { cliComponentSchema, cliComponentSummary } from './component-defaults';
import { CliDataModels } from './data-models';
import { CliDataModelAuthoring } from './data-model-authoring';
import { CliDataModelQueries } from './data-model-queries';
import { CliDataSources } from './data-sources';
import { CliDataSourceAuthoring } from './data-source-authoring';
import { CliDatabaseSources } from './database-sources';
import { CliFileSourceImports } from './file-source-imports';
import { CLI_FILE_SOURCE_BYTES } from './file-source-input';
import { CliFileSourceUpdates } from './file-source-updates';
import { CliDataAuthority } from './data-authority';
import { CliDataAccess } from './data-access';
import { CliDataAccessAuthoring } from './data-access-authoring';
import { CliDataAccessUsage } from './data-access-usage';
import { CliDataAccessQueries } from './data-access-queries';
import { CliLibrary } from './library';
import { CliLibraryAuthority } from './library-authority';
import { CliLibraryAuthoring } from './library-authoring';
import type { CliScope } from './entities';
import { CliOperations } from './operations';
import { CliPageManagement, cliSubrouteAttachment, cliSubrouteAttachmentPlan } from './page-management';
import { CliProjectAccess, requireCliScope } from './project-access';
import { CliProjectEvents } from './project-events';
import { CliProjectEventsBrowserController, CliProjectEventsController } from './project-events-controller';
import { CliEditorDraftController } from './editor-draft-controller';
import { CliProjectLifecycle } from './project-lifecycle';
import { paginate } from './pagination';
import { CliProjects } from './projects';
import { CliReleases } from './releases';
import { CLI_RESOURCE_MAX_BYTES } from './resource-upload-files';
import { CliResourceUploads } from './resource-uploads';
import { CliRuntime } from './runtime';
import { CliRuntimeBrowserController, CliRuntimeController } from './runtime-controller';
import { AllowDuringCliWritePause, CliRollout } from './rollout';
import { CliShares } from './shares';
import { CliEnvelope, CliExceptionFilter, cliError, cliInput, type CliRequest } from './protocol';

const pageSize = z.string().regex(/^[1-9]\d{0,2}$/).transform(Number)
  .pipe(z.number().max(100)).optional().transform((value) => value ?? 20);
const pagination = z.strictObject({
  limit: pageSize,
  cursor: z.string().min(1).max(128).optional(),
});
const collaboratorTargetQuery = pagination.extend({
  type: cliCollaboratorTargetTypeSchema,
  match: z.string().trim().min(1).max(120),
});
const sceneQuery = pagination.extend({ page: cliProjectIdSchema.optional() });
const sceneSettingsQuery = z.strictObject({ page: cliProjectIdSchema.optional() });
const sceneVariableQuery = sceneQuery.extend({ includeValues: z.literal('true').optional(), cursor: z.string().min(1).max(256).optional() });
const pageInspectionQuery = pagination.extend({ resolution: cliLayerResolutionSchema.optional(), layout: z.literal('true').optional() });
const pageVariableQuery = pagination.extend({ includeValues: z.literal('true').optional() });
const pageEventQuery = z.strictObject({ component: cliEventComponentIdSchema });
const sceneEventQuery = pageEventQuery.extend({ page: cliProjectIdSchema.optional() });
const templateQuery = z.strictObject({
  page: z.string().regex(/^[1-9]\d{0,5}$/).transform(Number).optional().transform((value) => value ?? 1),
  limit: pageSize,
  keyword: z.string().trim().max(120).optional(),
  type: z.enum(['2d', '3d']).optional(),
});
const templateListQuery = templateQuery.extend({ managed: z.literal('true').optional() });
const communityQuery = templateQuery.extend({
  category: z.string().trim().min(1).max(120).optional(),
  tag: z.string().trim().min(1).max(120).optional(),
});
const assetQuery = templateQuery.extend({
  type: z.enum(['model', 'resource', 'image', 'video', 'texture', 'hdr', 'geojson', 'splat', 'font']).default('model'),
  scope: cliAssetScopeSchema.default('project'),
});
const assetKindQuery = z.strictObject({
  kind: cliAssetKindSchema.default('model'), scope: cliAssetScopeSchema.default('project'),
});
const dataModelQuery = templateQuery.extend({ type: z.enum(['DETAIL', 'AGGREGATION', 'SQL', 'API']).optional() });
const dataSourcesQuery = pagination.extend({ kind: cliDataSourceKindSchema.optional() });
const dataSourceQuery = z.strictObject({ kind: cliDataSourceKindSchema, managed: z.literal('true').optional() });
const dataSourceSchemaQuery = pagination.extend({ kind: cliModelSourceKindSchema, table: z.string().trim().min(1).max(255).optional() });
const managedQuery = z.strictObject({ managed: z.literal('true').optional() });
const dataAccessListQuery = pagination.extend(managedQuery.shape);
const releaseQuery = templateQuery.pick({ page: true, limit: true });
const libraryQuery = pagination.extend({ keyword: z.string().trim().max(120).optional() });
const projectLibraryQuery = libraryQuery.extend({ source: cliCombinationSourceSchema.optional() });
const libraryVersion = z.strictObject({
  version: z.string().regex(/^[1-9]\d{0,9}$/).transform(Number).pipe(z.number().max(2147483647)).optional(),
});
const savedRevision = z.string().regex(/^[1-9]\d{0,9}$/).transform(Number).pipe(z.number().max(4294967295)).optional();
const dataAccessUsageQuery = z.discriminatedUnion('mode', [
  pagination.extend({ mode: z.literal('draft'), expectedRevision: savedRevision }),
  pagination.extend({ mode: z.literal('release'), releaseId: cliProjectIdSchema }),
]);
const validateTarget = z.strictObject({ page: z.string().min(1).max(64).optional(), expectedRevision: savedRevision });
const checkDataAccess = { dataAccess: z.literal('true').optional() };
const validateQuery = z.union([
  validateTarget.extend(checkDataAccess),
  validateTarget.pick({ page: true }).extend({ releaseId: cliProjectIdSchema, ...checkDataAccess }),
]);
const previewQuery = z.discriminatedUnion('mode', [
  validateTarget.extend({ mode: z.literal('draft') }),
  validateTarget.pick({ page: true }).extend({ mode: z.literal('release'), releaseId: cliProjectIdSchema }),
]);
const lowerId = cliProjectIdSchema;
const editPreview = z.union([
  cliProjectUpdateSchema.safeExtend({ action: z.literal('project.update') }),
  cliPageCreateSchema.extend({ action: z.literal('page.create') }),
  cliPageActionSchema,
  cliPageFolderActionSchema,
]);
const approvalScopes: CliScope[] = ['release:manage', 'community:submit', 'template:manage', 'data:manage', 'data:query-definition', 'data-access:manage', 'data-access:query-definition', 'data:source-connection', 'share:manage', 'collaborator:manage', 'draft:write', 'project:delete', 'asset:manage', 'library:combination', 'library:custom-component'];
const cliSchemas = new Map<string, { schema: z.ZodType; scopes: CliScope[]; scopesByPlan?: CliScope[] }>([
  ['runtime.invoke', { schema: cliRuntimeControlInvokeSchema, scopes: ['runtime:control'] }],
  ['runtime.capture', { schema: cliRuntimeCaptureInvokeSchema, scopes: ['runtime:capture'] }],
  ['runtime.model.targets', { schema: cliRuntimeModelTargetsInvokeSchema, scopes: ['runtime:control'] }],
  ['runtime.layers', { schema: cliRuntimeLayerListSchema, scopes: ['runtime:control'] }],
  ['runtime.layer.set-visible', { schema: cliRuntimeLayerVisibilityInvokeSchema, scopes: ['runtime:control'] }],
  ['runtime.components', { schema: cliRuntimeComponentListSchema, scopes: ['runtime:control'] }],
  ['runtime.layer.inspect', { schema: cliRuntimeLayerInspectSchema, scopes: ['runtime:control'] }],
  ['runtime.component.inspect', { schema: cliRuntimeComponentInspectSchema, scopes: ['runtime:control'] }],
  ['runtime.component.focus', { schema: cliRuntimeCameraFocusInvokeSchema, scopes: ['runtime:control'] }],
  ['runtime.camera.inspect', { schema: cliRuntimeCameraInspectSchema, scopes: ['runtime:control'] }],
  ['runtime.tours', { schema: cliRuntimeComponentListSchema, scopes: ['runtime:control'] }],
  ['runtime.tour', { schema: cliRuntimeTourInvokeSchema, scopes: ['runtime:control'] }],
  ['runtime.models', { schema: cliRuntimeComponentListSchema, scopes: ['runtime:control'] }],
  ['runtime.animation', { schema: cliRuntimeAnimationInvokeSchema, scopes: ['runtime:control'] }],
  ['runtime.variables', { schema: cliRuntimeVariableListSchema, scopes: ['runtime:control'] }],
  ['runtime.variable', { schema: cliRuntimeVariableInvokeSchema, scopes: ['runtime:control'] }],
  ['runtime.controls', { schema: cliRuntimePageControlListSchema, scopes: ['runtime:control'] }],
  ['runtime.control', { schema: cliRuntimePageControlInvokeSchema, scopes: ['runtime:control'] }],
  ['runtime.component.set-visible', { schema: cliRuntimeComponentVisibilityInvokeSchema, scopes: ['runtime:control'] }],
  ['draft.plan', { schema: cliPageDraftSchema, scopes: ['draft:write'] }],
  ['draft.plan.scene', { schema: cliSceneDraftSchema, scopes: ['draft:write'] }],
  ['draft.apply', { schema: cliDraftCommitSchema, scopes: ['draft:write'] }],
  ['project.create', { schema: cliProjectCreateSchema, scopes: ['project:create'] }],
  ['project.import', { schema: cliProjectImportSchema, scopes: ['project:create'] }],
  ['project.copy', { schema: cliProjectCopySchema, scopes: ['project:create', 'project:read'] }],
  ['community.copy', { schema: cliCommunityCopySchema, scopes: ['project:create'] }],
  ['community.submit', { schema: cliCommunitySubmitPlanSchema, scopes: ['community:submit'] }],
  ['template.create', { schema: cliTemplateCreatePlanSchema, scopes: ['template:manage'] }],
  ['template.update', { schema: cliTemplateUpdatePlanSchema, scopes: ['template:manage'] }],
  ['project.delete', { schema: cliProjectDeletePlanSchema, scopes: ['project:delete'] }],
  ['project.update', { schema: cliProjectUpdateSchema, scopes: ['draft:write'] }],
  ['project.edit-preview', { schema: editPreview, scopes: ['draft:write'] }],
  ['page.create', { schema: cliPageCreateSchema, scopes: ['draft:write'] }],
  ['page.subroutes.attach', { schema: cliSubrouteAttachment, scopes: ['draft:write'] }],
  ['shared-component.apply', { schema: sharedComponentWriteSchema, scopes: ['draft:write'] }],
  ['page.component.copy', { schema: cliLayerCopySchema, scopes: ['draft:write'] }],
  ['page.component.set-locked', { schema: cliLayerSetLockedSchema, scopes: ['draft:write'] }],
  ['page.component.remove', { schema: cliLayerRemoveSchema, scopes: ['draft:write'] }],
  ['page.component.reorder', { schema: cliLayerOrderSchema, scopes: ['draft:write'] }],
  ['page.component.group', { schema: cliLayerGroupSchema, scopes: ['draft:write'] }],
  ['page.component.ungroup', { schema: cliLayerUngroupSchema, scopes: ['draft:write'] }],
  ['page.component.reparent', { schema: cliLayerReparentSchema, scopes: ['draft:write'] }],
  ['page.component.place', { schema: cliLayerPlaceSchema, scopes: ['draft:write'] }],
  ['page.component.set-rect', { schema: cliLayerRectSchema, scopes: ['draft:write'] }],
  ['page.component.move', { schema: cliLayerMoveSchema, scopes: ['draft:write'] }],
  ['page.component.align', { schema: cliLayerAlignSchema, scopes: ['draft:write'] }],
  ['page.component.distribute', { schema: cliLayerDistributeSchema, scopes: ['draft:write'] }],
  ['page.variable.add', { schema: cliVariableAddSchema, scopes: ['draft:write'] }],
  ['page.block.update', { schema: cliPageBlockUpdateSchema, scopes: ['draft:write'] }],
  ['page.media.bind', { schema: cliPageMediaSchema, scopes: ['draft:write', 'asset:read'] }],
  ['page.media.set-stream', { schema: cliPageMediaStreamSchema, scopes: ['draft:write'] }],
  ['page.canvas.update', { schema: cliPageCanvasUpdateSchema, scopes: ['draft:write'] }],
  ['page.container.configure-layout', { schema: cliPageContainerLayoutSchema, scopes: ['draft:write'] }],
  ['page.component.configure-appearance', { schema: cliPageAppearanceSchema, scopes: ['draft:write'] }],
  ['page.resolution.add', { schema: cliResolutionAddSchema, scopes: ['draft:write'] }],
  ['page.resolution.update', { schema: cliResolutionUpdateSchema, scopes: ['draft:write'] }],
  ['page.resolution.remove', { schema: cliResolutionRemoveSchema, scopes: ['draft:write'] }],
  ['page.resolution.clear-overrides', { schema: cliResolutionClearSchema, scopes: ['draft:write'] }],
  ['page.resolution.set-enabled', { schema: cliResolutionEnableSchema, scopes: ['draft:write'] }],
  ['page.component.configure-responsive', { schema: cliComponentResponsiveSchema, scopes: ['draft:write'] }],
  ['page.component.set-resolution-override', { schema: cliComponentResolutionOverrideSchema, scopes: ['draft:write'] }],
  ['page.variable.update', { schema: cliVariableUpdateSchema, scopes: ['draft:write'] }],
  ['page.variable.reset', { schema: cliVariableResetSchema, scopes: ['draft:write'] }],
  ['page.variable.remove', { schema: cliVariableRemoveSchema, scopes: ['draft:write'] }],
  ['page.variable.bind', { schema: cliVariableBindSchema, scopes: ['draft:write'] }],
  ['page.event.upsert', { schema: cliEventUpsertSchema, scopes: ['draft:write'] }],
  ['page.event.set-enabled', { schema: cliEventSetEnabledSchema, scopes: ['draft:write'] }],
  ['page.event.remove', { schema: cliEventRemoveSchema, scopes: ['draft:write'] }],
  ['page.action', { schema: cliPageActionSchema, scopes: ['draft:write'] }],
  ['page.folder.action', { schema: cliPageFolderActionSchema, scopes: ['draft:write'] }],
  ['page.delete', { schema: cliPageDeletePlanSchema, scopes: ['draft:write'] }],
  ['asset.upload', { schema: cliModelUploadSchema, scopes: ['asset:write'] }],
  ['asset.upload.resource', { schema: cliResourceUploadSchema, scopes: ['resource:upload'] }],
  ['asset.rename', { schema: cliAssetRenameSchema, scopes: ['asset:manage'] }],
  ['asset.delete', { schema: cliAssetDeletePlanSchema, scopes: ['asset:manage'] }],
  ['scene.model.add', { schema: cliSceneModelAddSchema, scopes: ['draft:write', 'asset:read'] }],
  ['scene.model.bind', { schema: cliSceneModelBindSchema, scopes: ['draft:write', 'asset:read'] }],
  ['data-model.query', { schema: cliDataQuerySchema, scopes: ['data:read'] }],
  ['data-model.create', { schema: cliDataModelCreateSchema, scopes: ['data:manage'] }],
  ['data-model.update', { schema: cliDataModelUpdateSchema, scopes: ['data:manage'] }],
  ['data-model.update-graph', { schema: cliDataModelGraphPlanSchema, scopes: ['data:manage'] }],
  ['data-model.create-query', { schema: cliDataModelQueryCreateSchema, scopes: ['data:query-definition'] }],
  ['data-model.configure-query', { schema: cliDataModelQueryPlanSchema, scopes: ['data:query-definition'] }],
  ['data-access.create', { schema: cliDataAccessCreateSchema, scopes: ['data-access:manage'] }],
  ['data-access.update', { schema: cliDataAccessUpdatePlanSchema, scopes: ['data-access:manage'] }],
  ['data-access.create-query', { schema: cliDataAccessQueryCreateSchema, scopes: ['data-access:query-definition'] }],
  ['data-access.configure-query', { schema: cliDataAccessQueryPlanSchema, scopes: ['data-access:query-definition'] }],
  ['data-access.query', { schema: cliDataAccessExecuteSchema, scopes: ['data:read'] }],
  ['data-access.usage', { schema: dataAccessUsageQuery, scopes: ['data:read'] }],
  ['project.validate', { schema: validateQuery, scopes: ['project:read'] }],
  ['data-source.create', { schema: cliDataSourceCreateSchema, scopes: ['data:source-manage'] }],
  ['data-source.update', { schema: cliDataSourceUpdateSchema, scopes: ['data:source-manage'] }],
  ['db-source.create', { schema: cliDbSourceCreateSchema, scopes: ['data:source-connection'] }],
  ['db-source.configure', { schema: cliDbSourceConnectionPlanSchema, scopes: ['data:source-connection'] }],
  ['data-source.import-file', { schema: cliFileSourceImportSchema, scopes: ['data:source-import'] }],
  ['data-source.update-file', { schema: cliFileSourceUpdateSchema, scopes: ['data:source-update'] }],
  ['data-source.update-file.mapping', { schema: cliFileSourceMappingSchema, scopes: ['data:source-update'] }],
  ['page.component.bind-model', { schema: cliDataBindingSchema, scopes: ['draft:write', 'data:read'] }],
  ['page.component.bind-data-access', { schema: cliPageDataAccessSchema, scopes: ['draft:write', 'data:read'] }],
  ['page.component.unbind-data', { schema: cliPageDataUnbindSchema, scopes: ['draft:write'] }],
  ['page.component.configure-display', { schema: cliPageDisplaySchema, scopes: ['draft:write'] }],
  ['page.component.configure-comparison', { schema: cliPageComparisonSchema, scopes: ['draft:write'] }],
  ['page.component.configure-table-analysis', { schema: cliPageTableAnalysisSchema, scopes: ['draft:write'] }],
  ['page.component.configure-table-query', { schema: cliPageTableQuerySchema, scopes: ['draft:write'] }],
  ['page.component.configure-chart-query', { schema: cliPageChartQuerySchema, scopes: ['draft:write'] }],
  ['page.component.set-static-data', { schema: cliPageStaticDataSchema, scopes: ['draft:write'] }],
  ['page.combination.insert', { schema: cliCombinationInsertSchema, scopes: ['draft:write'] }],
  ['page.custom-component.insert', { schema: cliCustomComponentInsertSchema, scopes: ['draft:write'] }],
  ['library.create', { schema: cliLibraryCreateSchema, scopes: [], scopesByPlan: ['library:combination', 'library:custom-component'] }],
  ['library.update', { schema: cliLibraryUpdateSchema, scopes: [], scopesByPlan: ['library:combination', 'library:custom-component'] }],
  ['library.publish', { schema: cliLibraryPublishPlanSchema, scopes: [], scopesByPlan: ['library:combination', 'library:custom-component'] }],
  ['scene.component.add', { schema: cliSceneAddSchema, scopes: ['draft:write'] }],
  ['scene.component.update', { schema: cliSceneUpdateSchema, scopes: ['draft:write'] }],
  ['scene.component.set-locked', { schema: cliSceneSetLockedSchema, scopes: ['draft:write'] }],
  ['scene.component.duplicate', { schema: cliSceneCopySchema, scopes: ['draft:write'] }],
  ['scene.component.remove', { schema: cliSceneRemoveSchema, scopes: ['draft:write'] }],
  ['scene.component.bind-data-access', { schema: cliSceneDataAccessSchema, scopes: ['draft:write', 'data:read'] }],
  ['scene.component.unbind-data-access', { schema: cliSceneDataUnbindSchema, scopes: ['draft:write'] }],
  ['scene.variable.add', { schema: cliSceneVariableAddSchema, scopes: ['draft:write'] }],
  ['scene.variable.update', { schema: cliSceneVariableUpdateSchema, scopes: ['draft:write'] }],
  ['scene.variable.reset', { schema: cliSceneVariableResetSchema, scopes: ['draft:write'] }],
  ['scene.variable.remove', { schema: cliSceneVariableRemoveSchema, scopes: ['draft:write'] }],
  ['scene.component.bind-variable', { schema: cliSceneVariableBindSchema, scopes: ['draft:write'] }],
  ['scene.event.upsert', { schema: cliSceneEventUpsertSchema, scopes: ['draft:write'] }],
  ['scene.event.set-enabled', { schema: cliSceneEventSetEnabledSchema, scopes: ['draft:write'] }],
  ['scene.event.remove', { schema: cliSceneEventRemoveSchema, scopes: ['draft:write'] }],
  ['scene.camera.update', { schema: cliSceneCameraUpdateSchema, scopes: ['draft:write'] }],
  ['scene.camera.view.add', { schema: cliSceneCameraViewAddSchema, scopes: ['draft:write'] }],
  ['scene.camera.view.update', { schema: cliSceneCameraViewUpdateSchema, scopes: ['draft:write'] }],
  ['scene.camera.view.apply', { schema: cliSceneCameraViewApplySchema, scopes: ['draft:write'] }],
  ['scene.camera.view.remove', { schema: cliSceneCameraViewRemoveSchema, scopes: ['draft:write'] }],
  ['scene.tour.add', { schema: cliSceneTourAddSchema, scopes: ['draft:write'] }],
  ['scene.label.add', { schema: cliSceneLabelAddSchema, scopes: ['draft:write'] }],
  ['scene.label.append', { schema: cliSceneLabelAppendSchema, scopes: ['draft:write'] }],
  ['scene.label.update', { schema: cliSceneLabelUpdateSchema, scopes: ['draft:write'] }],
  ['scene.tour.update', { schema: cliSceneTourUpdateSchema, scopes: ['draft:write'] }],
  ['scene.settings.update', { schema: cliSceneSettingsUpdateSchema, scopes: ['draft:write'] }],
  ['release.create', { schema: cliReleaseCreateSchema, scopes: ['release:create'] }],
  ['release.action-plan', { schema: cliReleaseActionPlanSchema, scopes: ['release:manage'] }],
  ['share.action-plan', { schema: cliShareActionPlanSchema, scopes: ['share:manage'] }],
  ['collaborator.action-plan', { schema: cliCollaboratorActionPlanSchema, scopes: ['collaborator:manage'] }],
  ['approval.plan', { schema: cliActionPlanSchema, scopes: [], scopesByPlan: approvalScopes }],
  ['approval.request', { schema: cliApprovalRequestSchema, scopes: [], scopesByPlan: [...approvalScopes, 'data:source-schema'] }],
  ['export.start', { schema: cliExportStartSchema, scopes: ['export:read'] }],
]);
const readFeatures = [
  'project.read', 'page.read', 'page.resolution.inspect', 'page.layout.inspect', 'page.appearance.inspect', 'page.variable.list', 'page.block.list', 'page.event.list',
  'page.folder.list', 'component.catalog', 'operation.get', 'operation.wait',
  'combination.read', 'combination.builtin.read', 'custom-component.read', 'library.drafts', 'library.draft',
  'template.read', 'template.manage.read', 'community.read', 'scene.read', 'scene.variable.list', 'scene.event.list', 'scene.camera.get',
  'scene.settings.get', 'scene.label.list', 'asset.read', 'asset.public.read',
  'data-model.read', 'data-model.query', 'data-model.manage.read', 'data-access.read', 'data-access.manage.read',
  'data-model.api-profiles', 'data-model.query-state',
  'data-access.api-profiles', 'data-access.query-state', 'data-access.query',
  'data-access.usage',
  'data-source.read', 'data-source.schema', 'data-source.manage.read', 'data-source.file-state',
  'db-source.profiles', 'db-source.state',
  'preview.get', 'project.validate', 'release.read', 'approval.get', 'approval.withdraw',
  'project.validate.release', 'project.validate.data-access',
  'share.list', 'share.get', 'collaborator.list', 'collaborator.targets',
  'export.cancel', 'artifact.get', 'artifact.download', 'project.changes',
];
const writeFeatures = [
  'draft.batch', 'project.edit-preview',
  'page.component.rename', 'page.component.add', 'page.component.update', 'page.component.set-locked',
  'page.component.copy', 'page.component.remove', 'page.component.reorder', 'page.component.group', 'page.component.ungroup', 'page.component.reparent', 'page.component.place',
  'page.component.set-rect', 'page.component.move', 'page.component.align', 'page.component.distribute',
  'page.resolution.add', 'page.resolution.update', 'page.resolution.remove', 'page.resolution.clear-overrides', 'page.resolution.set-enabled',
  'page.component.configure-responsive', 'page.component.set-resolution-override', 'page.component.configure-appearance',
  'page.variable.add', 'page.variable.update', 'page.variable.reset', 'page.variable.remove', 'page.variable.bind',
  'page.variable.bind.control-value',
  'page.block.update', 'page.media.bind', 'page.canvas.update', 'page.component.configure-display', 'page.component.configure-display.text', 'page.component.configure-display.media',
  'page.container.configure-layout', 'page.media.bind.text-assets', 'page.media.set-stream', 'page.component.configure-display.text-link',
  'page.component.configure-display.controls', 'page.media.bind.button-assets',
  'page.component.configure-display.choices', 'page.component.configure-display.metrics', 'page.component.set-static-data', 'page.component.set-static-data.metrics',
  'page.component.configure-comparison', 'page.component.bind-data.comparison', 'page.component.bind-data.comparison.complete-fixed',
  'page.component.configure-table-analysis', 'page.component.bind-data.table-analysis',
  'page.component.configure-table-query', 'page.component.configure-chart-query',
  'page.event.upsert', 'page.event.set-enabled', 'page.event.remove',
  'page.event.play-animation', 'page.event.set-component-text', 'page.event.refresh-data',
  'page.event.variable-values', 'page.component.update.layer',
  'page.event.variable-assignment-sources',
  'page.combination.insert', 'page.custom-component.insert', 'library.create', 'library.update', 'library.publish',
  'project.create', 'project.import', 'project.update', 'project.copy', 'project.delete', 'community.copy', 'community.submit',
  'template.create', 'template.update',
  'page.create', 'page.update', 'page.copy', 'page.set-home', 'page.delete',
  'shared-component.list', 'shared-component.apply',
  'page.folder.create', 'page.folder.update', 'page.folder.delete', 'scene.component.add', 'scene.component.update',
  'scene.component.set-locked',
  'scene.component.duplicate', 'scene.component.remove',
  'scene.variable.add', 'scene.variable.update', 'scene.variable.reset', 'scene.variable.remove', 'scene.component.bind-variable',
  'scene.event.upsert', 'scene.event.set-enabled', 'scene.event.remove',
  'scene.camera.update', 'scene.camera.view.add', 'scene.camera.view.update', 'scene.camera.view.apply', 'scene.camera.view.remove',
  'scene.tour.add', 'scene.tour.update',
  'scene.label.add', 'scene.label.append', 'scene.label.update',
  'scene.settings.update',
  'asset.upload.model', 'asset.upload.resource', 'asset.rename', 'asset.delete',
  'scene.model.add', 'scene.model.bind', 'scene.model.public', 'scene.component.update.model-settings',
  'page.component.bind-model', 'page.component.bind-data-access', 'page.component.bind-data.metrics', 'scene.component.bind-data-access',
  'page.component.unbind-data', 'scene.component.unbind-data-access',
  'data-model.create', 'data-model.update', 'data-model.update-graph', 'data-access.create', 'data-access.update',
  'data-model.create-query', 'data-model.configure-query',
  'data-access.create-query', 'data-access.configure-query',
  'data-source.create', 'data-source.update', 'data-source.import-file', 'data-source.import-file.checkpoint', 'data-source.update-file', 'data-source.update-file.checkpoint',
  'db-source.create', 'db-source.configure',
  'file-source.schema-update',
  'release.create', 'release.publish', 'release.restore-draft', 'approval.plan', 'approval.request',
  'share.create', 'share.update', 'share.revoke', 'collaborator.grant', 'collaborator.revoke', 'export.start',
  'runtime.sessions', 'runtime.invoke', 'runtime.capture', 'runtime.preview.navigate', 'runtime.w3d.camera.apply-view', 'runtime.w3d.model.targets',
  'runtime.layers', 'runtime.layer.set-visible', 'runtime.components', 'runtime.component.set-visible', 'runtime.component.focus', 'runtime.w3d.camera.focus-component',
  'runtime.layer.inspect', 'runtime.component.inspect', 'runtime.camera.inspect', 'runtime.tours', 'runtime.tour',
  'runtime.models', 'runtime.animation', 'runtime.variables', 'runtime.variable', 'runtime.controls', 'runtime.control', 'runtime.control.analysis',
  'runtime.control.analysis-structure',
  'runtime.control.input', 'runtime.control.selection', 'runtime.control.options-query',
];

@Controller('api/cli/v1')
@UseFilters(CliExceptionFilter)
@UseInterceptors(CliEnvelope)
class CliCapabilitiesController {
  constructor(private readonly rollout: CliRollout) {}

  @Get('capabilities')
  capabilities() {
    const { access, writes } = this.rollout;
    const features = access === 'disabled' ? [] : writes === 'paused' ? readFeatures : [...readFeatures, ...writeFeatures];
    return {
      protocolVersion: 1,
      minCliVersion: '0.1.0',
      features,
      rollout: { access, writes },
      limits: { maxOperations: 50, maxPageSize: 100, maxFileSourceBytes: CLI_FILE_SOURCE_BYTES },
    };
  }
}

@Controller('api/cli/v1')
@UseGuards(CliCredentialGuard)
@UseFilters(CliExceptionFilter)
@UseInterceptors(CliEnvelope)
class CliController {
  constructor(
    private readonly projects: CliProjects,
    private readonly pageManagement: CliPageManagement,
    private readonly projectLifecycle: CliProjectLifecycle,
    private readonly community: CliCommunity,
    private readonly templateMaintenance: CliTemplates,
  ) {}

  @Get('whoami')
  whoami(@Req() { cli }: CliRequest) {
    return { userId: cli.userId, credentialFamilyId: cli.familyId, ...credentialView(cli) };
  }

  @Get('schemas/:command')
  schema(@Param('command') command: string) {
    const entry = cliSchemas.get(command);
    if (!entry) throw cliError(404, 'COMMAND_UNAVAILABLE', '该命令当前没有可用的 Schema');
    const reused = command === 'page.event.upsert' || command === 'draft.plan' ? 'ref' : 'inline';
    return { command, requiredScopes: entry.scopes, scopesByPlan: entry.scopesByPlan, schema: z.toJSONSchema(entry.schema, { io: 'input', reused }) };
  }

  @Get('projects')
  list(@Req() { cli }: CliRequest, @Query() query: unknown) {
    return this.projects.list(cli, cliInput(pagination, query));
  }

  @Get('projects/:projectId')
  get(@Req() { cli }: CliRequest, @Param('projectId') projectId: string) {
    return this.projects.get(cli, cliInput(lowerId, projectId));
  }

  @Post('projects')
  createProject(@Req() { cli }: CliRequest, @Body() body: unknown) {
    return this.projects.createProject(cli, cliInput(cliProjectCreateSchema, body));
  }

  @Post('projects/:projectId/copies')
  copyProject(@Req() { cli }: CliRequest, @Param('projectId') projectId: string, @Body() body: unknown) {
    return this.projectLifecycle.copy(cli, cliInput(lowerId, projectId), cliInput(cliProjectCopySchema, body));
  }

  @Post('projects/:projectId/updates')
  updateProject(@Req() { cli }: CliRequest, @Param('projectId') projectId: string, @Body() body: unknown) {
    return this.projects.updateProject(cli, cliInput(lowerId, projectId), cliInput(cliProjectUpdateSchema, body));
  }

  @Post('projects/:projectId/edit-preview')
  @HttpCode(200)
  async editPreview(@Req() { cli }: CliRequest, @Param('projectId') pathId: string, @Body() body: unknown) {
    const projectId = cliInput(lowerId, pathId);
    const input = cliInput(editPreview, body);
    const { operationId, action, expectedRevision } = input;
    const changes = action === 'project.update' ? await this.projects.previewProjectUpdate(cli, projectId, input)
      : action === 'page.create' ? await this.projects.previewPageCreation(cli, projectId, input)
        : 'pageUid' in input ? await this.pageManagement.previewPage(cli, projectId, input)
          : await this.pageManagement.previewFolder(cli, projectId, input);
    return { status: 'planned', operationId, action, projectId, expectedRevision,
      ...('pageUid' in input && { pageUid: input.pageUid }), ...('folderId' in input && { folderId: input.folderId }),
      ...changes };
  }

  @Get('templates')
  templates(@Req() { cli }: CliRequest, @Query() query: unknown) {
    const { page, limit, keyword, type, managed } = cliInput(templateListQuery, query);
    const filters = { pageNum: page, pageSize: limit, keyword, projectType: type };
    return managed ? this.templateMaintenance.listManaged(cli, filters) : this.projects.listTemplates(cli, filters);
  }

  @Get('templates/:templateId')
  template(@Req() { cli }: CliRequest, @Param('templateId') templateId: string) {
    return this.projects.getTemplate(cli, cliInput(lowerId, templateId));
  }

  @Get('community')
  communityItems(@Req() { cli }: CliRequest, @Query() query: unknown) {
    requireCliScope(cli, 'project:read');
    const { page, limit, keyword, type, category, tag } = cliInput(communityQuery, query);
    return this.community.list({ pageNum: page, pageSize: limit, keyword, projectType: type, category, tag });
  }

  @Get('community/:communityId')
  communityItem(@Req() { cli }: CliRequest, @Param('communityId') communityId: string) {
    requireCliScope(cli, 'project:read');
    return this.community.get(cliInput(lowerId, communityId));
  }

  @Post('community/:communityId/copies')
  copyCommunityItem(@Req() { cli }: CliRequest, @Param('communityId') communityId: string, @Body() body: unknown) {
    return this.community.copy(cli, cliInput(lowerId, communityId), cliInput(cliCommunityCopySchema, body));
  }

  @Get('projects/:projectId/pages')
  pages(@Req() { cli }: CliRequest, @Param('projectId') projectId: string, @Query() query: unknown) {
    return this.projects.listPages(cli, cliInput(lowerId, projectId), cliInput(pagination, query));
  }

  @Post('projects/:projectId/pages')
  createPage(@Req() { cli }: CliRequest, @Param('projectId') projectId: string, @Body() body: unknown) {
    return this.projects.createPage(cli, cliInput(lowerId, projectId), cliInput(cliPageCreateSchema, body));
  }

  @Get('projects/:projectId/shared-components')
  sharedComponents(@Req() { cli }: CliRequest, @Param('projectId') projectId: string) {
    return this.projects.listSharedComponents(cli, cliInput(lowerId, projectId));
  }

  @Post('projects/:projectId/shared-components')
  applySharedComponent(@Req() { cli }: CliRequest, @Param('projectId') projectId: string, @Body() body: unknown) {
    const input = cliInput(sharedComponentWriteSchema, body);
    return this.projects.applySharedComponent(cli, cliInput(lowerId, projectId), input);
  }

  @Post('projects/:projectId/page-actions')
  pageAction(@Req() { cli }: CliRequest, @Param('projectId') projectId: string, @Body() body: unknown) {
    return this.pageManagement.apply(cli, cliInput(lowerId, projectId), cliInput(cliPageActionSchema, body));
  }

  @Post('projects/:projectId/page-subroutes/plan')
  planSubrouteAttachment(@Req() { cli }: CliRequest, @Param('projectId') projectId: string, @Body() body: unknown) {
    return this.pageManagement.previewSubrouteAttachment(cli, cliInput(lowerId, projectId), cliInput(cliSubrouteAttachmentPlan, body));
  }

  @Post('projects/:projectId/page-subroutes')
  attachSubroutes(@Req() { cli }: CliRequest, @Param('projectId') projectId: string, @Body() body: unknown) {
    return this.pageManagement.attachSubroutes(cli, cliInput(lowerId, projectId), cliInput(cliSubrouteAttachment, body));
  }

  @Get('projects/:projectId/page-folders')
  pageFolders(@Req() { cli }: CliRequest, @Param('projectId') projectId: string, @Query() query: unknown) {
    return this.pageManagement.listFolders(cli, cliInput(lowerId, projectId), cliInput(pagination, query));
  }

  @Post('projects/:projectId/page-folder-actions')
  pageFolderAction(@Req() { cli }: CliRequest, @Param('projectId') projectId: string, @Body() body: unknown) {
    return this.pageManagement.applyFolder(cli, cliInput(lowerId, projectId), cliInput(cliPageFolderActionSchema, body));
  }

  @Get('projects/:projectId/pages/:pageUid')
  inspect(
    @Req() { cli }: CliRequest, @Param('projectId') projectId: string,
    @Param('pageUid') pageUid: string, @Query() query: unknown,
  ) {
    const { resolution, layout, ...page } = cliInput(pageInspectionQuery, query);
    return this.projects.inspectPage(cli, cliInput(lowerId, projectId), cliInput(lowerId, pageUid), page, resolution, layout === 'true');
  }

  @Get('projects/:projectId/pages/:pageUid/blocks')
  blocks(@Req() { cli }: CliRequest, @Param('projectId') projectId: string, @Param('pageUid') pageUid: string, @Query() query: unknown) {
    return this.projects.listBlocks(cli, cliInput(lowerId, projectId), cliInput(lowerId, pageUid), cliInput(pagination, query));
  }

  @Get('projects/:projectId/pages/:pageUid/variables')
  pageVariables(
    @Req() { cli }: CliRequest, @Param('projectId') projectId: string,
    @Param('pageUid') pageUid: string, @Query() query: unknown,
  ) {
    const { includeValues, ...page } = cliInput(pageVariableQuery, query);
    return this.projects.listVariables(cli, cliInput(lowerId, projectId), cliInput(lowerId, pageUid), page, includeValues === 'true');
  }

  @Get('projects/:projectId/pages/:pageUid/events')
  pageEvents(
    @Req() { cli }: CliRequest, @Param('projectId') projectId: string,
    @Param('pageUid') pageUid: string, @Query() query: unknown,
  ) {
    const { component } = cliInput(pageEventQuery, query);
    return this.projects.listEvents(cli, cliInput(lowerId, projectId), cliInput(lowerId, pageUid), component);
  }

  @Get('projects/:projectId/scenes')
  scenes(@Req() { cli }: CliRequest, @Param('projectId') projectId: string, @Query() query: unknown) {
    const { page, ...pagination } = cliInput(sceneQuery, query);
    return this.projects.listScenes(cli, cliInput(lowerId, projectId), page, pagination);
  }

  @Get('projects/:projectId/scenes/:sceneId')
  scene(
    @Req() { cli }: CliRequest, @Param('projectId') projectId: string,
    @Param('sceneId') sceneId: string, @Query() query: unknown,
  ) {
    const { page, ...pagination } = cliInput(sceneQuery, query);
    return this.projects.inspectScene(cli, cliInput(lowerId, projectId), page, cliInput(cliSceneIdSchema, sceneId), pagination);
  }

  @Get('projects/:projectId/scenes/:sceneId/variables')
  sceneVariables(
    @Req() { cli }: CliRequest, @Param('projectId') projectId: string,
    @Param('sceneId') sceneId: string, @Query() query: unknown,
  ) {
    const { page, includeValues, ...pagination } = cliInput(sceneVariableQuery, query);
    return this.projects.listSceneVariables(cli, cliInput(lowerId, projectId), page, cliInput(cliSceneIdSchema, sceneId), pagination, includeValues === 'true');
  }

  @Get('projects/:projectId/scenes/:sceneId/events')
  sceneEvents(
    @Req() { cli }: CliRequest, @Param('projectId') projectId: string,
    @Param('sceneId') sceneId: string, @Query() query: unknown,
  ) {
    const { page, component } = cliInput(sceneEventQuery, query);
    return this.projects.listSceneEvents(cli, cliInput(lowerId, projectId), page, cliInput(cliSceneIdSchema, sceneId), component);
  }

  @Get('projects/:projectId/scenes/:sceneId/camera')
  sceneCamera(
    @Req() { cli }: CliRequest, @Param('projectId') projectId: string,
    @Param('sceneId') sceneId: string, @Query() query: unknown,
  ) {
    const { page, ...pagination } = cliInput(sceneQuery, query);
    return this.projects.inspectSceneCamera(cli, cliInput(lowerId, projectId), page, cliInput(cliSceneIdSchema, sceneId), pagination);
  }

  @Get('projects/:projectId/scenes/:sceneId/settings')
  sceneSettings(
    @Req() { cli }: CliRequest, @Param('projectId') projectId: string,
    @Param('sceneId') sceneId: string, @Query() query: unknown,
  ) {
    const { page } = cliInput(sceneSettingsQuery, query);
    return this.projects.inspectSceneSettings(cli, cliInput(lowerId, projectId), page, cliInput(cliSceneIdSchema, sceneId));
  }

  @Get('projects/:projectId/scenes/:sceneId/labels/:componentId')
  sceneLabels(
    @Req() { cli }: CliRequest, @Param('projectId') projectId: string, @Param('sceneId') sceneId: string,
    @Param('componentId') componentId: string, @Query() query: unknown,
  ) {
    const { page, ...pagination } = cliInput(sceneQuery, query);
    return this.projects.listSceneLabels(cli, cliInput(lowerId, projectId), page, cliInput(cliSceneIdSchema, sceneId),
      cliInput(cliEventComponentIdSchema, componentId), pagination);
  }

  @Get('components')
  components(@Query() query: unknown) {
    return paginate(publicComponentEntries.map(cliComponentSummary), cliInput(pagination, query), (entry) => entry.key);
  }

  @Get('components/:type/schema')
  component(@Param('type') type: string) {
    const entry = publicComponentEntries.find(({ metadata }) => metadata.key === type);
    if (!entry) throw cliError(404, 'RESOURCE_NOT_FOUND', '组件类型不存在');
    return cliComponentSchema(entry);
  }

  @Post('draft-plans')
  plan(@Req() { cli }: CliRequest, @Body() body: unknown) {
    return this.projects.plan(cli, cliInput(cliDraftPlanSchema, body));
  }

  @Post('draft-commits')
  commit(@Req() { cli }: CliRequest, @Body() body: unknown) {
    return this.projects.commit(cli, cliInput(cliDraftCommitSchema, body));
  }

  @Get('operations/:operationId')
  operation(@Req() { cli }: CliRequest, @Param('operationId') operationId: string) {
    return this.projects.operation(cli, cliInput(lowerId, operationId));
  }
}

@Injectable()
class CliProjectImportGuard implements CanActivate {
  canActivate(context: ExecutionContext) {
    requireCliScope(context.switchToHttp().getRequest<CliRequest>().cli, 'project:create');
    return true;
  }
}

@Controller('api/cli/v1/projects/import')
@UseGuards(CliCredentialGuard, CliProjectImportGuard)
@UseFilters(CliExceptionFilter)
@UseInterceptors(CliEnvelope)
class CliImportsController {
  constructor(private readonly imports: CliImports) {}

  @Post()
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: CLI_IMPORT_BYTES + 1, files: 1, fields: 3, fieldSize: 128 } }))
  apply(@Req() { cli }: CliRequest, @Body() body: unknown, @UploadedFile() file?: Express.Multer.File) {
    return this.imports.import(cli, cliInput(cliProjectImportSchema, body), file);
  }
}

@Injectable()
class CliModelUploadGuard implements CanActivate {
  constructor(private readonly access: CliProjectAccess) {}

  async canActivate(context: ExecutionContext) {
    const { cli, params } = context.switchToHttp().getRequest<CliRequest>();
    await this.access.require(cli, cliInput(lowerId, params.projectId), 'asset:write');
    return true;
  }
}

@Injectable()
class CliResourceUploadGuard implements CanActivate {
  constructor(private readonly access: CliProjectAccess) {}

  async canActivate(context: ExecutionContext) {
    const { cli, params } = context.switchToHttp().getRequest<CliRequest>();
    await this.access.require(cli, cliInput(lowerId, params.projectId), 'resource:upload');
    return true;
  }
}

@Controller('api/cli/v1/projects/:projectId')
@UseGuards(CliCredentialGuard)
@UseFilters(CliExceptionFilter)
@UseInterceptors(CliEnvelope)
class CliAssetsController {
  constructor(
    private readonly assets: CliAssets, private readonly uploads: CliResourceUploads,
    private readonly maintenance: CliAssetMaintenance,
  ) {}

  @Get('assets')
  list(@Req() { cli }: CliRequest, @Param('projectId') projectId: string, @Query() query: unknown) {
    return this.assets.list(cli, cliInput(lowerId, projectId), cliInput(assetQuery, query));
  }

  @Get('assets/:assetId')
  get(
    @Req() { cli }: CliRequest, @Param('projectId') projectId: string,
    @Param('assetId') assetId: string, @Query() query: unknown,
  ) {
    return this.assets.get(cli, cliInput(lowerId, projectId), cliInput(cliAssetIdSchema, assetId), cliInput(assetKindQuery, query));
  }

  @Post('assets/:assetId/rename')
  rename(
    @Req() { cli }: CliRequest, @Param('projectId') projectId: string, @Param('assetId') assetId: string,
    @Body() body: unknown,
  ) {
    return this.maintenance.rename(cli, cliInput(lowerId, projectId), cliInput(cliAssetIdSchema, assetId), cliInput(cliAssetRenameSchema, body));
  }

  @Post('model-uploads')
  @UseGuards(CliModelUploadGuard)
  @UseInterceptors(ModelUploadSlotsInterceptor, FileInterceptor('file'))
  upload(
    @Req() { cli }: CliRequest, @Param('projectId') projectId: string,
    @Body() body: unknown, @UploadedFile() file: Express.Multer.File,
  ) {
    return this.assets.upload(cli, cliInput(lowerId, projectId), cliInput(cliModelUploadSchema, body), file);
  }

  @Get('model-uploads/:operationId')
  uploadStatus(
    @Req() { cli }: CliRequest, @Param('projectId') projectId: string, @Param('operationId') operationId: string,
  ) {
    return this.assets.uploadStatus(cli, cliInput(lowerId, projectId), cliInput(lowerId, operationId));
  }

  @Post('resource-uploads')
  @UseGuards(CliResourceUploadGuard)
  @UseInterceptors(ModelUploadSlotsInterceptor, FileFieldsInterceptor([
    { name: 'file', maxCount: 1 }, { name: 'thumbnail', maxCount: 1 },
  ], { limits: { fileSize: CLI_RESOURCE_MAX_BYTES + 1, files: 2, fields: 3, fieldSize: 1024 } }))
  uploadResource(
    @Req() { cli }: CliRequest, @Param('projectId') projectId: string, @Body() body: unknown,
    @UploadedFiles() files?: { file?: Express.Multer.File[]; thumbnail?: Express.Multer.File[] },
  ) {
    const file = files?.file?.[0];
    if (!file) throw cliError(400, 'INVALID_ARGUMENT', '请选择资源文件');
    return this.uploads.upload(cli, cliInput(lowerId, projectId), cliInput(cliResourceUploadSchema, body), file, files?.thumbnail?.[0]);
  }

  @Get('resource-uploads/:operationId')
  resourceUploadStatus(
    @Req() { cli }: CliRequest, @Param('projectId') projectId: string, @Param('operationId') operationId: string,
  ) {
    return this.uploads.status(cli, cliInput(lowerId, projectId), cliInput(lowerId, operationId));
  }
}

@Controller('api/cli/v1/projects/:projectId/data-models')
@UseGuards(CliCredentialGuard)
@UseFilters(CliExceptionFilter)
@UseInterceptors(CliEnvelope)
class CliDataModelsController {
  constructor(
    private readonly models: CliDataModels, private readonly authoring: CliDataModelAuthoring,
    private readonly queries: CliDataModelQueries,
  ) {}

  @Get()
  list(@Req() { cli }: CliRequest, @Param('projectId') projectId: string, @Query() query: unknown) {
    return this.models.list(cli, cliInput(lowerId, projectId), cliInput(dataModelQuery, query));
  }

  @Get('api-profiles')
  apiProfiles(@Req() { cli }: CliRequest, @Param('projectId') projectId: string) {
    return this.queries.apiProfiles(cli, cliInput(lowerId, projectId));
  }

  @Get(':modelId/query-state')
  queryState(@Req() { cli }: CliRequest, @Param('projectId') projectId: string, @Param('modelId') modelId: string) {
    return this.queries.state(cli, cliInput(lowerId, projectId), cliInput(cliDataModelIdSchema, modelId));
  }

  @Post('create-query')
  createQuery(@Req() { cli }: CliRequest, @Param('projectId') projectId: string, @Body() body: unknown) {
    return this.queries.create(cli, cliInput(lowerId, projectId), cliInput(cliDataModelQueryCreateSchema, body));
  }

  @Get(':modelId')
  get(@Req() { cli }: CliRequest, @Param('projectId') projectId: string, @Param('modelId') modelId: string) {
    return this.models.get(cli, cliInput(lowerId, projectId), cliInput(cliDataModelIdSchema, modelId));
  }

  @Get(':modelId/schema')
  schema(@Req() { cli }: CliRequest, @Param('projectId') projectId: string, @Param('modelId') modelId: string, @Query() query: unknown) {
    const { managed } = cliInput(managedQuery, query);
    const id = cliInput(cliDataModelIdSchema, modelId), project = cliInput(lowerId, projectId);
    return managed ? this.authoring.managed(cli, project, id) : this.models.get(cli, project, id, true);
  }

  @Post()
  create(@Req() { cli }: CliRequest, @Param('projectId') projectId: string, @Body() body: unknown) {
    return this.authoring.create(cli, cliInput(lowerId, projectId), cliInput(cliDataModelCreateSchema, body));
  }

  @Post(':modelId/update')
  update(@Req() { cli }: CliRequest, @Param('projectId') projectId: string, @Param('modelId') modelId: string, @Body() body: unknown) {
    return this.authoring.update(cli, cliInput(lowerId, projectId), cliInput(cliDataModelIdSchema, modelId), cliInput(cliDataModelUpdateSchema, body));
  }

  @Post(':modelId/query')
  @AllowDuringCliWritePause()
  @HttpCode(200)
  query(
    @Req() { cli }: CliRequest, @Param('projectId') projectId: string, @Param('modelId') modelId: string,
    @Body() body: unknown,
  ) {
    return this.models.query(cli, cliInput(lowerId, projectId), cliInput(cliDataModelIdSchema, modelId), cliInput(cliDataQuerySchema, body));
  }
}

@Injectable()
class CliFileSourceImportGuard implements CanActivate {
  constructor(private readonly access: CliProjectAccess) {}

  async canActivate(context: ExecutionContext) {
    const { cli, params } = context.switchToHttp().getRequest<CliRequest>();
    await this.access.require(cli, cliInput(lowerId, params.projectId), 'data:source-import');
    return true;
  }
}

@Injectable()
class CliFileSourceUpdateGuard implements CanActivate {
  constructor(private readonly access: CliProjectAccess) {}

  async canActivate(context: ExecutionContext) {
    const { cli, params } = context.switchToHttp().getRequest<CliRequest>();
    await this.access.require(cli, cliInput(lowerId, params.projectId), 'data:source-update');
    return true;
  }
}

@Controller('api/cli/v1/projects/:projectId/data-sources')
@UseGuards(CliCredentialGuard)
@UseFilters(CliExceptionFilter)
@UseInterceptors(CliEnvelope)
class CliDataSourcesController {
  constructor(
    private readonly sources: CliDataSources, private readonly authoring: CliDataSourceAuthoring,
    private readonly imports: CliFileSourceImports, private readonly updates: CliFileSourceUpdates,
    private readonly databases: CliDatabaseSources,
  ) {}

  @Get()
  list(@Req() { cli }: CliRequest, @Param('projectId') projectId: string, @Query() query: unknown) {
    const { kind, ...page } = cliInput(dataSourcesQuery, query);
    return this.sources.list(cli, cliInput(lowerId, projectId), kind, page);
  }

  @Get('database-profiles')
  databaseProfiles(@Req() { cli }: CliRequest, @Param('projectId') projectId: string) {
    return this.databases.profiles(cli, cliInput(lowerId, projectId));
  }

  @Get(':sourceId/database-state')
  databaseState(@Req() { cli }: CliRequest, @Param('projectId') projectId: string, @Param('sourceId') sourceId: string) {
    return this.databases.state(cli, cliInput(lowerId, projectId), cliInput(lowerId, sourceId));
  }

  @Post('create-database')
  createDatabase(@Req() { cli }: CliRequest, @Param('projectId') projectId: string, @Body() body: unknown) {
    return this.databases.create(cli, cliInput(lowerId, projectId), cliInput(cliDbSourceCreateSchema, body));
  }

  @Get(':sourceId')
  get(@Req() { cli }: CliRequest, @Param('projectId') projectId: string, @Param('sourceId') sourceId: string, @Query() query: unknown) {
    const { kind, managed } = cliInput(dataSourceQuery, query);
    const project = cliInput(lowerId, projectId);
    if (managed) return this.authoring.managed(cli, project, cliInput(lowerId, sourceId), cliInput(cliManagedDataSourceKindSchema, kind));
    return this.sources.get(cli, project, cliInput(cliDataModelIdSchema, sourceId), kind);
  }

  @Post()
  create(@Req() { cli }: CliRequest, @Param('projectId') projectId: string, @Body() body: unknown) {
    return this.authoring.create(cli, cliInput(lowerId, projectId), cliInput(cliDataSourceCreateSchema, body));
  }

  @Post('import-file')
  @UseGuards(CliFileSourceImportGuard)
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: CLI_FILE_SOURCE_BYTES + 1, files: 1, fields: 8, fieldSize: 16 * 1024 } }))
  importFile(@Req() { cli }: CliRequest, @Param('projectId') projectId: string, @Body() body: unknown, @UploadedFile() file?: Express.Multer.File) {
    return this.imports.import(cli, cliInput(lowerId, projectId), cliInput(cliFileSourceImportSchema, body), file);
  }

  @Get(':sourceId/file-state')
  fileState(@Req() { cli }: CliRequest, @Param('projectId') projectId: string, @Param('sourceId') sourceId: string) {
    return this.updates.state(cli, cliInput(lowerId, projectId), cliInput(lowerId, sourceId));
  }

  @Post(':sourceId/update-file')
  @UseGuards(CliFileSourceUpdateGuard)
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: CLI_FILE_SOURCE_BYTES + 1, files: 1, fields: 13, fieldSize: 1024 * 1024 } }))
  updateFile(@Req() { cli }: CliRequest, @Param('projectId') projectId: string, @Param('sourceId') sourceId: string, @Body() body: unknown, @UploadedFile() file?: Express.Multer.File) {
    return this.updates.update(cli, cliInput(lowerId, projectId), cliInput(lowerId, sourceId), cliInput(cliFileSourceUpdateSchema, body), file);
  }

  @Post(':sourceId/update')
  update(@Req() { cli }: CliRequest, @Param('projectId') projectId: string, @Param('sourceId') sourceId: string, @Body() body: unknown) {
    return this.authoring.update(cli, cliInput(lowerId, projectId), cliInput(lowerId, sourceId), cliInput(cliDataSourceUpdateSchema, body));
  }

  @Get(':sourceId/schema')
  schema(@Req() { cli }: CliRequest, @Param('projectId') projectId: string, @Param('sourceId') sourceId: string, @Query() query: unknown) {
    const { kind, table, ...page } = cliInput(dataSourceSchemaQuery, query);
    return this.sources.schema(cli, cliInput(lowerId, projectId), cliInput(cliDataModelIdSchema, sourceId), kind, table, page);
  }
}

@Controller('api/cli/v1/library/:kind')
@UseGuards(CliCredentialGuard)
@UseFilters(CliExceptionFilter)
@UseInterceptors(CliEnvelope)
class CliLibraryAuthoringController {
  constructor(private readonly library: CliLibraryAuthoring) {}

  @Get()
  list(@Req() { cli }: CliRequest, @Param('kind') kind: string, @Query() query: unknown) {
    const { keyword, ...paging } = cliInput(libraryQuery, query);
    return this.library.list(cli, cliInput(cliLibraryKindSchema, kind), keyword, paging);
  }

  @Get(':componentId')
  read(@Req() { cli }: CliRequest, @Param('kind') kind: string, @Param('componentId') id: string) {
    return this.library.read(cli, cliInput(cliLibraryKindSchema, kind), cliInput(lowerId, id));
  }

  @Post()
  create(@Req() { cli }: CliRequest, @Param('kind') kind: string, @Body() body: unknown) {
    const input = cliInput(cliLibraryCreateSchema, body);
    if (input.kind !== kind) throw cliError(400, 'INVALID_ARGUMENT', '组件库类型与命令不一致');
    return this.library.create(cli, input);
  }

  @Post(':componentId/update')
  update(@Req() { cli }: CliRequest, @Param('kind') kind: string, @Param('componentId') id: string, @Body() body: unknown) {
    const input = cliInput(cliLibraryUpdateSchema, body);
    if (input.kind !== kind) throw cliError(400, 'INVALID_ARGUMENT', '组件库类型与命令不一致');
    return this.library.update(cli, cliInput(lowerId, id), input);
  }
}

@Controller('api/cli/v1/projects/:projectId/library/:kind')
@UseGuards(CliCredentialGuard)
@UseFilters(CliExceptionFilter)
@UseInterceptors(CliEnvelope)
class CliLibraryController {
  constructor(private readonly library: CliLibrary) {}

  @Get()
  list(@Req() { cli }: CliRequest, @Param('projectId') projectId: string, @Param('kind') kind: string, @Query() query: unknown) {
    const { keyword, source, ...paging } = cliInput(projectLibraryQuery, query);
    return this.library.list(cli, cliInput(lowerId, projectId), cliInput(cliLibraryKindSchema, kind), keyword, paging, source);
  }

  @Get(':libraryId')
  get(
    @Req() { cli }: CliRequest, @Param('projectId') projectId: string, @Param('kind') kind: string,
    @Param('libraryId') id: string, @Query() query: unknown,
  ) {
    return this.library.get(cli, cliInput(lowerId, projectId), cliInput(cliLibraryKindSchema, kind),
      cliInput(kind === 'combination' ? cliCombinationIdSchema : lowerId, id), cliInput(libraryVersion, query).version);
  }

  @Get(':libraryId/versions')
  versions(
    @Req() { cli }: CliRequest, @Param('projectId') projectId: string, @Param('kind') kind: string,
    @Param('libraryId') id: string, @Query() query: unknown,
  ) {
    return this.library.versions(cli, cliInput(lowerId, projectId), cliInput(cliLibraryKindSchema, kind),
      cliInput(kind === 'combination' ? cliCombinationIdSchema : lowerId, id), cliInput(releaseQuery, query));
  }
}

@Controller('api/cli/v1/projects/:projectId/data-access')
@UseGuards(CliCredentialGuard)
@UseFilters(CliExceptionFilter)
@UseInterceptors(CliEnvelope)
class CliDataAccessController {
  constructor(
    private readonly accesses: CliDataAccess, private readonly authoring: CliDataAccessAuthoring,
    private readonly queries: CliDataAccessQueries, private readonly usages: CliDataAccessUsage,
  ) {}

  @Get(':accessId/usage')
  usage(@Req() { cli }: CliRequest, @Param('projectId') projectId: string, @Param('accessId') accessId: string, @Query() query: unknown) {
    return this.usages.inspect(cli, cliInput(lowerId, projectId), cliInput(lowerId, accessId), cliInput(dataAccessUsageQuery, query));
  }

  @Get('api-profiles')
  apiProfiles(@Req() { cli }: CliRequest, @Param('projectId') projectId: string) {
    return this.queries.apiProfiles(cli, cliInput(lowerId, projectId));
  }

  @Get(':accessId/query-state')
  queryState(@Req() { cli }: CliRequest, @Param('projectId') projectId: string, @Param('accessId') accessId: string) {
    return this.queries.state(cli, cliInput(lowerId, projectId), cliInput(lowerId, accessId));
  }

  @Post('create-query')
  createQuery(@Req() { cli }: CliRequest, @Param('projectId') projectId: string, @Body() body: unknown) {
    return this.queries.create(cli, cliInput(lowerId, projectId), cliInput(cliDataAccessQueryCreateSchema, body));
  }

  @Post(':accessId/query')
  @AllowDuringCliWritePause()
  @HttpCode(200)
  query(@Req() { cli }: CliRequest, @Param('projectId') projectId: string, @Param('accessId') accessId: string, @Body() body: unknown) {
    const { expectedRevision, parameters } = cliInput(cliDataAccessExecuteSchema, body);
    return this.accesses.query(cli, cliInput(lowerId, projectId), cliInput(lowerId, accessId), expectedRevision, parameters ?? {});
  }

  @Get()
  list(@Req() { cli }: CliRequest, @Param('projectId') projectId: string, @Query() query: unknown) {
    const { managed, ...page } = cliInput(dataAccessListQuery, query);
    return this.accesses.list(cli, cliInput(lowerId, projectId), page, Boolean(managed));
  }

  @Get(':accessId/schema')
  schema(@Req() { cli }: CliRequest, @Param('projectId') projectId: string, @Param('accessId') accessId: string, @Query() query: unknown) {
    const { managed } = cliInput(managedQuery, query);
    return this.accesses.schema(cli, cliInput(lowerId, projectId), cliInput(lowerId, accessId), Boolean(managed));
  }

  @Post()
  create(@Req() { cli }: CliRequest, @Param('projectId') projectId: string, @Body() body: unknown) {
    return this.authoring.create(cli, cliInput(lowerId, projectId), cliInput(cliDataAccessCreateSchema, body));
  }
}

@Controller('api/cli/v1/projects/:projectId')
@UseGuards(CliCredentialGuard)
@UseFilters(CliExceptionFilter)
@UseInterceptors(CliEnvelope)
class CliReleasesController {
  constructor(private readonly releases: CliReleases) {}

  @Get('releases')
  list(@Req() { cli }: CliRequest, @Param('projectId') projectId: string, @Query() query: unknown) {
    return this.releases.list(cli, cliInput(lowerId, projectId), cliInput(releaseQuery, query));
  }

  @Get('releases/current')
  current(@Req() { cli }: CliRequest, @Param('projectId') projectId: string) {
    return this.releases.current(cli, cliInput(lowerId, projectId));
  }

  @Get('releases/:releaseId')
  get(@Req() { cli }: CliRequest, @Param('projectId') projectId: string, @Param('releaseId') releaseId: string) {
    return this.releases.get(cli, cliInput(lowerId, projectId), cliInput(lowerId, releaseId));
  }

  @Post('releases')
  create(@Req() { cli }: CliRequest, @Param('projectId') projectId: string, @Body() body: unknown) {
    return this.releases.create(cli, cliInput(lowerId, projectId), cliInput(cliReleaseCreateSchema, body));
  }

  @Get('preview')
  preview(@Req() { cli }: CliRequest, @Param('projectId') projectId: string, @Query() query: unknown) {
    return this.releases.preview(cli, cliInput(lowerId, projectId), cliInput(previewQuery, query));
  }

  @Get('validate')
  validate(@Req() { cli }: CliRequest, @Param('projectId') projectId: string, @Query() query: unknown) {
    return this.releases.validate(cli, cliInput(lowerId, projectId), cliInput(validateQuery, query));
  }
}

@Controller('api/account/cli-keys')
@UseGuards(AuthGuard('jwt'))
@UseFilters(CliExceptionFilter)
@UseInterceptors(CliEnvelope)
class CliKeyController {
  constructor(private readonly credentials: CliCredentials, private readonly rollout: CliRollout) {}

  @Get('rollout')
  rolloutStatus(@Req() { user }: CliRequest) {
    return this.rollout.account(user.id);
  }

  @Get()
  list(@Req() { user }: CliRequest) {
    return this.credentials.list(user.id);
  }

  @Post()
  issue(@Req() { user }: CliRequest, @Body() body: unknown) {
    return this.credentials.issue(user.id, cliInput(cliCredentialIssueSchema, body));
  }

  @Post(':keyId/rotate')
  rotate(@Req() { user }: CliRequest, @Param('keyId') keyId: string) {
    return this.credentials.rotate(user.id, cliInput(lowerId, keyId));
  }

  @Delete(':keyId')
  revoke(@Req() { user }: CliRequest, @Param('keyId') keyId: string) {
    return this.credentials.revoke(user.id, cliInput(lowerId, keyId));
  }
}

@Controller('api/cli/v1')
@UseGuards(CliCredentialGuard)
@UseFilters(CliExceptionFilter)
@UseInterceptors(CliEnvelope)
class CliApprovalsController {
  constructor(private readonly approvals: CliApprovals) {}

  @Post('action-plans')
  plan(@Req() { cli }: CliRequest, @Body() body: unknown) {
    return this.approvals.plan(cli, cliInput(cliActionPlanSchema, body));
  }

  @Post('approvals')
  request(@Req() { cli }: CliRequest, @Body() body: unknown) {
    return this.approvals.request(cli, cliInput(cliApprovalRequestSchema, body));
  }

  @Get('approvals/:approvalId')
  get(@Req() { cli }: CliRequest, @Param('approvalId') approvalId: string) {
    return this.approvals.get(cli, cliInput(lowerId, approvalId));
  }

  @Post('approvals/:approvalId/withdraw')
  @AllowDuringCliWritePause()
  withdraw(@Req() { cli }: CliRequest, @Param('approvalId') approvalId: string) {
    return this.approvals.withdraw(cli, cliInput(lowerId, approvalId));
  }
}

@Controller([
  'api/project-release/:projectId/cli-approvals/:approvalId',
  'api/project-share-v2/projects/:projectId/cli-approvals/:approvalId',
  'api/project/:projectId/collaborator/cli-approvals/:approvalId',
  'api/project/:projectId/page/cli-approvals/:approvalId',
  'api/project/:projectId/cli-approvals/:approvalId',
  'api/project/:projectId/assets/cli-approvals/:approvalId',
])
@UseGuards(AuthGuard('jwt'))
@UseFilters(CliExceptionFilter)
@UseInterceptors(CliEnvelope)
class CliApprovalReviewController {
  constructor(private readonly approvals: CliApprovals) {}

  @Get()
  review(@Req() { user }: CliRequest, @Param('projectId') projectId: string, @Param('approvalId') approvalId: string) {
    return this.approvals.review(user.id, cliInput(lowerId, projectId), cliInput(lowerId, approvalId));
  }

  @Post()
  decide(@Req() { user }: CliRequest, @Param('projectId') projectId: string, @Param('approvalId') approvalId: string, @Body() body: unknown) {
    const input = cliInput(cliApprovalDecisionSchema, body);
    return this.approvals.decide(user.id, cliInput(lowerId, projectId), cliInput(lowerId, approvalId),
      input.decision, input.decision === 'approve' ? input.password : undefined);
  }
}

@Controller('api/cli/library/cli-approvals/:approvalId')
@UseGuards(AuthGuard('jwt'))
@UseFilters(CliExceptionFilter)
@UseInterceptors(CliEnvelope)
class CliLibraryApprovalReviewController {
  constructor(private readonly approvals: CliApprovals) {}

  @Get()
  review(@Req() { user }: CliRequest, @Param('approvalId') approvalId: string) {
    return this.approvals.review(user.id, null, cliInput(lowerId, approvalId));
  }

  @Post()
  decide(@Req() { user }: CliRequest, @Param('approvalId') approvalId: string, @Body() body: unknown) {
    const input = cliInput(cliApprovalDecisionSchema, body);
    return this.approvals.decide(user.id, null, cliInput(lowerId, approvalId), input.decision,
      input.decision === 'approve' ? input.password : undefined);
  }
}

@Controller('api/cli/v1/projects/:projectId/shares')
@UseGuards(CliCredentialGuard)
@UseFilters(CliExceptionFilter)
@UseInterceptors(CliEnvelope)
class CliSharesController {
  constructor(private readonly shares: CliShares) {}

  @Get()
  list(@Req() { cli }: CliRequest, @Param('projectId') projectId: string, @Query() query: unknown) {
    return this.shares.list(cli, cliInput(lowerId, projectId), cliInput(pagination, query));
  }

  @Get(':shareId')
  detail(@Req() { cli }: CliRequest, @Param('projectId') projectId: string, @Param('shareId') shareId: string) {
    return this.shares.get(cli, cliInput(lowerId, projectId), cliInput(lowerId, shareId));
  }
}

@Controller('api/cli/v1/projects/:projectId/collaborators')
@UseGuards(CliCredentialGuard)
@UseFilters(CliExceptionFilter)
@UseInterceptors(CliEnvelope)
class CliCollaboratorsController {
  constructor(private readonly collaborators: CliCollaborators) {}

  @Get()
  list(@Req() { cli }: CliRequest, @Param('projectId') projectId: string, @Query() query: unknown) {
    return this.collaborators.list(cli, cliInput(lowerId, projectId), cliInput(pagination, query));
  }

  @Get('targets')
  targets(@Req() { cli }: CliRequest, @Param('projectId') projectId: string, @Query() query: unknown) {
    return this.collaborators.targets(cli, cliInput(lowerId, projectId), cliInput(collaboratorTargetQuery, query));
  }
}

@Controller('api/cli/v1')
@UseGuards(CliCredentialGuard)
@UseFilters(CliExceptionFilter)
class CliExportsController {
  constructor(private readonly exports: CliExports) {}

  @Post('exports')
  @HttpCode(202)
  @UseInterceptors(CliEnvelope)
  start(@Req() { cli }: CliRequest, @Body() body: unknown) {
    return this.exports.start(cli, cliInput(cliExportStartSchema, body));
  }

  @Post('exports/:operationId/cancel')
  @AllowDuringCliWritePause()
  @UseInterceptors(CliEnvelope)
  cancel(@Req() { cli }: CliRequest, @Param('operationId') operationId: string) {
    return this.exports.cancel(cli, cliInput(lowerId, operationId));
  }

  @Get('artifacts/:artifactId')
  @UseInterceptors(CliEnvelope)
  metadata(@Req() { cli }: CliRequest, @Param('artifactId') artifactId: string) {
    return this.exports.metadata(cli, cliInput(lowerId, artifactId));
  }

  @Get('artifacts/:artifactId/download')
  async download(@Req() { cli }: CliRequest, @Param('artifactId') artifactId: string, @Res({ passthrough: true }) response: Response) {
    const { artifact, stream } = await this.exports.download(cli, cliInput(lowerId, artifactId));
    response.setHeader('Cache-Control', 'no-store, no-transform');
    response.setHeader('Content-Digest', 'sha-256=:' + Buffer.from(artifact.sha256, 'hex').toString('base64') + ':');
    return new StreamableFile(stream, {
      type: artifact.contentType, length: artifact.bytes,
      disposition: "attachment; filename*=UTF-8''" + encodeURIComponent(artifact.fileName).replace(/'/g, '%27'),
    });
  }
}

@Module({
  imports: [
    AuthModule, ProjectsModule, ApiCompatModule, ProjectTemplatesModule, ProjectReleasesModule, ProjectSharesModule, ResourcesModule, ModelsModule, DataModelModule, AssetCleanupModule,
    ComponentCombinationsModule, CustomComponentsModule, PermissionsModule, UsersModule, ProjectCommunityModule, DataAccessModule,
    MulterModule.registerAsync({ useFactory: () => {
      const { limits } = createModelMulterOptions();
      return { limits: { ...limits, files: 1, fields: 2, fieldSize: 1024 } };
    } }),
  ],
  controllers: [CliEditorDraftController, CliCapabilitiesController, CliDistributionController, CliController, CliImportsController, CliAssetsController, CliDataModelsController, CliDataSourcesController, CliLibraryController, CliLibraryAuthoringController, CliDataAccessController, CliReleasesController, CliKeyController, CliApprovalsController, CliApprovalReviewController, CliLibraryApprovalReviewController, CliSharesController, CliCollaboratorsController, CliExportsController, CliRuntimeController, CliRuntimeBrowserController, CliProjectEventsController, CliProjectEventsBrowserController],
  providers: [CliRollout, CliDistribution, CliCredentials, CliCredentialGuard, CliProjectImportGuard, CliModelUploadGuard, CliResourceUploadGuard, CliFileSourceImportGuard, CliFileSourceUpdateGuard, CliProjectAccess, CliProjects, CliProjectLifecycle, CliPageManagement, CliImports, CliAssets, CliAssetMaintenance, CliResourceUploads, CliDataModels, CliDataModelAuthoring, CliDataModelQueries, CliDataSources, CliDataSourceAuthoring, CliDatabaseSources, CliFileSourceImports, CliFileSourceUpdates, CliDataAuthority, CliLibrary, CliLibraryAuthoring, CliLibraryAuthority, CliDataAccess, CliDataAccessAuthoring, CliDataAccessQueries, CliDataAccessUsage, CliOperations, CliReleases, CliApprovals, CliShares, CliCollaborators, CliCommunity, CliTemplates, CliExports, CliRuntime, CliProjectEvents, CliEnvelope, CliExceptionFilter],
})
export class CliModule {}
