import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { In, Repository } from 'typeorm';
import { Role } from '../roles/entities/role.entity';
import { UserRole } from '../user-roles/entities/user-role.entity';
import { User } from '../users/entities/user.entity';
import type { DataAccessUserContext } from './db-source.service';
import type {
  SourceShare,
  SourceShareTarget,
} from './entities/source-share.entity';

export type OwnedSource = { id: string; ownerId: string | null };
type ShareInput = {
  targetType: SourceShareTarget;
  targetId: string;
  remark?: string;
};

export class SourceShareManager {
  constructor(
    private readonly shares: Repository<SourceShare>,
    private readonly sources: Repository<OwnedSource>,
    private readonly users: Repository<User>,
    private readonly roles: Repository<Role>,
    private readonly userRoles: Repository<UserRole>,
    private readonly label: string,
  ) {}

  private isAdmin(user: DataAccessUserContext) {
    return user.isSuperAdmin === true || user.isSuperAdmin === 1;
  }

  protected async assertManager(sourceId: string, user: DataAccessUserContext) {
    const source = await this.sources.findOneBy({ id: sourceId });
    if (!source) throw new NotFoundException(this.label + '不存在');
    if (!this.isAdmin(user) && source.ownerId !== user.id) {
      throw new ForbiddenException('只有来源所有者可以管理分享');
    }
    return source;
  }

  private async activeRoleIds(userId: string) {
    const membership = await this.userRoles.find({
      select: { roleId: true },
      where: { userId },
    });
    if (!membership.length) return [];
    const roles = await this.roles.find({
      select: { id: true },
      where: { id: In(membership.map((item) => item.roleId)), status: 1 },
    });
    return roles.map((role) => role.id);
  }

  async grantedSourceIds(user: DataAccessUserContext) {
    if (!(await this.users.exists({ where: { id: user.id, status: 1 } }))) {
      return [];
    }
    const roleIds = await this.activeRoleIds(user.id);
    const shares = await this.shares.find({
      select: { sourceId: true },
      where: [
        { targetType: 'USER', targetId: user.id, status: 1 },
        ...(roleIds.length
          ? [{ targetType: 'ROLE' as const, targetId: In(roleIds), status: 1 }]
          : []),
      ],
    });
    return [...new Set(shares.map((item) => item.sourceId))];
  }

  async canUse(sourceId: string, user: DataAccessUserContext) {
    if (!(await this.users.exists({ where: { id: user.id, status: 1 } }))) {
      return false;
    }
    const roleIds = await this.activeRoleIds(user.id);
    return this.shares.exists({
      where: [
        { sourceId, targetType: 'USER', targetId: user.id, status: 1 },
        ...(roleIds.length
          ? [
              {
                sourceId,
                targetType: 'ROLE' as const,
                targetId: In(roleIds),
                status: 1,
              },
            ]
          : []),
      ],
    });
  }

  async targets(sourceId: string, user: DataAccessUserContext) {
    await this.assertManager(sourceId, user);
    const [users, roles] = await Promise.all([
      this.users.find({
        select: { id: true, username: true, nickname: true },
        where: { status: 1 },
        order: { username: 'ASC' },
      }),
      this.roles.find({
        select: { id: true, roleName: true, roleCode: true },
        where: { status: 1 },
        order: { roleName: 'ASC' },
      }),
    ]);
    return {
      users: users.map((item) => ({
        id: item.id,
        name: item.nickname || item.username,
        detail: item.username,
      })),
      roles: roles.map((item) => ({
        id: item.id,
        name: item.roleName,
        detail: item.roleCode,
      })),
    };
  }

  async list(sourceId: string, user: DataAccessUserContext) {
    await this.assertManager(sourceId, user);
    const shares = await this.shares.find({
      where: { sourceId },
      order: { createdAt: 'ASC' },
    });
    const userIds = shares
      .filter((item) => item.targetType === 'USER')
      .map((item) => item.targetId);
    const roleIds = shares
      .filter((item) => item.targetType === 'ROLE')
      .map((item) => item.targetId);
    const [users, roles] = await Promise.all([
      userIds.length
        ? this.users.find({
            select: { id: true, username: true, nickname: true, status: true },
            where: { id: In(userIds) },
          })
        : [],
      roleIds.length
        ? this.roles.find({
            select: { id: true, roleName: true, status: true },
            where: { id: In(roleIds) },
          })
        : [],
    ]);
    const names = new Map([
      ...users.map(
        (item) =>
          [
            'USER:' + item.id,
            { name: item.nickname || item.username, status: item.status },
          ] as const,
      ),
      ...roles.map(
        (item) =>
          [
            'ROLE:' + item.id,
            { name: item.roleName, status: item.status },
          ] as const,
      ),
    ]);
    return shares.map((item) => ({
      id: item.id,
      targetType: item.targetType,
      targetId: item.targetId,
      targetName:
        names.get(item.targetType + ':' + item.targetId)?.name || item.targetId,
      targetStatus:
        names.get(item.targetType + ':' + item.targetId)?.status ?? 0,
      status: item.status,
      remark: item.remark,
      createdAt: item.createdAt,
    }));
  }

  async add(sourceId: string, dto: ShareInput, user: DataAccessUserContext) {
    await this.assertManager(sourceId, user);
    const target =
      dto.targetType === 'USER'
        ? await this.users.findOne({
            select: { id: true, status: true },
            where: { id: dto.targetId },
          })
        : await this.roles.findOne({
            select: { id: true, status: true },
            where: { id: dto.targetId },
          });
    if (!target || target.status !== 1) {
      throw new BadRequestException('分享目标不存在或已停用');
    }
    try {
      const share = await this.shares.save(
        this.shares.create({
          id: randomUUID(),
          sourceId,
          targetType: dto.targetType,
          targetId: dto.targetId,
          createdBy: user.id,
          status: 1,
          remark: dto.remark?.trim() || null,
        }),
      );
      return { id: share.id };
    } catch (error) {
      if ((error as { code?: string })?.code === 'ER_DUP_ENTRY') {
        throw new ConflictException('该目标已在分享列表中');
      }
      throw error;
    }
  }

  private async managedShare(
    sourceId: string,
    id: string,
    user: DataAccessUserContext,
  ) {
    await this.assertManager(sourceId, user);
    const share = await this.shares.findOneBy({ id, sourceId });
    if (!share) throw new NotFoundException('分享记录不存在');
    return share;
  }

  async setStatus(
    sourceId: string,
    id: string,
    status: number,
    user: DataAccessUserContext,
  ) {
    const share = await this.managedShare(sourceId, id, user);
    await this.shares.update(share.id, { status });
    return { updated: true };
  }

  async remove(sourceId: string, id: string, user: DataAccessUserContext) {
    const share = await this.managedShare(sourceId, id, user);
    await this.shares.remove(share);
    return { deleted: true };
  }
}
