import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { RolePermission } from '../role-permissions/entities/role-permission.entity';
import { UserRole } from '../user-roles/entities/user-role.entity';
import { Role } from '../roles/entities/role.entity';
import { isPlatformSuperAdmin } from '../users/admin';
import { UsersService } from '../users/users.service';
import { Permission } from './entities/permission.entity';
import type { User } from '../users/entities/user.entity';

type PermissionTreeNode = {
  id: string;
  permissionName: string;
  permissionCode: string;
  resourceType: 'menu' | 'button';
  parentId: string;
  path: string | null;
  routeName?: string | null;
  tab?: string | null;
  icon?: string | null;
  sort: number;
  status: number;
  children: PermissionTreeNode[];
};

@Injectable()
export class PermissionsService {
  constructor(
    @InjectRepository(Permission)
    private readonly permissionRepository: Repository<Permission>,
    @InjectRepository(UserRole)
    private readonly userRoleRepository: Repository<UserRole>,
    @InjectRepository(RolePermission)
    private readonly rolePermissionRepository: Repository<RolePermission>,
    private readonly usersService: UsersService,
  ) {}

  async getAllPermissions() {
    return this.permissionRepository.find({
      where: { status: 1 },
      order: { sortOrder: 'ASC', createdAt: 'ASC' },
    });
  }

  async getUserPermissionCodes(userId: string, currentUser?: User): Promise<string[]> {
    const user = currentUser ?? await this.usersService.findById(userId);
    if (!user) {
      return [];
    }

    if (this.isSuperAdmin(user)) {
      const permissions = await this.getAllPermissions();
      return permissions.map((item) => item.permissionCode);
    }

    const userRoles = await this.userRoleRepository.find({ where: { userId } });
    if (!userRoles.length) {
      return [];
    }

    const rolePermissions = await this.rolePermissionRepository
      .createQueryBuilder('rp')
      .innerJoin(Role, 'role', 'role.id = rp.roleId AND role.status = :roleStatus', { roleStatus: 1 })
      .where('rp.roleId IN (:...roleIds)', { roleIds: userRoles.map((item) => item.roleId) })
      .getMany();
    if (!rolePermissions.length) {
      return [];
    }

    const permissions = await this.permissionRepository.find({
      where: {
        id: In(rolePermissions.map((item) => item.permissionId)),
        status: 1,
      },
      order: { sortOrder: 'ASC', createdAt: 'ASC' },
    });

    return [...new Set(permissions.map((item) => item.permissionCode))];
  }

  async getUserPermissionTree(userId: string): Promise<PermissionTreeNode[]> {
    const user = await this.usersService.findById(userId);
    if (!user) {
      return [];
    }

    if (this.isSuperAdmin(user)) {
      return this.buildTree(await this.getAllPermissions());
    }

    const codes = await this.getUserPermissionCodes(userId);
    if (!codes.length) {
      return [];
    }

    const permissions = await this.permissionRepository.find({
      where: {
        permissionCode: In(codes),
        status: 1,
      },
      order: { sortOrder: 'ASC', createdAt: 'ASC' },
    });

    return this.buildTree(permissions, true);
  }

  async getPermissionTree(): Promise<PermissionTreeNode[]> {
    return this.buildTree(await this.getAllPermissions());
  }

  isSuperAdmin(user: { username?: string; isSuperAdmin?: number | boolean }) {
    return isPlatformSuperAdmin(user);
  }

  private buildTree(
    permissions: Permission[],
    preserveAuthorizedOrphans = false,
  ): PermissionTreeNode[] {
    const nodes = permissions.map<PermissionTreeNode>((item) => ({
      id: item.id,
      permissionName: item.permissionName,
      permissionCode: item.permissionCode,
      resourceType: item.resourceType,
      parentId: item.parentId,
      path: item.path,
      routeName: item.routeName,
      tab: null,
      icon: item.icon,
      sort: item.sortOrder,
      status: item.status,
      children: [],
    }));

    const map = new Map(nodes.map((item) => [item.id, item]));
    const roots: PermissionTreeNode[] = [];

    for (const node of nodes) {
      if (!node.parentId || node.parentId === '0') {
        roots.push(node);
        continue;
      }
      const parent = map.get(node.parentId);
      if (parent) {
        parent.children.push(node);
      } else if (preserveAuthorizedOrphans) {
        // 授权子集不补授父权限，缺少父节点时仍保留当前已授权节点。
        roots.push(node);
      }
    }

    const sortTree = (list: PermissionTreeNode[]) => {
      list.sort((a, b) => a.sort - b.sort);
      list.forEach((item) => sortTree(item.children));
    };

    sortTree(roots);
    return roots;
  }
}
