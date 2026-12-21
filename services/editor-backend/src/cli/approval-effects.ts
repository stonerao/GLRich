import type { CliApprovalEffect, CliApprovalReceipt, CliAssetDeleteEffect, CliCollaboratorEffect, CliPageDeleteEffect, CliProjectDeleteEffect, CliShareEffect, StoredDataAccessUpdateEffect, StoredDataAccessQueryEffect, StoredDataModelGraphUpdateEffect, StoredDataModelQueryEffect, StoredDbConnectionEffect, StoredFileSchemaEffect, StoredTemplateEffect } from './entities';

export type StoredShareEffect = CliShareEffect & { baselineHash?: string };
export type StoredCollaboratorEffect = CliCollaboratorEffect & { baselineHash?: string };
export type StoredProjectDeleteEffect = CliProjectDeleteEffect & { baselineHash?: string };
export type StoredAssetDeleteEffect = CliAssetDeleteEffect & { baselineHash?: string };
export const isShareEffect = (effect: { action: string }): effect is StoredShareEffect =>
  effect.action === 'share.create' || effect.action === 'share.update' || effect.action === 'share.revoke';
export const isCollaboratorEffect = (effect: { action: string }): effect is StoredCollaboratorEffect =>
  effect.action === 'collaborator.grant' || effect.action === 'collaborator.revoke';
export const isPageDeleteEffect = (effect: { action: string }): effect is CliPageDeleteEffect => effect.action === 'page.delete';
export const isProjectDeleteEffect = (effect: { action: string }): effect is StoredProjectDeleteEffect => effect.action === 'project.delete';
export const isAssetDeleteEffect = (effect: { action: string }): effect is StoredAssetDeleteEffect => effect.action === 'asset.delete';
export const isDataAccessUpdateEffect = (effect: { action: string }): effect is StoredDataAccessUpdateEffect => effect.action === 'data-access.update';
export const isDataAccessQueryEffect = (effect: { action: string }): effect is StoredDataAccessQueryEffect => effect.action === 'data-access.configure-query';
export const isDataModelGraphUpdateEffect = (effect: { action: string }): effect is StoredDataModelGraphUpdateEffect => effect.action === 'data-model.update-graph';
export const isDataModelQueryEffect = (effect: { action: string }): effect is StoredDataModelQueryEffect => effect.action === 'data-model.configure-query';
export const isFileSchemaEffect = (effect: { action: string }): effect is StoredFileSchemaEffect => effect.action === 'file-source.schema-update';
export const isDbConnectionEffect = (effect: { action: string }): effect is StoredDbConnectionEffect => effect.action === 'db-source.configure';
export const isTemplateEffect = (effect: { action: string }): effect is StoredTemplateEffect =>
  effect.action === 'template.create' || effect.action === 'template.update';
export function isCompletedProjectDelete(receipt: CliApprovalReceipt): receipt is CliApprovalReceipt & CliProjectDeleteEffect {
  return receipt.action === 'project.delete' && receipt.status === 'succeeded' && Boolean(receipt.result && 'deleted' in receipt.result && receipt.result.deleted);
}
export const isOwnerApproval = (effect: { action: string }) =>
  isCollaboratorEffect(effect) || isShareEffect(effect) || isProjectDeleteEffect(effect) || isTemplateEffect(effect) || isDataAccessUpdateEffect(effect) ||
  isDataAccessQueryEffect(effect) || isDataModelGraphUpdateEffect(effect) || isDataModelQueryEffect(effect) ||
  isFileSchemaEffect(effect) || isDbConnectionEffect(effect) || effect.action === 'community.submit';

export const approvalScope = (effect: { action: string }) =>
  isAssetDeleteEffect(effect) ? 'asset:manage' : isProjectDeleteEffect(effect) ? 'project:delete' : isPageDeleteEffect(effect) ? 'draft:write'
    : isCollaboratorEffect(effect) ? 'collaborator:manage' : isShareEffect(effect) ? 'share:manage'
      : isTemplateEffect(effect) ? 'template:manage' : isDataAccessUpdateEffect(effect) ? 'data-access:manage'
        : isDataAccessQueryEffect(effect) ? 'data-access:query-definition'
          : isDataModelGraphUpdateEffect(effect) ? 'data:manage' : isDataModelQueryEffect(effect) ? 'data:query-definition'
          : isFileSchemaEffect(effect) ? 'data:source-schema' : isDbConnectionEffect(effect) ? 'data:source-connection'
          : effect.action === 'community.submit' ? 'community:submit' : 'release:manage';
export const approvalProjectScope = (effect: { action: string }) =>
  isOwnerApproval(effect) || isPageDeleteEffect(effect) || isAssetDeleteEffect(effect) ? approvalScope(effect) : 'project:read';
export const approvalReviewSection = (effect: { action: string }) =>
  effect.action === 'library.publish' ? 'library-approvals' : isAssetDeleteEffect(effect) ? 'asset-approvals' : isProjectDeleteEffect(effect) ? 'project-approvals' : isPageDeleteEffect(effect) ? 'page-approvals'
    : isCollaboratorEffect(effect) ? 'collaborators' : isShareEffect(effect) ? 'shares' : 'releases';

export function describeEffect(effect: CliApprovalEffect) {
  if (isDbConnectionEffect(effect)) {
    const { expectedRevision: _expectedRevision, profileRevision: _profileRevision, baselineHash: _baselineHash, ...view } = effect;
    return view;
  }
  if (isDataAccessUpdateEffect(effect) || isDataAccessQueryEffect(effect) || isDataModelGraphUpdateEffect(effect) || isDataModelQueryEffect(effect)) {
    const { baselineHash: _baselineHash, changes: _changes, ...view } = effect;
    return view;
  }
  if (isTemplateEffect(effect)) {
    const { baselineHash: _baselineHash, input: _input, ...view } = effect;
    return view;
  }
  if (effect.action === 'community.submit') {
    const { baselineHash: _baselineHash, listing: _listing, ...view } = effect;
    return view;
  }
  if (effect.action === 'library.publish') {
    const { baselineHash: _baselineHash, ownerId: _ownerId, ...view } = effect;
    return view;
  }
  if (!('baselineHash' in effect)) return effect;
  const { baselineHash: _baselineHash, ...view } = effect;
  return view;
}
