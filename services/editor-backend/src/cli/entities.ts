import { Column, CreateDateColumn, Entity, Index, PrimaryColumn } from 'typeorm';
import type { CliLayerPatch, cliLibraryKindSchema } from '@w3d/contracts/schemas';
import type { z } from 'zod';
import type { SceneChange } from './scene-document';
import type { DataBindingChange } from './data-binding';
import type { LibraryReference } from './library';
import type { RuntimeReceipt } from './runtime-session';

import type { Project } from '../projects/entities/project.entity';

export type CliLibraryKind = z.infer<typeof cliLibraryKindSchema>;
export type CliScope = 'project:read' | 'draft:write' | 'project:create' | 'project:delete' | 'asset:read' | 'asset:write' | 'resource:upload' | 'asset:manage' | 'data:read' | 'data:source-read' | 'data:source-manage' | 'data:source-import' | 'data:source-update' | 'data:source-schema' | 'data:source-connection' | 'data:manage' | 'data:query-definition' | 'data-access:manage' | 'data-access:query-definition' | 'release:create' | 'release:manage' | 'community:submit' | 'template:manage' | 'export:read' | 'share:manage' | 'collaborator:manage' | 'runtime:control' | 'runtime:capture' | `library:${CliLibraryKind}`;

@Entity('cli_credentials')
@Index('IDX_cli_credentials_user', ['userId'])
export class CliCredential {
  @PrimaryColumn({ type: 'varchar', length: 36 })
  id: string;

  @Column({ type: 'varchar', length: 36 })
  familyId: string;

  @Column({ type: 'varchar', length: 36 })
  userId: string;

  @Column({ type: 'varchar', length: 80 })
  name: string;

  @Column({ type: 'char', length: 64 })
  digest: string;

  @Column({ type: 'varchar', length: 8 })
  hint: string;

  /** @deprecated 逐 Key 授权已取消，新 Key 恒为空数组；仅历史行保留数据用于审计。 */
  @Column({ type: 'json' })
  projectIds: string[];

  /** @deprecated 逐 Key 授权已取消，新 Key 恒为空数组；权限取自签发账号的实时账号权限与工程权限。 */
  @Column({ type: 'json' })
  scopes: CliScope[];

  @Column({ type: 'datetime', precision: 6 })
  expiresAt: Date;

  @Column({ type: 'datetime', precision: 6, nullable: true })
  revokedAt: Date | null;

  @CreateDateColumn({ type: 'datetime', precision: 6 })
  createdAt: Date;
}

export type LayerFields = CliLayerPatch & { name?: string };
export type LayerSnapshot = Omit<LayerFields, 'text'> & { text?: string | null };
export type PageChange =
  | { id: string; previousName: string; name: string }
  | { kind: 'update'; id: string; previous: LayerSnapshot; patch: LayerFields }
  | { kind: 'page-lock'; id: string; previous: boolean; next: boolean }
  | { kind: 'add'; id: string; type: string; ref?: string; component: Record<string, unknown>; library?: LibraryReference }
  | SceneChange
  | import('./page-structure').LayerStructureChange
  | import('./page-variables').PageVariableChange
  | import('./page-events').PageEventChange
  | import('./page-blocks').PageBlockChange
  | import('./page-media').PageMediaChange
  | import('./page-stream').PageStreamChange
  | import('./page-canvas').PageCanvasChange
  | import('./page-resolutions').PageResolutionChange
  | import('./page-responsive').PageResponsiveChange
  | import('./page-container').PageContainerLayoutChange
  | import('./page-appearance').PageAppearanceChange
  | import('./page-data-access').PageDataAccessChange
  | import('./page-data-unbind').PageDataUnbindChange
  | import('./page-display').PageDisplayChange
  | import('./page-comparison').PageComparisonChange
  | import('./page-table-analysis').PageTableAnalysisChange
  | import('./page-table-query').PageTableQueryChange
  | import('./page-chart-query').PageChartQueryChange
  | import('./page-static-data').PageStaticDataChange
  | DataBindingChange;

@Entity('cli_draft_plans')
@Index('IDX_cli_draft_plans_expiry', ['expiresAt'])
export class CliDraftPlan {
  @PrimaryColumn({ type: 'varchar', length: 36 })
  id: string;

  @Column({ type: 'varchar', length: 36 })
  keyId: string;

