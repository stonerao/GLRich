import { Injectable } from '@nestjs/common';
import type { cliCollaboratorActionPlanSchema } from '@w3d/contracts/schemas';
import { randomUUID } from 'node:crypto';
import { DataSource, type EntityManager } from 'typeorm';
import type { z } from 'zod';
import { ApiCompatProjectService, type CompatCollaborator } from '../api-compat/services/api-compat-project.service';
import { projectRequestHash } from '../projects/project-creation-requests';
import type { Project } from '../projects/entities/project.entity';
import { ProjectsService } from '../projects/projects.service';
import { Role } from '../roles/entities/role.entity';
import { UserRole } from '../user-roles/entities/user-role.entity';
import { User } from '../users/entities/user.entity';
import type { StoredCollaboratorEffect } from './approval-effects';
import type { CliCollaboratorView, CliCredential } from './entities';
import { CliProjectAccess } from './project-access';
import { paginate, type Pagination } from './pagination';
import { cliError } from './protocol';

type GrantInput = Extract<z.infer<typeof cliCollaboratorActionPlanSchema>, { action: 'collaborator.grant' }>;
const accountName = (user: Pick<User, 'nickname' | 'username'>) => user.nickname || user.username;

function collaboratorView(row: CompatCollaborator): CliCollaboratorView {
  return {
    id: row.id, targetId: row.targetId, targetType: row.targetType, targetName: row.targetName,
    permission: row.permissionType, enabled: Number(row.status ?? 1) === 1, remark: row.remark ?? '',
    ...(row.targetType === 'ROLE' ? { roleGrantConfirmed: row.roleGrantConfirmed === true } : {}),
  };
}

@Injectable()
export class CliCollaborators {
  constructor(
    private readonly db: DataSource,
    private readonly access: CliProjectAccess,
    private readonly projects: ProjectsService,
    private readonly projectApi: ApiCompatProjectService,
  ) {}

  async list(key: CliCredential, projectId: string, query: Pagination) {
    const project = await this.access.require(key, projectId, 'collaborator:manage');
    return { ...paginate(this.projectApi.getCollaborators(project).map(collaboratorView), query, (row) => row.id), draftRevision: project.draftRevision };
  }

  async targets(key: CliCredential, projectId: string, { type, match, limit, cursor }: Pagination & { type: 'USER' | 'ROLE'; match: string }) {
    const project = await this.access.require(key, projectId, 'collaborator:manage');
    if (type === 'USER') {
      const rows = await this.db.getRepository(User).createQueryBuilder('u')
        .select(['u.id', 'u.nickname', 'u.username'])
        .where('u.status = 1 AND u.id <> :owner AND (u.id = :match OR u.username = :match OR u.nickname = :match)', { owner: project.userId, match })
        .andWhere('u.id > :cursor', { cursor: cursor ?? '' })
        .orderBy('u.id', 'ASC').take(limit + 1).getMany();
      return this.targetPage(rows.map((row) => ({ id: row.id, name: accountName(row), type })), limit);
    }
    const rows = await this.db.getRepository(Role).createQueryBuilder('r')
      .select(['r.id', 'r.roleName', 'r.roleCode'])
      .where('r.status = 1 AND (r.id = :match OR r.roleName = :match OR r.roleCode = :match)', { match })
      .andWhere('r.id > :cursor', { cursor: cursor ?? '' })
      .orderBy('r.id', 'ASC').take(limit + 1).getMany();
    return this.targetPage(rows.map((row) => ({ id: row.id, name: row.roleName, code: row.roleCode, type })), limit);
  }

