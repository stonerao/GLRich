import { Injectable } from '@nestjs/common';
import { PermissionsService } from '../permissions/permissions.service';
import { UsersService } from '../users/users.service';
import { cliError } from './protocol';

@Injectable()
export class CliDataAuthority {
  constructor(private readonly users: UsersService, private readonly permissions: PermissionsService) {}

  async assertManager(userId: string) {
    const user = await this.users.findById(userId);
    if (!user || user.status !== 1 || (!this.permissions.isSuperAdmin(user) &&
      !(await this.permissions.getUserPermissionCodes(userId, user)).includes('datamanagement:manage'))) {
      throw cliError(403, 'CLI_SCOPE_DENIED', '账号缺少数据管理权限');
    }
  }
}
