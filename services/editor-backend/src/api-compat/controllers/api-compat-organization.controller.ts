import { Controller, Get, Query, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { PermissionsService } from '../../permissions/permissions.service';
import { UsersService } from '../../users/users.service';
import { ok } from '../api-response';

@Controller('api/organization/role')
@UseGuards(JwtAuthGuard)
export class ApiCompatOrganizationController {
  constructor(
    private readonly usersService: UsersService,
    private readonly permissionsService: PermissionsService,
  ) {}

  @Get('userPermissions')
  async userPermissions(
    @Request() req: any,
    @Query('userId') userId?: string,
  ): Promise<any> {
    const requester = await this.usersService.findById(req.user.id);
    const requesterId = requester?.id || req.user.id;

    let targetUserId = requesterId;
    if (userId && userId !== requesterId) {
      const isSuperAdmin = requester
        ? this.permissionsService.isSuperAdmin(requester)
        : false;
      const requesterCodes =
        await this.permissionsService.getUserPermissionCodes(requesterId);
      if (isSuperAdmin || requesterCodes.includes('organization:role')) {
        targetUserId = userId;
      }
    }

    const data = await this.permissionsService.getUserPermissionTree(targetUserId);
    return ok(data);
  }
}
