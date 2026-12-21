import { ConflictException } from '@nestjs/common';
import { In, type EntityManager } from 'typeorm';
import { Model } from '../models/entities/model.entity';
import { ProjectPage } from '../project-pages/entities/project-page.entity';
import { Project } from '../projects/entities/project.entity';
import { ProjectRelease } from '../project-releases/entities/project-release.entity';
import type { Resource } from '../resources/entities/resource.entity';

type Reference = { id: string; kind: 'resource' | 'model'; urls: Set<string> };

function contains(value: unknown, target: Reference, key = ''): boolean {
  if (typeof value === 'string') {
    if (key === 'contentJson' && value.trim()) {
      try { return contains(JSON.parse(value), target); } catch (error) {
        if (!(error instanceof SyntaxError)) throw error;
        return false;
      }
    }
    if (value === target.id && (target.kind === 'model' ? key === 'modelId' : key === 'resourceId' || key === 'fontId')) return true;
    const path = value.split(/[?#]/, 1)[0].replace(/^https?:\/\/[^/]+/i, '');
    if (target.urls.has(path)) return true;
    const prefix = target.kind === 'model' ? '/models/' : '/w3d-api/resources/';
    return path.startsWith(`${prefix}${target.id}/`);
  }
  if (Array.isArray(value)) return value.some(item => contains(item, target));
  return Boolean(value && typeof value === 'object' &&
    Object.entries(value).some(([field, child]) => contains(child, target, field)));
}

export function assetReference(asset: Model | Resource): Reference {
  return asset instanceof Model
    ? { id: asset.id, kind: 'model', urls: new Set([...(asset.modelFiles || []), ...(asset.thumbnails || [])]) }
    : { id: asset.id, kind: 'resource', urls: new Set([asset.fileUrl, asset.thumbnailUrl || asset.fileUrl]) };
}

export async function assertAssetRemovable(manager: EntityManager, asset: Model | Resource, project: Project | null) {
  const model = asset instanceof Model;
  if (project && (model ? !asset.fileDetails?.deleting : asset.status === 1)) {
    await assertAssetUnusedInDraft(manager, project, assetReference(asset));
  }
  const assetMetadata = model ? asset.fileDetails : asset.metadata;
  await assertAssetUnpinned(manager, asset.projectId, assetMetadata?.releasePins);
  if (asset.scope === 'public' && (model ? !asset.fileDetails?.deleting : asset.status === 1) &&
      await isAssetUsedInOtherDrafts(manager, asset.projectId, assetReference(asset))) {
    throw new ConflictException({ code: 'ASSET_IN_USE_OTHER_PROJECT', message: '公共资源正在工程草稿中使用' });
  }
}

export async function isAssetUsedInOtherDrafts(manager: EntityManager, projectId: string, target: Reference) {
  const terms = [target.id, ...[...target.urls].filter((url) => url && !url.includes(target.id))];
  const candidates = (columns: string[]) => columns.flatMap((column) =>
    terms.map((_, index) => `INSTR(${column}, :term${index}) > 0`)).join(' OR ');
  const params = Object.fromEntries(terms.map((term, index) => ['term' + index, term]));
  const batchSize = 20;
  let after = '';
  while (true) {
    const rows = await manager.getRepository(Project).createQueryBuilder('p')
      .select(['p.id', 'p.config']).where('p.id <> :projectId AND p.id > :after', { projectId, after })
      .andWhere('(' + candidates(['CAST(p.config AS CHAR)']) + ')', params)
      .orderBy('p.id', 'ASC').take(batchSize).getMany();
    if (rows.some((project) => contains(project.config, target))) return true;
    if (rows.length < batchSize) break;
    after = rows[rows.length - 1].id;
  }
  after = '';
  while (true) {
    const rows = await manager.getRepository(ProjectPage).createQueryBuilder('p')
      .select(['p.id', 'p.contentJson', 'p.backgroundImage'])
      .where('p.projectId <> :projectId AND p.id > :after', { projectId, after })
      .andWhere('(' + candidates(['p.contentJson', 'p.backgroundImage']) + ')', params)
      .orderBy('p.id', 'ASC').take(batchSize).getMany();
    if (rows.some((page) => contains(page, target))) return true;
    if (rows.length < batchSize) return false;
    after = rows[rows.length - 1].id;
  }
}

export async function assertAssetUnusedInDraft(
  manager: EntityManager,
  project: Project,
  target: Reference,
) {
  const { pages, ...rest } = (project.config || {}) as Record<string, unknown>;
  const configPages = Array.isArray(pages) ? pages : [];
  const storedPages = await manager.getRepository(ProjectPage).find({
    where: { projectId: project.id },
    select: { id: true, pageName: true, contentJson: true, backgroundImage: true },
  });
  for (const page of [...configPages, ...storedPages]) {
    if (contains(page, target)) {
      throw new ConflictException({ code: 'ASSET_IN_USE', message: `资源正在页面「${page.pageName || '未命名'}」中使用，请先移除引用并保存` });
    }
  }
  if (contains(rest, target)) {
    throw new ConflictException({ code: 'ASSET_IN_USE', message: '资源正在项目草稿中使用，请先移除引用并保存' });
  }
}

export async function assertAssetUnpinned(
  manager: EntityManager,
  projectId: string,
  releasePins?: string[],
) {
  if (!releasePins?.length) return;
  const releases = await manager.getRepository(ProjectRelease).find({
    where: { id: In(releasePins), projectId },
    select: { versionName: true },
    order: { versionNo: 'desc' },
    take: 3,
  });
  const versions = releases.map(({ versionName }) => `「${versionName}」`).join('、');
  throw new ConflictException({
    code: 'ASSET_RELEASE_PINNED',
    message: versions ? `资源被发布版本 ${versions} 引用，不能删除` : '资源被发布版本引用，不能删除',
  });
}
