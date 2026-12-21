import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpException,
  Post,
  Query,
  Request,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import * as XLSX from 'xlsx';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';
import { PermissionGuard } from '../../common/guards/permission.guard';
import { RolesService } from '../../roles/roles.service';
import { isPlatformSuperAdmin } from '../../users/admin';
import { UsersService } from '../../users/users.service';
import { bizError, ok } from '../api-response';
import { ApiCompatAuthService } from '../services/api-compat-auth.service';

type UserDto = {
  username: string;
  nickname?: string;
  password?: string;
  keyId?: string;
  email?: string;
  status?: number;
  accessTimeLimitIds?: string[];
  isSuperAdmin?: number;
  remark?: string | null;
};

type RequestUser = Record<string, any> & {
  id: string;
  isLocalDevAuth?: boolean;
  username?: string;
  isSuperAdmin?: number | boolean;
};

function userError(error: unknown, fallback: string) {
  const code = error instanceof HttpException ? error.getStatus() : 400;
  return bizError(code, error instanceof Error ? error.message : fallback);
}

@Controller('api/user')
export class ApiCompatUserController {
  constructor(
    private readonly usersService: UsersService,
    private readonly rolesService: RolesService,
    private readonly apiCompatAuthService: ApiCompatAuthService,
  ) {}

  @Get('current')
  @UseGuards(JwtAuthGuard)
  async current(@Request() req: { user: RequestUser }) {
    if (req.user?.isLocalDevAuth) {
      return ok(
        this.toCompatUser(req.user, [
          { id: 'role-super-admin', roleName: 'Super Admin' },
        ]),
      );
    }

    const user = await this.usersService.findById(req.user.id);
    if (!user) {
      return bizError(404, 'User not found');
    }

    return ok(this.toCompatUser(user, await this.rolesService.getUserRoles(user.id)));
  }

  @Get('list')
  @UseGuards(JwtAuthGuard, PermissionGuard)
  @RequirePermission('organization:user')
  async list(
    @Query('page') page = '1',
    @Query('size') size = '10',
    @Query('username') username?: string,
    @Query('nickname') nickname?: string,
    @Query('status') status?: string,
  ) {
    const pageNum = Number(page) || 1;
    const sizeNum = Number(size) || 10;
    const result = await this.usersService.findPage(pageNum, sizeNum, {
      username,
      nickname,
      status:
        status !== undefined && status !== null && status !== ''
          ? Number(status)
          : undefined,
    });

    const records = await Promise.all(
      result.records.map(async (item) => {
        const roles = await this.rolesService.getUserRoles(item.id);
        return this.toCompatUser(item, roles);
      }),
    );

    return ok({
      data: {
        current: result.current,
        size: result.size,
        total: result.total,
        pages: result.pages,
        records,
      },
    });
  }

  @Get()
  @UseGuards(JwtAuthGuard, PermissionGuard)
  @RequirePermission('organization:user')
  async detail(@Query('id') id: string) {
    const user = await this.usersService.findById(id);
    if (!user) {
      return bizError(404, 'User not found');
    }
    const roles = await this.rolesService.getUserRoles(user.id);
    return ok({ data: this.toCompatUser(user, roles) });
  }

  @Post('create')
  @UseGuards(JwtAuthGuard, PermissionGuard)
  @RequirePermission('organization:user')
  async create(@Request() req: { user: RequestUser }, @Body() body: UserDto) {
    try {
      this.assertCanSetAdmin(req.user, body);
      const plainPassword = this.readPassword(
        body.password || '',
        body.keyId,
      );
      const created = await this.usersService.create(
        {
          username: body.username,
          email: body.email || `${body.username}@local.dev`,
          password: plainPassword,
        },
        undefined,
        {
          nickname: body.nickname,
          status: body.status,
          accessTimeLimitIds: body.accessTimeLimitIds,
          isSuperAdmin: body.isSuperAdmin,
          remark: body.remark ?? null,
        },
      );

      return ok({ data: this.toCompatUser(created, []) }, 'Create success');
    } catch (error) {
      return userError(error, 'Create failed');
    }
  }

