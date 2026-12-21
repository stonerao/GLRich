import type { Repository } from 'typeorm';
import { Project } from './entities/project.entity';
import { assertPageLocksAllowProjectType, pageLockCutoff, preservePageLocks, snapshotPageLocks, type PageLockSnapshot } from './page-lock';
import { resolveProjectPermission } from './project-permission';

export type ConfigPatch = { path: string; value: unknown };
export type DraftUpdate = {
  config: any;
  draftUpdatedAt: Date;
  name?: string;
  description?: string;
  projectType?: string;
  configPatches?: ConfigPatch[];
  pageLock?: { index: number; sessionId: string };
  removePageIndex?: number;
  migrateStoredPages?: boolean;
  pageLockSnapshot?: PageLockSnapshot[];
};

export function configUpdate(patches: ConfigPatch[], removePageIndex?: number) {
  const parameters: Record<string, string> = {};
  const fields = patches.map(({ path, value }, index) => {
    parameters[`configPath${index}`] = path;
    parameters[`configValue${index}`] = JSON.stringify(value);
    return `:configPath${index}, CAST(:configValue${index} AS JSON)`;
  });
  const expression = `JSON_SET(COALESCE(\`config\`, JSON_OBJECT()), ${fields.join(', ')})`;
  if (removePageIndex !== undefined) parameters.removePagePath = `$.pages[${removePageIndex}]`;
  return {
    expression: () => removePageIndex === undefined ? expression : `JSON_REMOVE(${expression}, :removePagePath)`,
    parameters,
  };
}

