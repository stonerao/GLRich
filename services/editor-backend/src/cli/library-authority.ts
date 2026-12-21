import { Injectable } from '@nestjs/common';
import { PermissionsService } from '../permissions/permissions.service';
import { UsersService } from '../users/users.service';
import type { CliLibraryKind } from './entities';
import { cliError } from './protocol';

const permissionByKind = {
  combination: 'componentCombination:manage',
  'custom-component': 'customComponent:manage',
};

export const libraryScope = (kind: CliLibraryKind) => `library:${kind}` as const;

@Injectable()
export class CliLibraryAuthority {
  constructor(private readonly users: UsersService, private readonly permissions: PermissionsService) {}

  async actor(userId: string, kind: CliLibraryKind) {
    const user = await this.users.findById(userId);
    if (!user || user.status !== 1 || !this.permissions.isSuperAdmin(user) &&
        !(await this.permissions.getUserPermissionCodes(userId, user)).includes(permissionByKind[kind])) {
      throw cliError(403, 'CLI_SCOPE_DENIED', '账号缺少该组件库的管理权限');
    }
    return user;
  }
}
