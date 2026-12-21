import { In, type EntityManager } from 'typeorm';
import { Project } from './entities/project.entity';
import { ProjectPage } from '../project-pages/entities/project-page.entity';
import { ProjectRelease } from '../project-releases/entities/project-release.entity';
import { ProjectReleasePage } from '../project-releases/entities/project-release-page.entity';
import { ProjectTemplate } from '../project-templates/entities/project-template.entity';
import { ProjectCommunityItem } from '../project-community/entities/project-community-item.entity';
import { ProjectShare } from '../project-shares/entities/project-share.entity';
import { Resource } from '../resources/entities/resource.entity';
import { Model } from '../models/entities/model.entity';
import type { TemplateAssetUseReference } from './template-asset-use.service';
import {
  reconcileLegacyCleanupProtection,
  requestAssetCleanup,
} from '../asset-cleanup/state';

export async function lockPublicationSource(
  manager: EntityManager,
  projectId: string,
) {
  const project = await manager
    .getRepository(Project)
    .findOne({ where: { id: projectId }, lock: { mode: 'pessimistic_write' } });
  if (!project) {
    // 源工程已删除时，以同一组版本行串行化最后引用回收，避免各自看到另一个旧引用。
    await manager.getRepository(ProjectRelease).find({
      where: { projectId },
      select: { id: true },
      order: { id: 'ASC' },
      lock: { mode: 'pessimistic_write' },
    });
  }
  return project;
}

export async function projectReleaseRetention(
  manager: EntityManager,
  projectId: string,
) {
  const releases = await manager
    .getRepository(ProjectRelease)
    .find({ where: { projectId } });
  const retained = new Set<string>();
  const templates = await manager
    .getRepository(ProjectTemplate)
    .find({ where: { projectId }, select: { id: true, releaseId: true }, order: { id: 'ASC' } });
  const community = await manager
    .getRepository(ProjectCommunityItem)
    .find({ where: { projectId }, select: { id: true, releaseId: true }, order: { id: 'ASC' } });
  const shares = await manager
    .getRepository(ProjectShare)
    .find({ where: { projectId }, select: { id: true, releaseId: true }, order: { id: 'ASC' } });
  [...templates, ...community, ...shares].forEach((reference) =>
    retained.add(reference.releaseId),
  );
  // 模板复制生成的许可还可能被独立三维副本使用，不能随根草稿一起删除。
  for (const release of releases) {
    const grant = release.configSnapshot?.templateAssetUseGrant?.payload;
    const consumers: string[] =
      grant?.projectIds?.filter((id: string) => id !== projectId) || [];
    if (
      consumers.length &&
      (await manager
        .getRepository(Project)
        .exists({ where: { id: In(consumers), userId: grant.createdBy } }))
    )
      retained.add(release.id);
  }
  return { releases, retained, templates, community, shares };
}