// 授权由项目服务完成。角色成员资格、草稿版本和编辑锁在同一条 UPDATE 中再次约束。
export async function commitProjectDraft(
  repository: Repository<Project>,
  authorizedProject: Pick<Project, 'id' | 'userId' | 'projectType' | 'config' | 'draftRevision'>,
  userId: string,
  expectedRevision: number,
  draft: DraftUpdate,
) {
  const { id } = authorizedProject;
  const patches = draft.configPatches;
  const patch = patches?.length ? configUpdate(patches, draft.removePageIndex) : undefined;
  const genericPages = authorizedProject.projectType === '2d' && !patches?.length && !draft.pageLock && !draft.pageLockSnapshot;
  const pageLockSnapshot = genericPages ? snapshotPageLocks(authorizedProject.config) : draft.pageLockSnapshot;
  if (genericPages && Number(authorizedProject.draftRevision) === expectedRevision) {
    assertPageLocksAllowProjectType(authorizedProject.config, draft.projectType);
  }
  let config = genericPages && Number(authorizedProject.draftRevision) === expectedRevision
    ? preservePageLocks(id, authorizedProject.config, draft.config) : draft.config;
  if (authorizedProject.userId !== userId && !patches?.length) {
    const currentConfig = authorizedProject.config || {};
    const nextConfig = { ...config };
    for (const field of ['collaborators', 'shares', 'templateSource']) {
      if (Object.prototype.hasOwnProperty.call(currentConfig, field)) nextConfig[field] = currentConfig[field];
      else delete nextConfig[field];
    }
    config = nextConfig;
  }
  const query = repository
    .createQueryBuilder()
    .update(Project)
    .set({
      ...(draft.name !== undefined ? { name: draft.name } : {}),
      ...(draft.description !== undefined
        ? { description: draft.description }
        : {}),
      ...(draft.projectType !== undefined
        ? { projectType: draft.projectType }
        : {}),
      config: patch?.expression ?? config,
      // 版本发布不递增草稿版本，等待发布事务的保存仍应排在本次发布之后。
      draftUpdatedAt: () =>
        'CASE WHEN `publishTime` >= :draftChangedAt THEN TIMESTAMPADD(MICROSECOND, 1000, `publishTime`) ELSE :draftChangedAt END',
      draftRevision: () => '`draftRevision` + 1',
    })
    .where('id = :id', { id })
    .andWhere('draftRevision = :expectedRevision', { expectedRevision })
    .setParameter('draftChangedAt', new Date(draft.draftUpdatedAt));
  const directPermission = resolveProjectPermission(authorizedProject, userId, new Set());
  if (directPermission !== 'OWNER' && directPermission !== 'EDIT') {
    const roleIds = (authorizedProject.config?.collaborators || [])
      .filter((item: any) => item?.targetType === 'ROLE' && item.roleGrantConfirmed === true &&
        Number(item.status ?? 1) === 1 && item.permissionType === 'EDIT' && typeof item.targetId === 'string')
      .map((item: any) => item.targetId);
    query.andWhere(
      'EXISTS (SELECT 1 FROM `user_roles` project_membership INNER JOIN `roles` project_role ON project_role.id = project_membership.roleId AND project_role.status = 1 WHERE project_membership.userId = :actorId AND project_membership.roleId IN (:...editRoleIds))',
      { actorId: userId, editRoleIds: roleIds },
    );
  }
  // 首次迁移期间另一个会话可能已在同一草稿版本下拿锁并写入 pages。
  if (draft.migrateStoredPages) {
    query.andWhere("JSON_TYPE(JSON_EXTRACT(`config`, '$.pages')) IS NULL");
  }
  if (draft.pageLock) {
    const { index, sessionId } = draft.pageLock;
    const sessionMatches = "COALESCE(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(`config`, :lockSessionPath)), 'null'), '') = :lockSessionId";
    const recordedLock = "COALESCE(JSON_UNQUOTE(JSON_EXTRACT(`config`, :lockStatusPath)), '') = '1'";
    query.setParameters({
      lockSessionPath: `$.pages[${index}].lockSessionId`, lockSessionId: sessionId,
      lockStatusPath: `$.pages[${index}].lockStatus`,
    });
    if (sessionId) {
      query.andWhere(sessionMatches).andWhere(recordedLock).andWhere('JSON_UNQUOTE(JSON_EXTRACT(`config`, :lockUserPath)) = :lockUserId', {
        lockUserPath: `$.pages[${index}].lockUserId`, lockUserId: userId,
      });
    } else {
      const activeLock = `(${recordedLock} AND COALESCE(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(\`config\`, :lockTimePath)), 'null'), '') > :lockCutoff)`;
      const legacyOwner = "JSON_UNQUOTE(JSON_EXTRACT(`config`, :lockUserPath)) = :lockUserId";
      query.andWhere(`((${sessionMatches} AND ${legacyOwner}) OR NOT ${activeLock})`, {
        lockUserPath: `$.pages[${index}].lockUserId`, lockUserId: userId,
        lockTimePath: `$.pages[${index}].lockTime`, lockCutoff: pageLockCutoff(),
      });
    }
  }
  pageLockSnapshot?.forEach((lock) => {
    const { index } = lock;
    const fields = [
      { name: 'lockStatus', value: lock.status, fallback: '0' },
      { name: 'lockUserId', value: lock.userId, fallback: '' },
      { name: 'lockSessionId', value: lock.sessionId, fallback: '' },
      { name: 'lockTime', value: lock.time, fallback: '' },
    ];
    fields.forEach((field) => {
      const pathKey = `snapshotPath${index}${field.name}`;
      const valueKey = `snapshotValue${index}${field.name}`;
      query.andWhere(`COALESCE(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(\`config\`, :${pathKey})), 'null'), '${field.fallback}') = :${valueKey}`, {
        [pathKey]: `$.pages[${index}].${field.name}`, [valueKey]: field.value,
      });
    });
  });
  if (patch) query.setParameters(patch.parameters);
  const result = await query.execute();

  return { committed: result.affected === 1, checkedLocks: Boolean(draft.pageLock || draft.migrateStoredPages || pageLockSnapshot?.length) };
}
