import type { Repository } from 'typeorm';
import { BadRequestException, ConflictException } from '@nestjs/common';
import { ProjectPage } from '../project-pages/entities/project-page.entity';
import type { Project } from './entities/project.entity';

const projectFields = [
  'id', 'name', 'description', 'projectType', 'userId',
  'currentPublishedReleaseId', 'latestReleaseId', 'draftUpdatedAt',
  'draftRevision', 'publishTime', 'createdAt', 'updatedAt',
];
const summaryConfigFields = [
  'projectCode', 'coverImage', 'theme', 'defaultWidth', 'defaultHeight',
  'responsiveEnabled', 'responsiveProfiles', 'status', 'isPublic',
  'updateTime', 'publishTime', 'pageFolders', 'collaborators', 'templateSource',
];

function configFieldsSql(fields: string[]) {
  return fields.map((field) => `'${field}', JSON_EXTRACT(project.config, '$.${field}')`).join(', ');
}

export type ProjectListCandidate = Pick<
  Project,
  'id' | 'name' | 'projectType' | 'userId' | 'currentPublishedReleaseId' | 'createdAt' | 'updatedAt' | 'config' | 'draftRevision'
>;

export function readProjectSummaries(
  repository: Repository<Project>,
  candidatesOnly: true,
  ids?: string[],
): Promise<ProjectListCandidate[]>;
export function readProjectSummaries(
  repository: Repository<Project>,
  candidatesOnly?: false,
  ids?: string[],
): Promise<Array<Project & { pageCount: number }>>;
export async function readProjectSummaries(
  repository: Repository<Project>,
  candidatesOnly = false,
  ids?: string[],
) {
  // 页面内容和三维场景不参与列表计算，直接在数据库投影摘要。
  const selectedConfigFields = candidatesOnly
    ? ['status', 'collaborators', 'templateSource']
    : summaryConfigFields;
  const selectedFields = candidatesOnly
    ? ['id', 'name', 'projectType', 'userId', 'currentPublishedReleaseId', 'createdAt', 'updatedAt', 'draftRevision']
    : projectFields;
  const configSql = `JSON_OBJECT(${configFieldsSql(selectedConfigFields)})`;
  const query = repository.createQueryBuilder('project')
    .select(selectedFields.map((field) => `project.${field} AS ${field}`))
    .addSelect(configSql, 'config');
  if (!candidatesOnly) {
    query.addSelect(`CASE
      WHEN JSON_TYPE(JSON_EXTRACT(project.config, '$.pages')) = 'ARRAY' THEN JSON_LENGTH(project.config, '$.pages')
      WHEN project.projectType = '2d' AND JSON_TYPE(JSON_EXTRACT(project.config, '$.pages')) IS NULL
        THEN (SELECT COUNT(*) FROM project_pages legacy_page WHERE legacy_page.projectId = project.id)
      ELSE 0 END`, 'pageCount');
  }
  if (ids) query.where('project.id IN (:...ids)', { ids });
  const rows = await query.getRawMany<Project & { pageCount?: number }>();

  return rows.map((row) => ({
    ...row,
    config: typeof row.config === 'string' ? JSON.parse(row.config) : row.config,
    ...(!candidatesOnly ? { pageCount: Number(row.pageCount) } : {}),
  }));
}

const lockFields = ['id', 'pageUid', 'lockStatus', 'lockSessionId', 'lockUserId', 'lockUsername', 'lockTime'];

function pageConfigSql(locksOnly: boolean) {
  const fields = locksOnly ? ['collaborators', 'templateSource'] : [...summaryConfigFields, 'projectDataSources'];
  const columns = locksOnly
    ? lockFields.map((field) => `${field} JSON PATH '$.${field}'`).join(', ')
    : "doc JSON PATH '$'";
  const page = locksOnly
    ? `JSON_OBJECT(${lockFields.map((field) => `'${field}', p.${field}`).join(', ')})`
    : "JSON_REMOVE(p.doc, '$.contentJson')";
  // JSON_ARRAYAGG 不保证顺序。保留原始序号，避免锁补丁写入错误的页面。
  return `JSON_OBJECT(${configFieldsSql(fields)}, 'pages',
    CASE WHEN JSON_TYPE(JSON_EXTRACT(project.config, '$.pages')) = 'ARRAY' THEN (
      SELECT JSON_OBJECTAGG(p.idx, ${page})
      FROM JSON_TABLE(project.config, '$.pages[*]' COLUMNS(idx FOR ORDINALITY, ${columns})) p
    ) END)`;
}

