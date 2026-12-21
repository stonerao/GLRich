import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import type { ProjectsService } from '../../../projects/projects.service';
import type { ProjectRelease } from '../../../project-releases/entities/project-release.entity';
import type { UsersService } from '../../../users/users.service';
import { Role } from '../../../roles/entities/role.entity';
import { In, Repository } from 'typeorm';
import type { CollaboratorPermission, CollaboratorTargetType, CompatCollaborator } from './types';
import { getCollaborators } from './document';

export class ProjectCollaboration {
  constructor(
    private readonly projectsService: ProjectsService,
    private readonly usersService: UsersService,
    private readonly projectReleaseRepository: Repository<ProjectRelease>,
  ) {}

  async addCollaborator(
    userId: string,
    payload: {
      projectId: string;
      targetType: CollaboratorTargetType;
      targetIds?: string[];
      targetId?: string;
      permissionType?: CollaboratorPermission;
      remark?: string;
      rejectExisting?: boolean;
      confirmRoleGrant?: boolean;
    },
  ) {
    const project = await this.projectsService.findOneByIdAndUser(payload.projectId, userId);
    const config = (project.config || {}) as Record<string, any>;
    const list = getCollaborators(project);
    const targetIds = payload.targetIds?.length
      ? payload.targetIds
      : payload.targetId
        ? [payload.targetId]
        : [];

    if (!targetIds.length) {
      throw new BadRequestException('请选择协作者目标');
    }

    let roles = new Map<string, Role>();
    if (payload.targetType === 'ROLE') {
      if (payload.confirmRoleGrant !== true) throw new BadRequestException('请确认授予所选角色项目权限');
      const ids = [...new Set(targetIds)];
      const found = await this.projectReleaseRepository.manager.getRepository(Role).find({ where: { id: In(ids), status: 1 } });
      if (found.length !== ids.length) throw new BadRequestException('部分角色不存在或已停用');
      roles = new Map(found.map((role) => [role.id, role]));
    }

    if (payload.rejectExisting && targetIds.some((targetId) => list.some(
      (item) => item.targetType === payload.targetType && item.targetId === targetId,
    ))) {
      throw new ConflictException('协作者列表已变化，请刷新后重试');
    }

    const now = new Date().toISOString();
    const currentUser = await this.usersService.findById(userId);
    const invitedByName = currentUser?.nickname || currentUser?.username || '系统';

    targetIds.forEach((targetId) => {
      const targetName = roles.get(targetId)?.roleName || this.resolveTargetName(payload.targetType, targetId);
      const existed = list.find(
        (item) => item.targetType === payload.targetType && item.targetId === targetId,
      );
      if (existed) {
        existed.permissionType = payload.permissionType || existed.permissionType;
        existed.permissionTypeName = this.resolvePermissionName(existed.permissionType);
        existed.status = 1;
        existed.remark = payload.remark || existed.remark;
        if (payload.targetType === 'ROLE') {
          existed.roleGrantConfirmed = true;
          existed.targetName = targetName;
        }
        return;
      }

      list.push(this.withCollaboratorGrant({
        targetType: payload.targetType,
        targetId,
        targetName,
        permissionType: payload.permissionType || 'VIEW',
        remark: payload.remark || '',
      }, undefined, {
        id: globalThis.crypto.randomUUID(),
        projectId: payload.projectId,
        invitedBy: userId,
        invitedByName,
        createTime: now,
      }));
    });

    await this.projectsService.update(project.id, userId, {
      config: {
        ...config,
        collaborators: list,
        updateTime: now,
      },
    }, Number(project.draftRevision));
  }

  async removeCollaborator(userId: string, id: string, projectId?: string) {
    const project = await this.findProjectByCollaboratorId(userId, id, projectId);
    const list = getCollaborators(project).filter((item) => item.id !== id);
    await this.projectsService.update(project.id, userId, {
      config: {
        ...(project.config || {}),
        collaborators: list,
        updateTime: new Date().toISOString(),
      },
    }, Number(project.draftRevision));
  }

  async updateCollaboratorPermission(
    userId: string,
    id: string,
    permissionType: CollaboratorPermission,
    projectId?: string,
  ) {
    const project = await this.findProjectByCollaboratorId(userId, id, projectId);
    const list = getCollaborators(project);
    const target = list.find((item) => item.id === id);
    if (!target) {
      throw new NotFoundException('协作者不存在');
    }
    target.permissionType = permissionType;
    target.permissionTypeName = this.resolvePermissionName(permissionType);

    await this.projectsService.update(project.id, userId, {
      config: {
        ...(project.config || {}),
        collaborators: list,
        updateTime: new Date().toISOString(),
      },
    }, Number(project.draftRevision));
  }

