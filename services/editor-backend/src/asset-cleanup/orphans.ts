import { ConflictException } from '@nestjs/common';
import type { DataSource, EntityManager } from 'typeorm';
import { Project } from '../projects/entities/project.entity';
import { ProjectRelease } from '../project-releases/entities/project-release.entity';
import { Resource } from '../resources/entities/resource.entity';
import { Model } from '../models/entities/model.entity';
import {
  collectUnreferencedProjectReleases,
  lockPublicationSource,
} from '../projects/deletion';

export async function findOrphanProjectIds(
  manager: EntityManager,
  after: string,
  limit: number,
): Promise<string[]> {
  const rows: { projectId: string }[] = await manager.query(
    `SELECT orphan.projectId FROM (
      SELECT asset.projectId FROM resources asset
      LEFT JOIN projects source ON source.id = asset.projectId
      WHERE asset.scope = 'project' AND source.id IS NULL
      UNION
      SELECT asset.projectId FROM models asset
      LEFT JOIN projects source ON source.id = asset.projectId
      WHERE asset.scope = 'project' AND source.id IS NULL
        AND JSON_EXTRACT(asset.fileDetails, '$.cleanupCompletedAt') IS NULL
      UNION
      SELECT releaseRow.projectId FROM project_releases releaseRow
      LEFT JOIN projects source ON source.id = releaseRow.projectId
      WHERE source.id IS NULL
    ) orphan WHERE orphan.projectId > ? ORDER BY orphan.projectId LIMIT ?`,
    [after, limit],
  );
  return rows.map((row) => row.projectId);
}

export async function inspectOrphanProject(
  manager: EntityManager,
  projectId: string,
) {
  const resources = await manager.getRepository(Resource).find({
    where: { scope: 'project', projectId },
    select: { id: true, metadata: true },
  });
  const models = await manager.getRepository(Model).find({
    where: { scope: 'project', projectId },
    select: { id: true, fileDetails: true },
  });
  const metadata = [
    ...resources.map((asset) => asset.metadata || {}),
    ...models.map((asset) => asset.fileDetails || {}),
  ];
  return {
    projectId,
    sourceExists: await manager.getRepository(Project).existsBy({ id: projectId }),
    releases: await manager.getRepository(ProjectRelease).countBy({ projectId }),
    resources: resources.length,
    models: models.length,
    pinnedAssets: metadata.filter((value) => value.releasePins?.length).length,
    legacyProtectedAssets: metadata.filter(
      (value) => value.cleanupLegacyProtected,
    ).length,
    pendingAssets: metadata.filter((value) => value.cleanupPending).length,
    completedAssets: metadata.filter((value) => value.cleanupCompletedAt).length,
  };
}

export async function reconcileOrphanProject(
  dataSource: DataSource,
  projectId: string,
) {
  return dataSource.transaction('READ COMMITTED', async (manager) => {
    if (await lockPublicationSource(manager, projectId)) {
      throw new ConflictException('来源工程仍存在，请使用工程删除入口');
    }
    const before = await inspectOrphanProject(manager, projectId);
    await collectUnreferencedProjectReleases(manager, projectId);
    const after = await inspectOrphanProject(manager, projectId);
    return { before, after };
  });
}