  @Post('update')
  @UseGuards(JwtAuthGuard, PermissionGuard)
  @RequirePermission('organization:user')
  async update(
    @Request() req: { user: RequestUser },
    @Query('id') id: string,
    @Body() body: UserDto,
  ) {
    try {
      this.assertCanSetAdmin(req.user, body);
      await this.usersService.withManagedUsers(
        [id],
        isPlatformSuperAdmin(req.user),
        (manager) =>
          this.usersService.updateUser(
            id,
            {
              username: body.username,
              email: body.email,
              nickname: body.nickname,
              status: body.status,
              accessTimeLimitIds: body.accessTimeLimitIds,
              isSuperAdmin: body.isSuperAdmin,
              remark: body.remark ?? null,
            },
            manager,
          ),
      );
      return ok(null, 'Update success');
    } catch (error) {
      return userError(error, 'Update failed');
    }
  }

  @Post('delete')
  @UseGuards(JwtAuthGuard, PermissionGuard)
  @RequirePermission('organization:user')
  async remove(
    @Request() req: { user: RequestUser },
    @Body() body: { id: string },
  ) {
    try {
      await this.usersService.withManagedUsers(
        [body.id],
        isPlatformSuperAdmin(req.user),
        (manager) => this.usersService.deleteUser(body.id, manager),
      );
      return ok(null, 'Delete success');
    } catch (error) {
      return userError(error, 'Delete failed');
    }
  }

  @Post('changePassword')
  @UseGuards(JwtAuthGuard)
  async changePassword(
    @Request() req: { user: RequestUser },
    @Body()
    body: {
      userId?: string;
      oldPassword: string;
      newPassword: string;
      keyId?: string;
    },
  ) {
    try {
      if (body.userId && body.userId !== req.user.id) {
        throw new ForbiddenException('只能修改当前账号的密码');
      }
      const oldPassword = this.readPassword(body.oldPassword, body.keyId);
      const newPassword = this.readPassword(body.newPassword, body.keyId);
      await this.usersService.changePassword(
        req.user.id,
        newPassword,
        oldPassword,
      );
      return ok(null, 'Password updated');
    } catch (error) {
      return userError(error, 'Password update failed');
    }
  }

  @Post('resetPassword')
  @UseGuards(JwtAuthGuard, PermissionGuard)
  @RequirePermission('organization:user')
  async resetPassword(
    @Request() req: { user: RequestUser },
    @Body() body: { userId: string; newPassword: string; keyId?: string },
  ) {
    try {
      const newPassword = this.readPassword(body.newPassword, body.keyId);
      await this.usersService.withManagedUsers(
        [body.userId],
        isPlatformSuperAdmin(req.user),
        (manager) =>
          this.usersService.setPassword(body.userId, newPassword, manager),
      );
      return ok(null, 'Password reset success');
    } catch (error) {
      return userError(error, 'Reset failed');
    }
  }

  @Post('batchEnable')
  @UseGuards(JwtAuthGuard, PermissionGuard)
  @RequirePermission('organization:user')
  async batchEnable(
    @Request() req: { user: RequestUser },
    @Body() userIds: string[],
  ) {
    return this.setStatus(req.user, userIds, 1);
  }

  @Post('batchDisable')
  @UseGuards(JwtAuthGuard, PermissionGuard)
  @RequirePermission('organization:user')
  async batchDisable(
    @Request() req: { user: RequestUser },
    @Body() userIds: string[],
  ) {
    return this.setStatus(req.user, userIds, 0);
  }

  private async setStatus(user: RequestUser, userIds: string[], status: number) {
    try {
      const affected = await this.usersService.withManagedUsers(
        userIds,
        isPlatformSuperAdmin(user),
        (manager) => this.usersService.updateStatusBatch(userIds, status, manager),
      );
      return ok({ affected });
    } catch (error) {
      return userError(error, 'Update status failed');
    }
  }

  private assertCanSetAdmin(actor: RequestUser, body: UserDto): void {
    if (
      body.isSuperAdmin !== undefined &&
      body.isSuperAdmin !== 0 &&
      body.isSuperAdmin !== 1
    ) {
      throw new BadRequestException('超级管理员状态无效');
    }
    if (!isPlatformSuperAdmin(actor) && isPlatformSuperAdmin(body)) {
      throw new ForbiddenException('只有超级管理员可设置管理员身份');
    }
  }

