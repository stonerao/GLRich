import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { DataAccess } from '../data-access/entities/data-access.entity';
import { supportsFixedDataAccess } from '../data-access/runtime-reference';
import { ProjectRelease } from '../project-releases/entities/project-release.entity';
import { ProjectReleasePage } from '../project-releases/entities/project-release-page.entity';
import { projectRequestHash } from '../projects/project-creation-requests';
import { assertRevision, pages } from './draft-target';
import type { CliCredential } from './entities';
import { embeddedScene, embeddedSceneDocument, isEmbeddedScene, readPageDocument } from './page-document';
import { paginate, type Pagination } from './pagination';
import { CliProjectAccess } from './project-access';
import { cliError } from './protocol';
import { sceneComponents, standaloneScene } from './scene-document';

type DataRecord = Record<string, unknown>;
type AccessReference = { id: string; accessCode: string };
type Usage = {
  kind: 'page-component' | 'page-analysis-query' | 'page-pond' | 'camera-gateway' | 'scene-component' | 'scene-public-source' | 'scene-alarm';
  pageUid?: string; sceneId?: string; componentId?: string; bindingId?: string;
  matchedBy: 'id' | 'code';
};
type UsageQuery = Pagination & (
  | { mode: 'draft'; expectedRevision?: number }
  | { mode: 'release'; releaseId: string }
);

const record = (value: unknown): DataRecord => value && typeof value === 'object' && !Array.isArray(value) ? value as DataRecord : {};
const records = (value: unknown): DataRecord[] => Array.isArray(value) ? value.map(record) : [];
const text = (value: unknown): string => typeof value === 'string' ? value.trim() : '';

function collectUsages(access: AccessReference) {
  const items = new Map<string, Usage>();
  const linkedScenes: { pageUid: string; sceneId: string }[] = [];
  const add = (location: Omit<Usage, 'matchedBy'>, id: unknown, code: unknown) => {
    const referenceId = text(id);
    const matchedBy = referenceId ? 'id' : 'code';
    if (referenceId ? referenceId !== access.id : text(code) !== access.accessCode) return;
    const item: Usage = { ...location, matchedBy };
    items.set(projectRequestHash(item), item);
  };
  function scene(document: DataRecord, location: { sceneId: string; pageUid?: string }) {
    const publicSources = records(record(document.dataSourceConfig).publicDataSources);
    const publicAccess = (sourceId: unknown) => publicSources.find(source => sourceId && source.id === sourceId && source.mode === 'data-access');
    for (const source of publicSources) {
      if (source.mode === 'data-access' && text(source.id)) {
        add({ ...location, kind: 'scene-public-source', bindingId: text(source.id) }, source.accessId, source.accessCode);
      }
    }
    for (const component of sceneComponents(document)) {
      for (const source of records(record(component.dataBinding).sources)) {
        if (source.mode !== 'data-access' && source.mode !== 'public-source') continue;
        const linked = source.mode === 'public-source' ? publicAccess(source.publicSourceId) : source;
        if (linked && text(source.id)) {
          add({ ...location, kind: 'scene-component', componentId: component.id, bindingId: text(source.id) }, linked.accessId, linked.accessCode);
        }
      }
    }
    const alarms = Array.isArray(document.alarmRules) ? document.alarmRules : record(document.alarmRules).rules;
    for (const rule of records(alarms)) {
      if (!text(rule.id)) continue;
      const target = { ...location, kind: 'scene-alarm' as const, bindingId: text(rule.id) };
      if (!rule.sourceMode || rule.sourceMode === 'data-source') add(target, undefined, rule.sourceId);
      if (rule.sourceMode === 'public-source') {
        const linked = publicAccess(rule.sourceId);
        if (linked) add(target, linked.accessId, linked.accessCode);
      }
    }
  }
  function request(value: unknown, location: Omit<Usage, 'matchedBy'>) {
    const entry = record(value);
    if (Number(entry.requestDataType) !== 4) return;
    const config = record(entry.dataAccessConfig);
    add(location, record(config.fixedBinding).id, config.accessCode || entry.requestDataAccessCode);
  }
  function page(pageUid: string, content?: string) {
    const { document, layers } = readPageDocument(content);
    const ponds = records(record(document.requestGlobalConfig).requestDataPond);
    for (const pond of ponds) {
      if (text(pond.dataPondId)) request(pond.dataPondRequestConfig, { kind: 'page-pond', pageUid, bindingId: text(pond.dataPondId) });
    }
    for (const layer of layers) {
      const { component, id: componentId } = layer;
      const current = record(component.request);
      const pondId = text(current.requestDataPondId);
      const location = { kind: 'page-component' as const, pageUid, componentId };
      if (Number(current.requestDataType) === 2 && pondId) {
        const pond = ponds.find(entry => entry.dataPondId === pondId);
        request(pond?.dataPondRequestConfig, { ...location, bindingId: pondId });
      } else request(current, location);
      const query = record(record(component.option).biQuery);
      if (query.enabled === true) add({ ...location, kind: 'page-analysis-query' }, query.accessId, query.accessCode);
      if (layer.type === 'CameraGateway') {
        const gateway = record(record(record(component.option).cameraGateway).access);
        add({ ...location, kind: 'camera-gateway' }, gateway.accessId, gateway.accessCode);
      }
      if (isEmbeddedScene(layer)) {
        const sceneId = componentId;
        if (embeddedScene(layer).kind === 'reference') linkedScenes.push({ pageUid, sceneId });
        scene(embeddedSceneDocument(layer), { pageUid, sceneId });
      }
    }
  }
  return { items, linkedScenes, scene, page };
}

