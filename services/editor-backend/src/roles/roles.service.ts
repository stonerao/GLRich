import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'crypto';
import { In, Repository, type EntityManager } from 'typeorm';
import { Permission } from '../permissions/entities/permission.entity';
import { PermissionsService } from '../permissions/permissions.service';
import { RolePermission } from '../role-permissions/entities/role-permission.entity';
import { UserRole } from '../user-roles/entities/user-role.entity';
import { User } from '../users/entities/user.entity';
import { Role } from './entities/role.entity';

@Injectable()
export class RolesService {
  constructor(
    @InjectRepository(Role)
    private readonly roleRepository: Repository<Role>,
    @InjectRepository(Permission)
    private readonly permissionRepository: Repository<Permission>,
    @InjectRepository(UserRole)
    private readonly userRoleRepository: Repository<UserRole>,
    @InjectRepository(RolePermission)
    private readonly rolePermissionRepository: Repository<RolePermission>,
    private readonly permissionsService: PermissionsService,
  ) {}

  async list(query: Record<string, any>) {
    const current = Number(query.page || 1) || 1;
    const size = Number(query.size || 10) || 10;

    const qb = this.roleRepository.createQueryBuilder('r');
    if (query.roleName) {
      qb.andWhere('r.roleName LIKE :roleName', {
        roleName: `%${query.roleName}%`,
      });
    }
    if (query.status !== undefined && query.status !== null && query.status !== '') {
      qb.andWhere('r.status = :status', { status: Number(query.status) });
    }

    qb.orderBy('r.createdAt', 'DESC')
      .skip((current - 1) * size)
      .take(size);

    const [records, total] = await qb.getManyAndCount();
    return {
      current,
      size,
      total,
      pages: Math.ceil(total / size),
      records: records.map((item) => this.toRoleVO(item)),
    };
  }

  async simpleList() {
    const roles = await this.roleRepository.find({
      where: { status: 1 },
      order: { createdAt: 'ASC' },
    });
    return roles.map((item) => this.toRoleVO(item));
  }

  async detail(id: string, manager?: EntityManager) {
    const roles = manager?.getRepository(Role) ?? this.roleRepository;
    const role = await roles.findOne({ where: { id } });
    if (!role) {
      throw new NotFoundException('Role not found');
    }

    const permissions =
      manager?.getRepository(RolePermission) ?? this.rolePermissionRepository;
    const rolePermissions = await permissions.find({
      where: { roleId: id },
    });

    return {
      ...this.toRoleVO(role),
      permissionIds: rolePermissions.map((item) => item.permissionId),
    };
  }

  async create(body: any) {
    const roleName = String(body.roleName || '').trim();
    const roleCode = String(body.roleCode || '').trim();
    if (!roleName) {
      throw new BadRequestException('Role name is required');
    }
    if (!roleCode) {
      throw new BadRequestException('Role code is required');
    }

    return this.roleRepository.manager.transaction(async (manager) => {
      const roles = manager.getRepository(Role);
      if (await roles.findOne({ where: { roleCode } })) {
        throw new BadRequestException('Role code already exists');
      }
      const role = await roles.save(
        roles.create({
          id: randomUUID(),
          roleName,
          roleCode,
          description: body.description || null,
          status: body.status === 0 ? 0 : 1,
          isSystem: 0,
        }),
      );
      await this.syncRolePermissions(role.id, body.permissionIds || [], manager);
      return this.detail(role.id, manager);
    });
  }