const lockConfig = pageConfigSql(true);
const detailConfig = pageConfigSql(false);
const sharedCount = `CASE WHEN JSON_TYPE(JSON_EXTRACT(project.config, '$.sharedComponents')) = 'ARRAY'
  THEN JSON_LENGTH(project.config, '$.sharedComponents') ELSE 0 END`;

export type EditorProjection = 'locks' | 'shared' | 'save' | 'directory' | { knownContentRevision: string };
export type EditorProject = Project & {
  pageContentsOmitted?: number;
  sharedComponentCount?: number;
  pageStorageType?: string | null;
  pagesFromTable?: boolean;
};

// 只有完全缺少 pages 才使用旧表。空数组代表用户已清空，历史行不能复活。
export async function loadStoredPages(repository: Repository<Project>, project: EditorProject) {
  if (project.projectType !== '2d') return;
  if (Object.hasOwn(project.config ?? {}, 'pages')) {
    if (!Array.isArray(project.config.pages)) throw new BadRequestException('项目页面配置无效');
    return;
  }
  const rows = await repository.manager.getRepository(ProjectPage).find({
    where: { projectId: project.id },
    order: { sortOrder: 'ASC', createdAt: 'ASC' },
  });
  if (!rows.length) return;
  const pages = rows.map(({ createdAt, updatedAt, projectId: _projectId, lockTime, ...page }) => ({
    ...page, createTime: createdAt.toISOString(), updateTime: updatedAt.toISOString(), status: 0,
    lockTime: lockTime?.toISOString() ?? '',
  }));
  project.config = { ...project.config, pages };
  project.pagesFromTable = true;
  project.pageContentsOmitted = 0;
}

export function legacyPagePatches(project: EditorProject) {
  if (!project.pagesFromTable) return [];
  const pages = project.config.pages as ProjectPage[];
  if (pages.some((page) => Number(page.lockStatus) === 1)) {
    throw new ConflictException({ code: 'PAGE_LOCK_CONFLICT', message: '旧版页面仍有编辑锁，请先解除后再迁移' });
  }
  return [{ path: '$.pages', value: pages }];
}

export async function readEditorProject(
  repository: Repository<Project>,
  id: string,
  selection: EditorProjection,
  forUpdate = false,
) {
  const query = repository.createQueryBuilder('project')
    .select(projectFields.map((field) => `project.${field} AS ${field}`))
    .where('project.id = :id', { id });
  if (forUpdate) query.setLock('pessimistic_write');
  const projection = selection === 'shared' || selection === 'locks' ? lockConfig : detailConfig;
  let omitContents = '1';
  if (selection === 'shared' || selection === 'save') {
    // 公共组件需要跨页统计和同步。普通保存只需要目录，目标正文由请求提供。
    omitContents = "COALESCE(JSON_LENGTH(project.config, '$.sharedComponents'), 0) = 0";
  } else if (typeof selection === 'object') {
    // 在同一条查询内比较版本与读取正文，避免检查后恰好有新草稿提交。
    omitContents = 'CAST(GREATEST(project.draftRevision, 1) AS BINARY) = CAST(:knownContentRevision AS BINARY)';
    query.setParameter('knownContentRevision', selection.knownContentRevision);
  }
  if (selection === 'directory' || typeof selection === 'object') query.addSelect(sharedCount, 'sharedComponentCount');
  const configSql = selection === 'locks' || selection === 'directory' ? projection : `CASE WHEN ${omitContents} THEN ${projection} ELSE project.config END`;
  const project = await query.addSelect(omitContents, 'pageContentsOmitted')
    .addSelect("JSON_TYPE(JSON_EXTRACT(project.config, '$.pages'))", 'pageStorageType')
    .addSelect(configSql, 'config').getRawOne<EditorProject>();
  if (!project) return null;
  if (typeof project.config === 'string') project.config = JSON.parse(project.config);
  if (Number(project.pageContentsOmitted) === 1) {
    if (project.pageStorageType === 'ARRAY') project.config.pages = Object.values(project.config.pages ?? {});
    else if (project.pageStorageType == null) delete project.config.pages;
  }
  return project;
}