  @Column({ type: 'varchar', length: 36 })
  projectId: string;

  @Column({ type: 'varchar', length: 36, nullable: true })
  pageUid: string | null;

  @Column({ type: 'int', unsigned: true })
  baseRevision: number;

  @Column({ type: 'json' })
  changes: PageChange[];

  @Column({ type: 'datetime', precision: 6 })
  expiresAt: Date;
}

export type CliDraftReceipt = {
  editorSynced?: boolean;
  status: 'succeeded';
  operationId: string;
  projectId: string;
  pageUid?: string;
  sceneId?: 'standalone';
  previousRevision: number;
  draftRevision: number;
  changedComponents: number;
  changedVariables?: number;
  changedVariableBindings?: number;
  changedBlocks?: number;
  changedMediaBindings?: number;
  canvasSettingsChanged?: true;
  resolutionSettingsChanged?: true;
  changedSceneEvents?: number;
  changedSceneCameras?: number;
  changedSceneSettings?: number;
  changedCameraViews?: number;
  addedComponents?: { id: string; type: string; ref?: string; copiedFrom?: string; library?: Omit<LibraryReference, 'digest'> }[];
  removedComponentIds?: string[];
  addedSceneComponents?: { sceneId: string; id: string; type: string; ref?: string; copiedFrom?: string }[];
  removedSceneComponents?: { sceneId: string; id: string; type: string }[];
  draftCommitted: true;
};

export type CliEditorPending = {
  status: 'running' | 'failed';
  action: 'draft.editor';
  operationId: string;
  projectId: string;
  pageUid: string;
  baseRevision: number;
  expiresAt: string;
  draftCommitted: false;
  error?: { code: string; message: string };
};

export type CliLifecycleReceipt = {
  status: 'succeeded';
  operationId: string;
  projectId: string;
  draftRevision: number;
} & (
  | {
    action: 'project.create';
    projectType: string;
    pageUid?: string;
    createdSceneProjectIds?: string[];
  }
  | {
    action: 'project.import';
    projectType: string;
    pageUid?: string;
    sha256: string;
  }
  | {
    action: 'project.copy';
    sourceProjectId: string;
    source: { kind: 'draft'; draftRevision: number } | { kind: 'release'; releaseId: string };
    projectType: string;
    pageUid?: string;
  }
  | {
    action: 'community.copy';
    communityId: string;
    sourceReleaseId: string;
    projectType: string;
    pageUid?: string;
  }
  | {
    action: 'project.update';
    previousRevision: number;
    name: string;
    description: string | null;
  }
  | {
    action: 'page.create' | 'page.update' | 'page.set-home';
    pageUid: string;
    previousRevision: number;
  }
  | {
    action: 'page.copy';
    pageUid: string;
    sourcePageUid: string;
    previousRevision: number;
  }
  | {
    action: 'page.subroutes.attach';
    parentPageUid: string;
    childPageUids: string[];
    defaultChildPageUid: string;
    viewportCreated: boolean;
    previousRevision: number;
  }
  | {
    action: 'shared-component.apply';
    componentId: string;
    pageUids: string[];
    previousRevision: number;
  }
  | {
    action: 'page.folder.create' | 'page.folder.update' | 'page.folder.delete';
    folderId: string;
    previousRevision: number;
  }
  | {
    action: 'release.create';
    releaseId: string;
    versionNo: number;
    versionName: string;
  }
  | {
    action: 'asset.rename';
    assetId: string;
    assetKind: 'model' | 'resource';
    previousName: string;
    name: string;
  }
);

type DataWriteIdentity = {
  operationId: string;
  projectId: string;
};
export type CliFileSourceImportReceipt = DataWriteIdentity & {
  action: 'data-source.import-file';
  kind: 'file';
  sourceId: string;
  sha256?: string;
} & (
  { status: 'running' } |
  { status: 'failed'; error: { code: 'FILE_SOURCE_IMPORT_STAGE_EXPIRED'; message: string } } |
  { status: 'succeeded'; version: number; rowCount: number; sheetCount: number }
);

export type CliFileSourceUpdateReceipt = DataWriteIdentity & {
  action: 'data-source.update-file'; kind: 'file'; sourceId: string; mode: 'append' | 'replace';
  sha256?: string; planHash?: string;
} & (
  { status: 'running'; uploadId: string } |
  { status: 'succeeded'; version: number; rowsBefore: number; rowsAdded: number; rowsAfter: number; rowsDuplicated: number }
);