  async update(body: any) {
    if (!body.id) throw new BadRequestException('Role id is required');

    return this.roleRepository.manager.transaction(async (manager) => {
      const roles = manager.getRepository(Role);
      const role = await roles.findOne({
        where: { id: body.id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!role) {
        throw new NotFoundException('Role not found');
      }

      const roleName = String(body.roleName || role.roleName).trim();
      const roleCode = String(body.roleCode || role.roleCode).trim();
      if (!roleName) {
        throw new BadRequestException('Role name is required');
      }
      if (!roleCode) {
        throw new BadRequestException('Role code is required');
      }

      const duplicated = await roles.findOne({ where: { roleCode } });
      if (duplicated && duplicated.id !== role.id) {
        throw new BadRequestException('Role code already exists');
      }

      if (role.isSystem === 1 && body.status === 0) {
        throw new BadRequestException('System roles cannot be disabled');
      }

      role.roleName = roleName;
      role.roleCode = roleCode;
      if (body.description !== undefined) {
        role.description = body.description || null;
      }
      if (body.status !== undefined) role.status = body.status === 0 ? 0 : 1;
      await roles.save(role);

      if (body.permissionIds !== undefined) {
        await this.syncRolePermissions(role.id, body.permissionIds, manager);
      }
      return this.detail(role.id, manager);
    });
  }

  async remove(id: string) {
    if (!id) {
      throw new BadRequestException('Role id is required');
    }

    await this.roleRepository.manager.transaction(async (manager) => {
      const roles = manager.getRepository(Role);
      const role = await roles.findOne({
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!role) {
        throw new NotFoundException('Role not found');
      }
      if (role.isSystem === 1) {
        throw new BadRequestException('System roles cannot be deleted');
      }

      await manager.getRepository(UserRole).delete({ roleId: id });
      await manager.getRepository(RolePermission).delete({ roleId: id });
      await roles.delete({ id });
    });
  }

  async permissionTree(): Promise<any[]> {
    return this.permissionsService.getPermissionTree();
  }

  async getUserRoles(userId: string) {
    const relations = await this.userRoleRepository.find({ where: { userId } });
    if (!relations.length) {
      return [];
    }

    const roles = await this.roleRepository.find({
      where: {
        id: In(relations.map((item) => item.roleId)),
      },
      order: { createdAt: 'ASC' },
    });

    return roles.map((item) => this.toRoleVO(item));
  }

  async assignRolesToUser(userId: string, roleIds: string[]) {
    const uniqueRoleIds = [...new Set((roleIds || []).filter(Boolean))];
    return this.userRoleRepository.manager.transaction(async (manager) => {
      const user = await manager.getRepository(User).findOne({ where: { id: userId }, lock: { mode: 'pessimistic_write' } });
      if (!user) throw new NotFoundException('User not found');
      if (uniqueRoleIds.length) {
        const roles = await manager.getRepository(Role).find({
          where: { id: In(uniqueRoleIds) },
          order: { id: 'ASC' },
          lock: { mode: 'pessimistic_read' },
        });
        if (roles.length !== uniqueRoleIds.length) throw new BadRequestException('Some roles are invalid');
      }
      const relations = manager.getRepository(UserRole);
      await relations.delete({ userId });
      if (uniqueRoleIds.length) {
        await relations.save(uniqueRoleIds.map((roleId) => relations.create({ id: randomUUID(), userId, roleId })));
      }
      return { success: true };
    });
  }

  async assignDefaultEditorRole(userId: string, manager?: EntityManager) {
    const assign = async (transaction: EntityManager) => {
      const user = await transaction.getRepository(User).findOne({ where: { id: userId }, lock: { mode: 'pessimistic_write' } });
      if (!user) throw new NotFoundException('User not found');
      const editorRole = await transaction.getRepository(Role).findOne({
        where: { roleCode: 'EDITOR' },
        lock: { mode: 'pessimistic_read' },
      });
      if (!editorRole) return { success: false, reason: 'Editor role not found' };
      const relations = transaction.getRepository(UserRole);
      const existing = await relations.findOne({ where: { userId } });
      if (!existing) await relations.save(relations.create({ id: randomUUID(), userId, roleId: editorRole.id }));
      return { success: true };
    };
    return manager ? assign(manager) : this.userRoleRepository.manager.transaction(assign);
  }

  private async syncRolePermissions(
    roleId: string,
    permissionIds: string[],
    manager: EntityManager,
  ) {
    const uniquePermissionIds = [...new Set((permissionIds || []).filter(Boolean))];

    if (uniquePermissionIds.length) {
      const permissions = await manager
        .withRepository(this.permissionRepository)
        .find({ where: { id: In(uniquePermissionIds) } });
      if (permissions.length !== uniquePermissionIds.length) {
        throw new BadRequestException('Some permissions are invalid');
      }
    }

    const links = manager.getRepository(RolePermission);
    await links.delete({ roleId });

    if (uniquePermissionIds.length) {
      await links.save(
        uniquePermissionIds.map((permissionId) =>
          links.create({
            id: randomUUID(),
            roleId,
            permissionId,
          }),
        ),
      );
    }
  }

  private toRoleVO(role: Role) {
    return {
      id: role.id,
      roleName: role.roleName,
      roleCode: role.roleCode,
      description: role.description || '',
      dataScope: 'SELF_DEPT',
      dataScopeName: 'SELF_DEPT',
      canGrant: 0,
      sortOrder: 0,
      status: role.status,
      isSystem: role.isSystem,
      remark: '',
      createTime: role.createdAt,
    };
  }
}
