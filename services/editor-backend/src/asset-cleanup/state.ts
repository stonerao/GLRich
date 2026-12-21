import { Model } from '../models/entities/model.entity';
import { Resource } from '../resources/entities/resource.entity';

export type CleanupKind = 'model' | 'resource';

export function reconcileLegacyCleanupProtection(
  metadata: Record<string, unknown>,
  releaseIds: string[],
  sourceHasLegacyShares: boolean,
) {
  if (sourceHasLegacyShares) {
    metadata.cleanupLegacyProtected = true;
    delete metadata.cleanupLegacyReleaseIds;
    return;
  }
  // 旧标记没有来源清单，不能据当前版本推断已丢失的旧分享配置。
  if (
    metadata.cleanupLegacyProtected &&
    !Array.isArray(metadata.cleanupLegacyReleaseIds)
  )
    return;
  if (releaseIds.length) {
    metadata.cleanupLegacyProtected = true;
    metadata.cleanupLegacyReleaseIds = releaseIds;
  } else {
    delete metadata.cleanupLegacyProtected;
    delete metadata.cleanupLegacyReleaseIds;
  }
}

export function requestAssetCleanup(asset: Model | Resource) {
  const metadata =
    asset instanceof Resource ? asset.metadata || {} : asset.fileDetails || {};
  const pending = {
    ...metadata,
    cleanupPending: true,
    cleanupAttempts: metadata.cleanupAttempts || 0,
    cleanupAfter: metadata.cleanupAfter || Date.now(),
  };
  if (asset instanceof Resource) {
    asset.status = 0;
    asset.metadata = pending;
  } else {
    asset.fileDetails = { ...pending, deleting: true };
  }
}
