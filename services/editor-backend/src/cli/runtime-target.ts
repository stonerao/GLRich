import type { CliRuntimeCamera } from '@w3d/contracts/schemas';
import type { EntityManager } from 'typeorm';
import { ProjectRelease } from '../project-releases/entities/project-release.entity';
import { ProjectReleasePage } from '../project-releases/entities/project-release-page.entity';
import { embeddedScene, embeddedSceneDocument, isEmbeddedScene, readPageDocument, runtimeLayerSummary } from './page-document';
import { cliError } from './protocol';
import type { CliRuntimeSession, RuntimeTarget } from './runtime-session';
import { sceneCameraViewsForRuntime } from './scene-camera';
import { runtimeSceneComponentSummary, sceneComponents, standaloneScene } from './scene-document';

const record = (value: unknown): Record<string, unknown> => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
export const pageOf = (target: RuntimeTarget) => 'pageUid' in target ? target.pageUid : null;
export const sceneOf = (target: RuntimeTarget) => 'sceneId' in target ? target.sceneId : null;

export function sessionTarget({ releaseId, pageUid, sceneId }: CliRuntimeSession): RuntimeTarget {
  if (pageUid !== null) return sceneId === null ? { releaseId, pageUid } : { releaseId, pageUid, sceneId };
  return { releaseId, sceneId: 'standalone' };
}

export const sameTarget = (left: RuntimeTarget, right: RuntimeTarget) =>
  left.releaseId === right.releaseId && pageOf(left) === pageOf(right) && sceneOf(left) === sceneOf(right);

export async function requireRuntimePage(manager: EntityManager, projectId: string, releaseId: string, pageUid: string) {
  const page = await manager.findOne(ProjectReleasePage, { select: { pageUid: true }, where: { projectId, releaseId, pageUid } });
  if (page?.pageUid !== pageUid) throw cliError(404, 'RESOURCE_NOT_FOUND', '当前预览版本不存在该页面');
}

export async function runtimePageDocument(manager: EntityManager, projectId: string, releaseId: string, pageUid: string) {
  const page = await manager.findOne(ProjectReleasePage, { select: { pageUid: true, contentJson: true }, where: { projectId, releaseId, pageUid } });
  if (page?.pageUid !== pageUid) throw cliError(404, 'RESOURCE_NOT_FOUND', '当前预览版本不存在该页面');
  return readPageDocument(page.contentJson);
}

export async function runtimePageLayers(manager: EntityManager, projectId: string, releaseId: string, pageUid: string) {
  return (await runtimePageDocument(manager, projectId, releaseId, pageUid)).layers.map(runtimeLayerSummary);
}

export async function runtimeSceneDocument(manager: EntityManager, projectId: string, target: RuntimeTarget) {
  const pageUid = pageOf(target), sceneId = sceneOf(target), { releaseId } = target;
  if (!pageUid) {
    const release = await manager.findOne(ProjectRelease, { select: { configSnapshot: true }, where: { id: releaseId, projectId, projectType: '3d' } });
    return release ? standaloneScene(record(release.configSnapshot)).document : null;
  }
  const page = await manager.findOne(ProjectReleasePage, { select: { pageUid: true, contentJson: true }, where: { projectId, releaseId, pageUid } });
  if (page?.pageUid !== pageUid) return null;
  const layer = readPageDocument(page.contentJson).layers.find((item) => item.id === sceneId && isEmbeddedScene(item));
  if (!layer || embeddedScene(layer).kind !== 'embedded') return null;
  return embeddedSceneDocument(layer);
}

export async function runtimeVisibilityTargets(manager: EntityManager, projectId: string, target: RuntimeTarget) {
  if (!('sceneId' in target)) return runtimePageLayers(manager, projectId, target.releaseId, target.pageUid);
  const document = await runtimeSceneDocument(manager, projectId, target);
  if (!document) throw cliError(404, 'RESOURCE_NOT_FOUND', '当前预览版本不存在该独立三维场景');
  return sceneComponents(document).map(runtimeSceneComponentSummary);
}

export async function runtimeCameraViews(manager: EntityManager, projectId: string, target: RuntimeTarget) {
  const document = await runtimeSceneDocument(manager, projectId, target);
  return document ? sceneCameraViewsForRuntime(document) : null;
}

export function confirmsCamera(expected: CliRuntimeCamera, actual?: CliRuntimeCamera) {
  if (!actual) return false;
  const near = (value: number, other: number) => Math.abs(value - other) <= Math.max(1, Math.abs(value)) * 1e-6;
  return (!expected.projection || expected.projection === actual.projection) &&
    expected.position.every((value, axis) => near(value, actual.position[axis])) &&
    expected.lookAt.every((value, axis) => near(value, actual.lookAt[axis])) &&
    (['zoom', 'fov', 'orthographicSize'] as const).every((field) =>
      expected[field] === undefined || actual[field] !== undefined && near(expected[field], actual[field]));
}
