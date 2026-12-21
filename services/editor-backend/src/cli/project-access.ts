import { Injectable } from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';
import { Project } from '../projects/entities/project.entity';
import { ProjectsService } from '../projects/projects.service';
import { CliDataAuthority } from './data-authority';
import type { CliCredential, CliScope } from './entities';
import { cliError } from './protocol';

const editScopes = new Set<CliScope>(['draft:write', 'asset:write', 'resource:upload', 'asset:manage', 'release:create', 'release:manage', 'export:read', 'runtime:control', 'runtime:capture']);
const ownerScopes = {
  'share:manage': '管理分享', 'collaborator:manage': '管理协作者', 'project:delete': '删除工程', 'community:submit': '提交社区作品',
  'template:manage': '维护用户模板',
  'data:manage': '维护数据模型',
  'data:query-definition': '配置 SQL 和 API 数据模型',
  'data-access:manage': '维护数据接入',
  'data-access:query-definition': '配置 SQL 和 HTTP 数据接入',
  'data:source-manage': '维护数据源',
  'data:source-import': '导入文件来源',
  'data:source-update': '更新文件来源数据',
  'data:source-schema': '调整文件来源表结构',
  'data:source-connection': '配置数据库来源连接',
};

/**
 * @deprecated 逐 Key 的 scope 授权已取消：CLI 的能力等于签发账号的实时权限。
 * 保留函数仅用于标注调用点的语义——工程内权限由 `CliProjectAccess.require` 强制，
 * 账号级权限由 `CliDataAuthority`(datamanagement:manage)、`CliLibraryAuthority` 等各自强制。
 */
export function requireCliScope(_key: CliCredential, _scope: CliScope) {}

/** @deprecated 工程白名单已取消，工程可见性由账号实时协作关系决定，见 `CliProjectAccess.require`。 */
export function requireCliProjectScope(_key: CliCredential, _id: string, _scope: CliScope) {}

@Injectable()
export class CliProjectAccess {
  constructor(
    private readonly dataSource: DataSource,
    private readonly projects: ProjectsService,
    private readonly dataAuthority: CliDataAuthority,
  ) {}

  async require(
    key: CliCredential, id: string, scope: Exclude<CliScope, 'project:create'> = 'project:read',
    manager: EntityManager = this.dataSource.manager, lock = false,
  ) {
    const project = await manager.getRepository(Project).findOne({
      where: { id }, ...(lock ? { lock: { mode: 'pessimistic_write' as const } } : {}),
    });
    if (!project || project.config?.templateSource) {
      throw cliError(404, 'RESOURCE_NOT_FOUND', '工程不存在或不可见');
    }
    const permission = await this.projects.getCurrentUserPermission(project, key.userId, false, manager, lock);
    if (!permission) throw cliError(404, 'RESOURCE_NOT_FOUND', '工程不存在或不可见');
    if (Object.hasOwn(ownerScopes, scope) && permission !== 'OWNER') {
      throw cliError(403, 'CLI_SCOPE_DENIED', '只有工程所有者可以' + ownerScopes[scope as keyof typeof ownerScopes]);
    }
    if (scope === 'data:manage' || scope === 'data-access:manage' || scope === 'data-access:query-definition' || scope === 'data:source-manage' || scope === 'data:source-import' ||
        scope === 'data:source-update' || scope === 'data:source-schema' || scope === 'data:source-connection' || scope === 'data:query-definition') {
      await this.dataAuthority.assertManager(key.userId);
    }
    if (editScopes.has(scope) && permission !== 'OWNER' && permission !== 'EDIT') {
      throw cliError(403, 'CLI_SCOPE_DENIED', '账号没有该工程的编辑权限');
    }
    return project;
  }
}