export type CliDataWriteReceipt = CliFileSourceImportReceipt | CliFileSourceUpdateReceipt | DataWriteIdentity & {
  status: 'succeeded';
} & ({ action: 'data-model.create' | 'data-model.update' | 'data-model.create-query'; modelId: string; version: number }
  | { action: 'data-access.create' | 'data-access.create-query' } & CliDataAccessResult
  | { action: 'db-source.create'; sourceId: string; dbCode: string; connectionRevision: string }
  | { action: 'data-source.create' | 'data-source.update'; sourceId: string; kind: 'db' | 'file' | 'httpSource'; managementRevision: string });

type CliDataAccessResult = { accessId: string; accessCode: string; revision: string; managementRevision: string; enabled: boolean };
export type CliDataAccessView = {
  mode?: 'sql' | 'http';
  endpoint?: { id: string; name: string };
  name: string;
  remark: string | null;
  enabled: boolean;
  sourceType: string;
  source: string;
  table: string | null;
  folderId: string | null;
  resultType: string;
  fields: { name: string; alias: string | null; type: string | null }[];
  parameters: { name: string; required: boolean; type: string | null; hasDefault: boolean }[];
};

export type CliReleaseEffect =
  | { action: 'release.publish'; expectedCurrentReleaseId: string | null }
  | { action: 'release.restore-draft'; expectedRevision: number };

export type CliShareSettings = {
  releaseId: string;
  name: string | null;
  expireAt: string | null;
  maxVisits: number | null;
  hasPassword: boolean;
  active: boolean;
};
export type CliShareEffect =
  | { action: 'share.create'; next: CliShareSettings; protection: 'none' | 'set' }
  | { action: 'share.update'; shareId: string; before: CliShareSettings; next: CliShareSettings; protection: 'keep' | 'set' | 'clear'; linkCount: number }
  | { action: 'share.revoke'; shareId: string; before: CliShareSettings; linkCount: number };
export type CliCollaboratorView = {
  id: string;
  targetType: 'USER' | 'ROLE' | 'DEPT' | 'REGION';
  targetId: string;
  targetName: string;
  permission: 'VIEW' | 'EDIT';
  enabled: boolean;
  remark: string;
  roleGrantConfirmed?: boolean;
};
export type CliCollaboratorEffect =
  | { action: 'collaborator.grant'; before: CliCollaboratorView | null; next: CliCollaboratorView & { targetType: 'USER' | 'ROLE' }; roleMemberCount?: number }
  | { action: 'collaborator.revoke'; before: CliCollaboratorView };
