import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PermissionsService } from '../../permissions/permissions.service';
import { UsersService } from '../../users/users.service';
import { REQUIRE_PERMISSIONS_KEY } from '../decorators/require-permission.decorator';

@Injectable()
export class PermissionGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly usersService: UsersService,
    private readonly permissionsService: PermissionsService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const requiredPermissions = this.reflector.getAllAndOverride<string[]>(
      REQUIRE_PERMISSIONS_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!requiredPermissions?.length) {
      return true;
    }

    const request = context.switchToHttp().getRequest<{
      user?: {
        id?: string;
        isLocalDevAuth?: boolean;
        isSuperAdmin?: number | boolean;
      };
    }>();
    if (request.user?.isLocalDevAuth && request.user?.isSuperAdmin) {
      return true;
    }

    const userId = request.user?.id;
    if (!userId) {
      throw new ForbiddenException('未登录');
    }

    const user = await this.usersService.findById(userId);
    if (!user) {
      throw new ForbiddenException('用户不存在');
    }

    if (this.permissionsService.isSuperAdmin(user)) {
      return true;
    }

    const permissionCodes =
      await this.permissionsService.getUserPermissionCodes(userId, user);

    const hasAllPermissions = requiredPermissions.every((code) =>
      permissionCodes.includes(code),
    );

    if (!hasAllPermissions) {
      throw new ForbiddenException('无权限访问');
    }

    return true;
  }
}