  async updateCollaboratorStatus(userId: string, id: string, status: number, projectId?: string, confirmRoleGrant = false) {
    const project = await this.findProjectByCollaboratorId(userId, id, projectId);
    const list = getCollaborators(project);
    const target = list.find((item) => item.id === id);
    if (!target) {
      throw new NotFoundException('协作者不存在');
    }
    if (target.targetType === 'ROLE' && status === 1) {
      if (!confirmRoleGrant) throw new BadRequestException('请确认启用该角色的项目权限');
      const role = await this.projectReleaseRepository.manager.getRepository(Role).findOne({ where: { id: target.targetId, status: 1 } });
      if (!role) throw new BadRequestException('角色不存在或已停用');
      target.roleGrantConfirmed = true;
      target.targetName = role.roleName;
    }
    target.status = status;

    await this.projectsService.update(project.id, userId, {
      config: {
        ...(project.config || {}),
        collaborators: list,
        updateTime: new Date().toISOString(),
      },
    }, Number(project.draftRevision));
  }

  async listCollaborators(userId: string, projectId: string) {
    const project = await this.projectsService.findOneByIdAndUser(projectId, userId);
    return getCollaborators(project);
  }

  withCollaboratorGrant(
    record: Pick<CompatCollaborator, 'targetType' | 'targetId' | 'targetName' | 'permissionType' | 'remark'>,
    existing: CompatCollaborator | undefined,
    invitation: Pick<CompatCollaborator, 'id' | 'projectId' | 'invitedBy' | 'invitedByName' | 'createTime'>,
  ): CompatCollaborator {
    return {
      ...invitation,
      ...existing,
      ...record,
      targetTypeName: this.resolveTargetTypeName(record.targetType),
      permissionTypeName: this.resolvePermissionName(record.permissionType),
      status: 1,
      ...(record.targetType === 'ROLE' ? { roleGrantConfirmed: true } : {}),
    };
  }

  async getCollaboratorOptions(types?: string, userId?: string, projectId?: string) {
    const typeSet = new Set(
      (types || 'REGION,DEPT,ROLE,USER')
        .split(',')
        .map((item) => item.trim().toUpperCase())
        .filter(Boolean),
    );

    if (typeSet.has('ROLE')) {
      if (!userId || !projectId) throw new BadRequestException('获取角色选项需要指定所属项目');
      await this.projectsService.findOneByIdAndUser(projectId, userId);
    }
    const users = typeSet.has('USER') ? await this.usersService.findAll() : [];
    const roles = typeSet.has('ROLE')
      ? await this.projectReleaseRepository.manager.getRepository(Role).find({ where: { status: 1 }, order: { createdAt: 'ASC' } })
      : [];
    return {
      regions: typeSet.has('REGION')
        ? [
            { id: 'region-default', name: '默认区域' },
            { id: 'region-north', name: '华北区域' },
          ]
        : [],
      departments: typeSet.has('DEPT')
        ? [
            { id: 'dept-rd', name: '研发部' },
            { id: 'dept-ops', name: '运维部' },
          ]
        : [],
      roles: roles.map((role) => ({ id: role.id, name: role.roleName, extra: role.roleCode })),
      users: typeSet.has('USER')
        ? users.map((item) => ({
            id: item.id,
            name: item.nickname || item.username,
            extra: item.username,
          }))
        : [],
    };
  }

  private resolveTargetTypeName(type: CollaboratorTargetType) {
    if (type === 'REGION') return '区域';
    if (type === 'DEPT') return '部门';
    if (type === 'ROLE') return '角色';
    return '用户';
  }

  private resolvePermissionName(type: CollaboratorPermission) {
    return type === 'EDIT' ? '可编辑' : '只读';
  }

  private resolveTargetName(type: CollaboratorTargetType, targetId: string) {
    if (type === 'REGION') return `区域-${targetId}`;
    if (type === 'DEPT') return `部门-${targetId}`;
    if (type === 'ROLE') return `角色-${targetId}`;
    return `用户-${targetId}`;
  }

  private async findProjectByCollaboratorId(userId: string, collaboratorId: string, projectId?: string) {
    if (projectId) {
      const project = await this.projectsService.findOneByIdAndUser(projectId, userId);
      if (!getCollaborators(project).some((item) => item.id === collaboratorId)) {
        throw new NotFoundException('协作者不存在');
      }
      return project;
    }
    const projects = await this.projectsService.findAllByUser(userId);
    const matches = projects.filter((item) => getCollaborators(item).some((c) => c.id === collaboratorId));
    if (matches.length > 1) {
      throw new ConflictException('协作者标识对应多个项目，请在目标项目中重新操作');
    }
    if (!matches.length) {
      throw new NotFoundException('协作者不存在');
    }
    return this.projectsService.findOneByIdAndUser(matches[0].id, userId);
  }
}