export type CliPageDeleteEffect = {
  action: 'page.delete';
  pageUid: string;
  pageName: string;
  pageRole: string;
  isHome: boolean;
  expectedRevision: number;
};
export type CliProjectDeleteEffect = {
  action: 'project.delete';
  projectName: string;
  projectType: string;
  expectedRevision: number;
  impact: {
    pageCount: number;
    retainedReleaseCount: number;
    unreferencedReleaseCount: number;
    shareCount: number;
    templateCount: number;
    communityCount: number;
    legacyShareCount: number;
  };
};
export type CliAssetDeleteEffect = {
  action: 'asset.delete';
  assetId: string;
  assetKind: 'model' | 'resource';
  assetName: string;
  assetType: string;
  assetVersion: string | null;
  fileSize: number;
};
export type CliLibraryPublishEffect = {
  action: 'library.publish';
  libraryKind: CliLibraryKind;
  componentId: string;
  componentName: string;
  currentVersion: number;
  nextVersion: number;
};
export type CliCommunityListing = {
  title: string;
  description: string | null;
  coverImage: string | null;
  category: string | null;
  tags: string[];
  status: string;
  visibility: string;
  creatorName: string | null;
};
export type CliCommunitySubmitEffect = {
  action: 'community.submit';
  releaseId: string;
  before: (CliCommunityListing & { id: string }) | null;
  next: CliCommunityListing;
};
export type StoredCommunitySubmitEffect = CliCommunitySubmitEffect & {
  baselineHash: string;
  listing: { title: string; description?: string; category?: string; tags?: string[] };
};
export type CliTemplateListing = {
  name: string;
  description: string | null;
  coverImage: string | null;
  category: string | null;
  tags: string[];
  status: string;
  visibility: string;
  creatorName: string | null;
};
export type CliTemplateEffect = { releaseId: string; next: CliTemplateListing } & (
  | { action: 'template.create'; before: null }
  | { action: 'template.update'; templateId: string; before: CliTemplateListing }
);
type TemplateFields = { description?: string; coverImage?: string; category?: string; tags?: string[] };
export type StoredTemplateEffect = { baselineHash: string; releaseId: string; next: CliTemplateListing } & (
  | { action: 'template.create'; before: null; input: TemplateFields & { name: string; visibility?: 'LOGIN_VISIBLE' | 'PRIVATE' } }
  | { action: 'template.update'; templateId: string; before: CliTemplateListing; input: TemplateFields & { name?: string; status?: 'ENABLED' | 'DISABLED' } }
);
export type CliDataAccessUpdateEffect = {
  action: 'data-access.update'; accessId: string; accessCode: string;
  expectedRevision: string; before: CliDataAccessView; next: CliDataAccessView;
};
export type StoredDataAccessUpdateEffect = CliDataAccessUpdateEffect & {
  changes: import('zod').infer<typeof import('@w3d/contracts/schemas').cliDataAccessUpdatePlanSchema>['changes'];
  baselineHash: string;
};
export type CliDataAccessQueryEffect = Omit<CliDataAccessUpdateEffect, 'action'> & { action: 'data-access.configure-query' };
export type StoredDataAccessQueryEffect = CliDataAccessQueryEffect & {
  changes: import('zod').infer<typeof import('@w3d/contracts/schemas').cliDataAccessQueryPlanSchema>['changes'];
  baselineHash: string;
};
export type CliModelGraphView = {
  name: string;
  description: string | null;
  enabled: boolean;
  type: string;
  sourceId: string;
  sourceKind: string | null;
  database: string | null;
  groupId: string | null;
  table: string;
  joins: { type: string; table: string; column: string; fromTable: string; fromColumn: string }[];
  fields: { name: string; label: string | null; table: string; column: string; type: string | null; role: string; aggregation: string | null; calculated: boolean; visible: boolean }[];
  parameters: { name: string; type: string; required: boolean; hasDefault: boolean }[];
};
export type CliDataModelGraphUpdateEffect = {
  action: 'data-model.update-graph'; modelId: string; expectedVersion: number;
  before: CliModelGraphView; next: CliModelGraphView;
};
export type StoredDataModelGraphUpdateEffect = CliDataModelGraphUpdateEffect & {
  changes: import('zod').infer<typeof import('@w3d/contracts/schemas').cliDataModelGraphPlanSchema>['changes'];
  baselineHash: string;
};
export type CliQueryModelView = {
  name: string; description: string | null; enabled: boolean; type: string;
  sourceId: string; sourceKind: string | null; groupId: string | null;
  endpoint: { id: string; name: string } | null;
  fields: { name: string; label: string | null; column: string; type: string | null; visible: boolean }[];
  parameters: { name: string; type: string; required: boolean; hasDefault: boolean }[];
};
export type CliDataModelQueryEffect = {
  action: 'data-model.configure-query'; modelId: string; expectedVersion: number; statementChanged: boolean;
  before: CliQueryModelView; next: CliQueryModelView;
};
export type StoredDataModelQueryEffect = CliDataModelQueryEffect & {
  changes: import('zod').infer<typeof import('@w3d/contracts/schemas').cliDataModelQueryPlanSchema>['changes'];
  baselineHash: string;
};
export type FileSchemaChange = {
  tableName: string; sheetName: string; rowsBefore: number; inputRows: number;
  added: { field: string; type: string }[];
  removed: { field: string; type: string }[];
  changed: { field: string; before: string; after: string }[];
};
export type CliFileSchemaEffect = {
  action: 'file-source.schema-update'; sourceId: string; sourceName: string; expectedVersion: number;
  planHash: string; mode: 'append' | 'replace'; sheets: FileSchemaChange[];
  dependencies: { models: number; accesses: number; folders: number };
};
export type StoredFileSchemaEffect = CliFileSchemaEffect & { baselineHash: string };
export type CliDbConnectionEffect = {
  action: 'db-source.configure'; sourceId: string; sourceName: string; dbCode: string;
  dbType: string; profile: { id: string; name: string; dbType: string };
  changesTarget: boolean;
  dependencies: { models: number; accesses: number; shares: number; opaque: number; tables: number };
};
export type StoredDbConnectionEffect = CliDbConnectionEffect & {
  expectedRevision: string; profileRevision: string; baselineHash: string;
};
export type CliLibraryWriteReceipt = {
  action: 'library.create' | 'library.update';
  status: 'succeeded';
  operationId: string;
  libraryKind: CliLibraryKind;
  componentId: string;
  name: string;
  description: string | null;
  componentStatus: 'draft' | 'published' | 'archived';
  version: number;
  stateHash: string;
};
export type CliApprovalEffect = CliReleaseEffect | CliPageDeleteEffect
  | ((CliShareEffect | CliCollaboratorEffect | CliProjectDeleteEffect | CliAssetDeleteEffect) & { baselineHash?: string })
  | StoredCommunitySubmitEffect | StoredTemplateEffect | StoredDataAccessUpdateEffect | StoredDataAccessQueryEffect | StoredDataModelGraphUpdateEffect | StoredDataModelQueryEffect | StoredFileSchemaEffect | StoredDbConnectionEffect
  | (CliLibraryPublishEffect & { baselineHash: string; ownerId: string | null });