  async plan(manager: EntityManager, project: Project, input: z.infer<typeof cliCollaboratorActionPlanSchema>): Promise<StoredCollaboratorEffect> {
    const rows = this.projectApi.getCollaborators(project);
    if (input.action === 'collaborator.revoke') {
      const existing = rows.find((row) => row.id === input.collaboratorId);
      if (!existing) throw cliError(404, 'RESOURCE_NOT_FOUND', '该工程中没有找到协作者记录');
      return { action: input.action, before: collaboratorView(existing), baselineHash: projectRequestHash(rows) };
    }
    const subject = await this.subject(manager, project, input.targetType, input.targetId);
    const existing = rows.find((row) => row.targetType === input.targetType && row.targetId === input.targetId);
    return {
      action: input.action, before: existing ? collaboratorView(existing) : null,
      next: {
        id: existing?.id ?? randomUUID(), targetId: input.targetId, targetType: input.targetType,
        targetName: subject.name, permission: input.permission, enabled: true,
        remark: input.remark ?? existing?.remark ?? '',
        ...(input.targetType === 'ROLE' ? { roleGrantConfirmed: true } : {}),
      },
      ...(subject.members ? { roleMemberCount: subject.members.length } : {}),
      baselineHash: projectRequestHash({ rows, subject }),
    };
  }

  async assertBaseline(manager: EntityManager, project: Project, effect: StoredCollaboratorEffect) {
    const rows = this.projectApi.getCollaborators(project);
    const current = effect.action === 'collaborator.grant'
      ? { rows, subject: await this.subject(manager, project, effect.next.targetType, effect.next.targetId) }
      : rows;
    if (projectRequestHash(current) !== effect.baselineHash) {
      throw cliError(409, 'COLLABORATOR_BASELINE_CONFLICT', '协作者或授权目标已变化，请重新预检');
    }
  }

  async apply(manager: EntityManager, project: Project, ownerId: string, effect: StoredCollaboratorEffect) {
    const rows = this.projectApi.getCollaborators(project);
    const now = new Date().toISOString();
    const collaboratorId = effect.action === 'collaborator.grant' ? effect.next.id : effect.before.id;
    const existing = rows.find((row) => row.id === collaboratorId);
    const collaborators = rows.filter((row) => row.id !== collaboratorId);
    if (effect.action === 'collaborator.grant') {
      const owner = await manager.getRepository(User).findOne({
        where: { id: ownerId }, select: ['id', 'nickname', 'username'],
      });
      const { targetType, targetId, targetName, permission, remark } = effect.next;
      const record = this.projectApi.withCollaboratorGrant({ targetType, targetId, targetName, permissionType: permission, remark }, existing, {
        id: collaboratorId, projectId: project.id, invitedBy: ownerId, invitedByName: owner ? accountName(owner) : '系统', createTime: now,
      });
      if (existing) collaborators.splice(rows.indexOf(existing), 0, record);
      else collaborators.push(record);
    }
    const previousRevision = Number(project.draftRevision);
    const updated = await this.projects.updateInTransaction(manager, project, ownerId, {
      config: { ...(project.config || {}), collaborators, updateTime: now },
    }, previousRevision);
    return { collaboratorId, previousRevision, draftRevision: updated.draftRevision };
  }

  private async subject(manager: EntityManager, project: Project, type: GrantInput['targetType'], id: string) {
    if (type === 'USER') {
      if (id === project.userId) throw cliError(400, 'INVALID_ARGUMENT', '工程所有者已有完整权限');
      const user = await manager.getRepository(User).findOne({
        where: { id, status: 1 }, select: ['id', 'nickname', 'username'], lock: { mode: 'pessimistic_read' },
      });
      if (user?.id !== id) throw cliError(404, 'COLLABORATOR_TARGET_UNAVAILABLE', '用户不存在或已停用');
      return { name: accountName(user) };
    }
    const role = await manager.getRepository(Role).findOne({
      where: { id, status: 1 }, select: ['id', 'roleName', 'roleCode'], lock: { mode: 'pessimistic_write' },
    });
    if (role?.id !== id) throw cliError(404, 'COLLABORATOR_TARGET_UNAVAILABLE', '角色不存在或已停用');
    // 角色锁与新增成员互斥，成员行锁与移除成员互斥。
    const members = await manager.getRepository(UserRole).createQueryBuilder('m')
      .select(['m.id', 'm.userId']).where('m.roleId = :id', { id })
      .orderBy('m.userId', 'ASC').setLock('pessimistic_read').getMany();
    return { name: role.roleName, code: role.roleCode, members: members.map((member) => member.userId) };
  }

  private targetPage<T extends { id: string }>(rows: T[], limit: number) {
    const items = rows.slice(0, limit);
    return { items, nextCursor: rows.length > limit ? items[items.length - 1].id : null };
  }
}
