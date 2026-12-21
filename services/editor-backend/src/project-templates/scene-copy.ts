import { BadRequestException, ConflictException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import type { EntityManager } from 'typeorm';
import { Project } from '../projects/entities/project.entity';
import { ProjectRelease } from '../project-releases/entities/project-release.entity';
import type { ProjectsService } from '../projects/projects.service';
import type { ResourceReference } from '../resources/storage/types';
import type { ModelDependency } from '../models/storage/types';

export type TemplateAsset = ResourceReference | ModelDependency;
export type TemplateSceneCopy = {
  projectId: string;
  releaseId: string;
  name: string;
  scene: Record<string, any>;
  hash: string;
  options: Record<string, any>[];
};

export function templateHash(value: unknown): string {
  const canonical = (item: any): any => {
    if (Array.isArray(item)) return item.map(canonical);
    if (!item || typeof item !== 'object') return item;
    return Object.fromEntries(Object.keys(item).sort().map((key) => [key, canonical(item[key])]));
  };
  return createHash('sha256').update(JSON.stringify(canonical(value))).digest('hex');
}

export function templateAssetKey(reference: TemplateAsset): string {
  return reference.kind === 'resource'
    ? `resource:${reference.resourceId}:${reference.version}:${reference.role}:${reference.sha256}`
    : `model:${reference.modelId}:${reference.version}:${reference.filename}:${reference.role}:${reference.sha256}`;
}

export function assertTemplateAssetGraph(actual: TemplateAsset[], frozen: unknown): void {
  const allowed = new Set(Array.isArray(frozen) ? frozen.map(templateAssetKey) : []);
  if (actual.some((reference) => !allowed.has(templateAssetKey(reference))))
    throw new ConflictException('模板资源不属于固定发布依赖，或版本已变化；请重新发布模板');
}

export function templateSceneOptions(value: unknown): Record<string, any>[] {
  const options: Record<string, any>[] = [];
  const visit = (item: any) => {
    if (!item || typeof item !== 'object') return;
    if (Array.isArray(item)) { item.forEach(visit); return; }
    if ([item.type, item.key, item.chartConfig?.key].includes('W3DEditor') && item.option?.projectSource) {
      const { projectSource: source, projectData: scene } = item.option;
      if (!source.projectId || !['draft', 'published', 'release'].includes(source.kind) ||
        (!source.releaseId && (source.kind !== 'draft' || !/^\d+:.+/.test(source.revision || ''))) ||
        !scene || (!scene.scene && !Array.isArray(scene.components)))
        throw new BadRequestException('模板三维组件缺少固定来源版本或工程快照');
      options.push(item.option);
    }
    for (const [key, child] of Object.entries(item)) {
      if (!['projectData', 'projectSource'].includes(key)) visit(child);
    }
  };
  visit(value);
  return options;
}

export async function authorizeTemplateReferences(
  manager: EntityManager,
  options: Record<string, any>[],
  projects: ProjectsService,
  userId: string,
): Promise<void> {
  for (const option of options) {
    const source = option.projectSource;
    const project = await manager.getRepository(Project).findOne({
      where: { id: source.projectId }, lock: { mode: 'pessimistic_read' },
    });
    if (!project || !(await projects.getCurrentUserPermission(project, userId, false, manager, true)))
      throw new BadRequestException('引用原场景需要当前用户具有该三维项目读取权限');
    if (project.projectType !== '3d') throw new BadRequestException('模板引用来源必须为三维项目');
    if (source.releaseId) {
      const release = await manager.getRepository(ProjectRelease).findOne({
        where: { id: source.releaseId, projectId: project.id },
      });
      if (!release || release.projectType !== '3d')
        throw new BadRequestException('模板引用的三维固定发布版本不存在');
      const scene = release.configSnapshot?.w3dProjectData ?? release.configSnapshot?.projectData ?? release.configSnapshot;
      if (templateHash(scene) !== templateHash(option.projectData))
        throw new ConflictException('模板内嵌三维快照与引用的发布版本不一致');
      if (source.kind === 'release') {
        source.kind = 'published';
        source.revision = source.releaseId;
      }
    }
  }
}

export function attachCopiedSceneSource(copy: TemplateSceneCopy, saved: Project): void {
  const updatedAt = saved.updatedAt instanceof Date ? saved.updatedAt.toISOString() : String(saved.updatedAt || '');
  if (!updatedAt || !Number.isInteger(saved.draftRevision))
    throw new ConflictException('三维副本未返回实际保存版本');
  for (const option of copy.options) {
    option.projectSource = {
      projectId: saved.id,
      projectName: saved.name,
      kind: 'draft',
      revision: `${saved.draftRevision}:${updatedAt}`,
      releaseId: '',
      versionName: '已保存草稿',
      syncedAt: updatedAt,
    };
  }
}

export function clearTemplateOwnership(config: Record<string, any>): void {
  for (const key of ['templateSource', 'builtinKey', 'templateVersion', 'collaborators', 'templateCreation', 'templateAssetUseGrant']) delete config[key];
}