export type CliApprovalState = 'pending' | 'succeeded' | 'rejected' | 'cancelled' | 'expired' | 'failed';
export type CliApprovalReceipt = ((CliReleaseEffect | CliShareEffect | CliCollaboratorEffect | CliPageDeleteEffect | CliProjectDeleteEffect | CliAssetDeleteEffect | CliCommunitySubmitEffect | CliTemplateEffect | CliDataAccessUpdateEffect | CliDataAccessQueryEffect | CliDataModelGraphUpdateEffect | CliDataModelQueryEffect | CliFileSchemaEffect | CliDbConnectionEffect) & { projectId: string }
  | CliLibraryPublishEffect & { projectId: null }) & {
  status: CliApprovalState;
  operationId: string;
  approvalId: string;
  releaseId?: string;
  versionNo?: number;
  versionName?: string;
  expiresAt: string;
  reviewPath: string;
  resolvedAt?: string;
  result?: { currentPublishedReleaseId: string } | { draftRevision: number } | { shareId: string; publicPath?: string; active: boolean }
  | { collaboratorId: string; previousRevision: number; draftRevision: number }
  | { pageUid: string; previousRevision: number; draftRevision: number }
  | { assetId: string; assetKind: 'model' | 'resource'; cleanup: 'queued' }
  | { componentId: string; version: number; stateHash: string }
  | { communityId: string; releaseId: string; visibility: 'PUBLIC' }
  | { templateId: string; releaseId: string; status: string; visibility: string }
  | CliDataAccessResult
  | { modelId: string; version: number }
  | { sourceId: string; dbCode: string; connectionRevision: string }
  | { authorizedPlanHash: string }
  | { deleted: true; previousRevision: number };
  error?: {
    code: string;
    message: string;
    details?: { expectedRevision?: number; currentRevision?: number; expectedManagementRevision?: string; currentManagementRevision?: string; expectedCurrentReleaseId?: string | null; expectedReleaseId?: string; currentReleaseId?: string | null; pageUids?: string[]; expectedVersion?: number; currentVersion?: number };
  };
};

@Entity('cli_release_approvals')
@Index('IDX_cli_release_approvals_expiry', ['expiresAt'])
export class CliReleaseApproval {
  @PrimaryColumn({ type: 'varchar', length: 36 })
  id: string;

  @Column({ type: 'varchar', length: 36 })
  keyId: string;

  @Column({ type: 'varchar', length: 36 })
  familyId: string;

  @Column({ type: 'varchar', length: 36 })
  requesterId: string;

  @Column({ type: 'varchar', length: 36, nullable: true })
  projectId: string | null;

  @Column({ type: 'varchar', length: 36, nullable: true })
  releaseId: string | null;

  @Column({ type: 'json' })
  effect: CliApprovalEffect;

  @Column({ type: 'datetime', precision: 6 })
  expiresAt: Date;

  @Column({ type: 'varchar', length: 36, nullable: true })
  operationId: string | null;

  @Column({ type: 'varchar', length: 36, nullable: true })
  reviewerId: string | null;
}