function assertUsageType(type: string) {
  if (type !== '2d' && type !== '3d') throw cliError(409, 'PROJECT_TYPE_UNSUPPORTED', '该工程类型尚未接入数据使用检查');
}

@Injectable()
export class CliDataAccessUsage {
  constructor(private readonly db: DataSource, private readonly projects: CliProjectAccess) {}

  async inspect(key: CliCredential, projectId: string, accessId: string, query: UsageQuery) {
    const project = await this.projects.require(key, projectId, 'data:read');
    const missing = () => cliError(404, 'RESOURCE_NOT_FOUND', '数据接入不存在或不可见');
    if (project.userId !== key.userId) throw missing();
    const access = await this.db.getRepository(DataAccess).findOneBy({ id: accessId, ownerId: key.userId });
    if (!access || !supportsFixedDataAccess(access)) throw missing();
    const coverage = collectUsages(access);
    let target: { mode: 'draft'; draftRevision: number } | { mode: 'release'; releaseId: string };
    let projectType = project.projectType;
    if (query.mode === 'draft') {
      assertUsageType(projectType);
      if (query.expectedRevision !== undefined) assertRevision(project, query.expectedRevision);
      target = { mode: 'draft', draftRevision: project.draftRevision };
      if (projectType === '3d') coverage.scene(standaloneScene(project.config ?? {}).document, { sceneId: 'standalone' });
      else for (const page of pages(project)) coverage.page(page.pageUid!, page.contentJson);
    } else {
      const release = await this.db.getRepository(ProjectRelease).findOne({
        where: { id: query.releaseId, projectId }, select: ['id', 'projectType', 'configSnapshot'],
      });
      if (!release) throw cliError(404, 'RESOURCE_NOT_FOUND', '找不到该工程的版本快照');
      target = { mode: 'release', releaseId: release.id };
      projectType = release.projectType;
      assertUsageType(projectType);
      if (projectType === '3d') coverage.scene(standaloneScene(release.configSnapshot ?? {}).document, { sceneId: 'standalone' });
      else {
        const storedPages = await this.db.getRepository(ProjectReleasePage).find({
          where: { projectId, releaseId: release.id }, select: ['pageUid', 'contentJson'],
        });
        for (const page of storedPages) coverage.page(page.pageUid, page.contentJson);
      }
    }
    const result = paginate([...coverage.items], query, ([cursor]) => cursor);
    return { projectId, accessId, ...target, projectType, enabled: access.status === 1,
      items: result.items.map(([, item]) => item), nextCursor: result.nextCursor, total: coverage.items.size, linkedScenes: coverage.linkedScenes };
  }
}