  private readPassword(value: string, keyId?: string): string {
    if (typeof value !== 'string' || !value) {
      throw new BadRequestException('请填写密码');
    }
    const result = this.apiCompatAuthService.decryptPasswordWithMeta(value);
    if (
      keyId !== undefined &&
      (keyId !== this.apiCompatAuthService.getKeyId() || !result.decrypted)
    ) {
      throw new BadRequestException('密码加密公钥已更新，请重试');
    }
    return result.plaintext;
  }

  @Get('accessTimeLimits')
  @UseGuards(JwtAuthGuard, PermissionGuard)
  @RequirePermission('organization:user')
  async accessTimeLimits(@Query('userId') userId: string) {
    try {
      const ids = await this.usersService.getUserAccessTimeLimits(userId);
      return ok({
        data: ids.map((id) => ({
          id,
          limitName: `Limit-${id}`,
          startTime: '00:00:00',
          endTime: '23:59:59',
          weekDays: '1,2,3,4,5,6,7',
          status: 1,
          remark: '',
          createTime: new Date().toISOString(),
        })),
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Query failed';
      return bizError(400, message);
    }
  }

  @Post('import')
  @UseGuards(JwtAuthGuard, PermissionGuard)
  @RequirePermission('organization:user')
  @UseInterceptors(FileInterceptor('file'))
  async importUsers(@UploadedFile() file?: Express.Multer.File) {
    if (!file) {
      return bizError(400, 'Missing file');
    }

    try {
      const workbook = XLSX.read(file.buffer, { type: 'buffer' });
      const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json<Record<string, any>>(firstSheet, {
        defval: '',
      });

      let successCount = 0;
      const failList: Array<{ row: number; reason: string }> = [];

      for (let index = 0; index < rows.length; index += 1) {
        const row = rows[index];
        const username = String(row.username || row['username'] || '').trim();
        const email = String(row.email || row['email'] || '').trim();
        const password = String(row.password || '').trim();

        if (!username || !password) {
          failList.push({ row: index + 2, reason: 'Missing username or password' });
          continue;
        }

        try {
          await this.usersService.create({
            username,
            email: email || `${username}@local.dev`,
            password,
          });
          successCount += 1;
        } catch (error) {
          const reason = error instanceof Error ? error.message : 'Import failed';
          failList.push({ row: index + 2, reason });
        }
      }

      return ok(
        {
          data: {
            successCount,
            failCount: failList.length,
            failList,
          },
        },
        'Import finished',
      );
    } catch {
      return bizError(400, 'Invalid file format');
    }
  }

  @Get('export')
  @UseGuards(JwtAuthGuard, PermissionGuard)
  @RequirePermission('organization:user')
  async exportUsers(@Res() res: Response) {
    const users = await this.usersService.findAll();
    const rows = users.map((user) => ({
      username: user.username,
      nickname: user.nickname || user.username,
      email: user.email,
      status: user.status === 1 ? 'enabled' : 'disabled',
      createdAt: user.createdAt,
    }));

    const worksheet = XLSX.utils.json_to_sheet(rows);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'users');
    const buffer = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });

    const fileName = `users_${new Date().toISOString().slice(0, 10)}.xlsx`;
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    return res.send(buffer);
  }

  private toCompatUser(user: Record<string, any>, roles: Array<Record<string, any>>) {
    return {
      id: user.id,
      username: user.username,
      nickname: user.nickname || user.username,
      email: user.email,
      status: user.status ?? 1,
      isSuperAdmin: isPlatformSuperAdmin(user) ? 1 : 0,
      remark: user.remark ?? '',
      roles: roles.map((item) => item.id),
      roleNames: roles.map((item) => item.roleName),
      accessTimeLimitIds: user.accessTimeLimitIds || [],
      createTime: user.createdAt,
      lastLoginTime: user.lastLoginAt || user.updatedAt,
    };
  }
}