export type CliExportProject = Pick<Project, 'id' | 'name' | 'description' | 'projectType' | 'config'>;
export type CliExportStatus = 'queued' | 'running' | 'succeeded' | 'failed' | 'cancelled';
export type CliResourceUploadReceipt = {
  action: 'asset.upload.resource';
  operationId: string;
  projectId: string;
} & (
  | { status: 'running'; stagedAssetId: string; reservationId: string; leaseUntil: number }
  | { status: 'succeeded'; assetId: string }
  | { status: 'failed'; error: { code: string; message: string } }
);
export type CliExportArtifact = {
  artifactId: string;
  fileName: string;
  contentType: 'application/zip' | 'application/json' | 'image/png';
  bytes: number;
  sha256: string;
  expiresAt: string;
};
export type CliExportReceipt = {
  action: 'export.start';
  status: CliExportStatus;
  operationId: string;
  projectId: string;
  format: 'project' | 'runtime';
  source: { kind: 'draft'; draftRevision: number } | { kind: 'release'; releaseId: string };
  artifact?: CliExportArtifact;
  warningCount?: number;
  error?: { code: string; message: string };
};

@Entity('cli_exports')
@Index('IDX_cli_exports_queue', ['status', 'leaseUntil', 'createdAt'])
@Index('IDX_cli_exports_family', ['familyId', 'status'])
@Index('IDX_cli_exports_expiry', ['expiresAt'])
export class CliExportJob {
  @PrimaryColumn({ type: 'varchar', length: 36 })
  id: string;

  @Column({ type: 'varchar', length: 36 })
  familyId: string;

  @Column({ type: 'varchar', length: 36 })
  keyId: string;

  @Column({ type: 'varchar', length: 36 })
  operationId: string;

  @Column({ type: 'varchar', length: 36 })
  projectId: string;

  @Column({ type: 'varchar', length: 16, default: 'export' })
  purpose: 'export' | 'runtime-capture';

  @Column({ type: 'varchar', length: 12 })
  status: CliExportStatus;

  @Column({ type: 'json', nullable: true })
  snapshot: CliExportProject | null;

  @Column({ type: 'varchar', length: 36, nullable: true })
  leaseToken: string | null;

  @Column({ type: 'datetime', precision: 6, nullable: true })
  leaseUntil: Date | null;

  @Column({ type: 'tinyint', unsigned: true, default: 0 })
  attempts: number;

  @Column({ type: 'datetime', precision: 6, nullable: true })
  expiresAt: Date | null;

  @CreateDateColumn({ type: 'datetime', precision: 6 })
  createdAt: Date;
}

@Entity('cli_operations')
@Index('UQ_cli_operations_plan', ['planId'], { unique: true })
@Index('IDX_cli_operations_file_import_cleanup', ['fileImportCleanupAt'])
export class CliOperation {
  @PrimaryColumn({ type: 'varchar', length: 36 })
  familyId: string;

  @PrimaryColumn({ type: 'varchar', length: 36 })
  operationId: string;

  @Column({ type: 'varchar', length: 36 })
  keyId: string;

  @Column({ type: 'varchar', length: 36, nullable: true })
  planId: string | null;

  @Column({ type: 'char', length: 64, nullable: true })
  requestHash: string | null;

  @Column({ type: 'json' })
  receipt: CliEditorPending | CliDraftReceipt | CliLifecycleReceipt | CliApprovalReceipt | CliExportReceipt | CliResourceUploadReceipt | CliLibraryWriteReceipt | CliDataWriteReceipt | RuntimeReceipt;

  @Column({ type: 'datetime', precision: 6, nullable: true, select: false })
  fileImportDeadline: Date | null;

  @Column({
    type: 'datetime', precision: 6, nullable: true, select: false, insert: false, update: false, generatedType: 'VIRTUAL',
    asExpression: "CASE WHEN JSON_UNQUOTE(JSON_EXTRACT(receipt, '$.action')) = 'data-source.import-file' AND JSON_UNQUOTE(JSON_EXTRACT(receipt, '$.status')) = 'running' THEN COALESCE(fileImportDeadline, TIMESTAMPADD(HOUR, 24, createdAt)) ELSE NULL END",
  })
  fileImportCleanupAt: Date | null;

  @CreateDateColumn({ type: 'datetime', precision: 6 })
  createdAt: Date;
}
