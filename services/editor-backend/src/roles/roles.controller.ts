import {
  Body,
  Controller,
  Get,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { bizError, ok } from '../api-compat/api-response';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RequirePermission } from '../common/decorators/require-permission.decorator';
import { PermissionGuard } from '../common/guards/permission.guard';
import { RolesService } from './roles.service';

@Controller('api/organization/role')
@UseGuards(JwtAuthGuard, PermissionGuard)
export class RolesController {
  constructor(private readonly rolesService: RolesService) {}

  @Get('list')
  @RequirePermission('organization:role')
  async list(@Query() query: Record<string, any>) {
    try {
      return ok({ data: await this.rolesService.list(query) });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Load roles failed';
      return bizError(400, message);
    }
  }

  @Get('simpleList')
  @RequirePermission('organization:role')
  async simpleList() {
    try {
      return ok({ data: await this.rolesService.simpleList() });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Load roles failed';
      return bizError(400, message);
    }
  }

  @Get('detail')
  @RequirePermission('organization:role')
  async detail(@Query('id') id: string) {
    try {
      return ok({ data: await this.rolesService.detail(id) });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Load role detail failed';
      return bizError(400, message);
    }
  }

  @Post('add')
  @RequirePermission('organization:role')
  async create(@Body() body: any) {
    try {
      return ok({ data: await this.rolesService.create(body) }, 'Create success');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Create role failed';
      return bizError(400, message);
    }
  }

  @Post('update')
  @RequirePermission('organization:role')
  async update(@Body() body: any) {
    try {
      return ok({ data: await this.rolesService.update(body) }, 'Update success');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Update role failed';
      return bizError(400, message);
    }
  }

  @Post('delete')
  @RequirePermission('organization:role')
  async remove(@Body() body: { id?: string }) {
    try {
      await this.rolesService.remove(String(body?.id || ''));
      return ok(null, 'Delete success');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Delete role failed';
      return bizError(400, message);
    }
  }

  @Get('permissions')
  @RequirePermission('organization:role')
  async permissions() {
    try {
      return ok({ data: await this.rolesService.permissionTree() });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Load permission tree failed';
      return bizError(400, message);
    }
  }

  @Get('userRoles')
  @RequirePermission('organization:role')
  async userRoles(@Query('userId') userId: string) {
    try {
      return ok({ data: await this.rolesService.getUserRoles(userId) });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Load user roles failed';
      return bizError(400, message);
    }
  }

  @Post('assignToUser')
  @RequirePermission('organization:role')
  async assignToUser(@Query('userId') userId: string, @Body() roleIds: string[]) {
    try {
      return ok(
        await this.rolesService.assignRolesToUser(userId, roleIds),
        'Assign success',
      );
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Assign roles failed';
      return bizError(400, message);
    }
  }
}