export async function collectUnreferencedProjectReleases(
  manager: EntityManager,
  projectId: string,
  deletingSource = false,
) {
  const source = await manager.getRepository(Project).findOne({ where: { id: projectId } });
  const collectAssets = deletingSource || !source;
  const { releases, retained } = await projectReleaseRetention(manager, projectId);
  const removed = releases.filter((release) => !retained.has(release.id));
  const removedIds = new Set(removed.map((release) => release.id));
  const dependencies = new Map<string, TemplateAssetUseReference>();
  const legacyReleaseIds = releases
    .filter(
      (release) =>
        retained.has(release.id) &&
        (!Array.isArray(release.configSnapshot?.assetDependencies) ||
          release.configSnapshot?.shares?.length),
    )
    .map((release) => release.id);
  const sourceHasLegacyShares = Boolean(source?.config?.shares?.length);
  for (const release of removed) {
    for (const reference of (release.configSnapshot?.assetDependencies ||
      []) as TemplateAssetUseReference[]) {
      const key =
        reference.kind === 'resource'
          ? `resource:${reference.resourceId}`
          : `model:${reference.modelId}`;
      dependencies.set(key, reference);
    }
  }
  const orphanAssets = new Map<
    string,
    { kind: 'model' | 'resource'; id: string }
  >();
  if (collectAssets) {
    for (const model of await manager.getRepository(Model).find({
      where: { scope: 'project', projectId },
      select: { id: true },
    }))
      orphanAssets.set(`model:${model.id}`, { kind: 'model', id: model.id });
    for (const resource of await manager.getRepository(Resource).find({
      where: { scope: 'project', projectId },
      select: { id: true },
    }))
      orphanAssets.set(`resource:${resource.id}`, {
        kind: 'resource',
        id: resource.id,
      });
  }
  // 版本解 pin 与私有孤立资产登记共用发布锁顺序，物理清理在提交后执行。
  const keys = [
    ...new Set([...dependencies.keys(), ...orphanAssets.keys()]),
  ].sort((left, right) => left.localeCompare(right));
  for (const key of keys) {
    const reference = dependencies.get(key);
    const orphan = orphanAssets.get(key);
    if (key.startsWith('resource:')) {
      const repository = manager.getRepository(Resource);
      const resource = await repository.findOne({
        where: {
          id:
            reference?.kind === 'resource' ? reference.resourceId : orphan!.id,
        },
        lock: { mode: 'pessimistic_write' },
      });
      if (resource) {
        resource.metadata = {
          ...resource.metadata,
          releasePins: (resource.metadata?.releasePins || []).filter(
            (id: string) => !removedIds.has(id),
          ),
        };
        const sourceDeleted =
          Boolean(orphan) ||
          (resource.scope === 'project' &&
            !(await manager
              .getRepository(Project)
              .existsBy({ id: resource.projectId })));
        if (sourceDeleted) {
          if (orphan)
            reconcileLegacyCleanupProtection(
              resource.metadata,
              legacyReleaseIds,
              sourceHasLegacyShares,
            );
          if (
            resource.metadata.reference &&
            resource.metadata.storage &&
            !resource.metadata.releasePins.length &&
            !resource.metadata.cleanupLegacyProtected
          )
            requestAssetCleanup(resource);
        }
        await repository.save(resource);
      }
    } else {
      const repository = manager.getRepository(Model);
      const model = await repository.findOne({
        where: {
          id: reference?.kind === 'model' ? reference.modelId : orphan!.id,
        },
        lock: { mode: 'pessimistic_write' },
      });
      if (model) {
        model.fileDetails = {
          ...model.fileDetails,
          releasePins: (model.fileDetails?.releasePins || []).filter(
            (id) => !removedIds.has(id),
          ),
        };
        const sourceDeleted =
          Boolean(orphan) ||
          (model.scope === 'project' &&
            !(await manager
              .getRepository(Project)
              .existsBy({ id: model.projectId })));
        if (sourceDeleted) {
          if (orphan)
            reconcileLegacyCleanupProtection(
              model.fileDetails,
              legacyReleaseIds,
              sourceHasLegacyShares,
            );
          if (
            model.fileDetails.reference &&
            model.fileDetails.storage &&
            !model.fileDetails.releasePins!.length &&
            !model.fileDetails.cleanupCompletedAt &&
            !model.fileDetails.cleanupLegacyProtected
          )
            requestAssetCleanup(model);
        }
        await repository.save(model);
      }
    }
  }
  if (removed.length) {
    await manager.delete(ProjectReleasePage, {
      releaseId: In([...removedIds]),
    });
    await manager.delete(ProjectRelease, { id: In([...removedIds]) });
  }
}

export async function removeProjectDraft(
  manager: EntityManager,
  projectId: string,
) {
  await collectUnreferencedProjectReleases(manager, projectId, true);
  await manager.delete(ProjectPage, { projectId });
  await manager.delete(Project, { id: projectId });
}
