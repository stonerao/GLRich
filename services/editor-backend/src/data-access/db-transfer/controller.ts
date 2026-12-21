import { Body, Controller, Post, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';
import { PermissionGuard } from '../../common/guards/permission.guard';
import type { DataAccessUserContext } from '../db-source.service';
import { DbSourceTransferService } from './service';

type Request = { user: DataAccessUserContext };

@Controller(['api/data-access/db-source/transfer', 'w3d-api/data-access/db-source/transfer'])
@UseGuards(JwtAuthGuard, PermissionGuard)
@RequirePermission('datamanagement:manage')
export class DbSourceTransferController {
  constructor(private readonly transfer: DbSourceTransferService) {}

  @Post('export')
  exportPackage(@Body() input: unknown, @Req() request: Request) {
    return this.transfer.exportPackage(input, request.user);
  }

  @Post('preview')
  preview(@Body() input: unknown, @Req() request: Request) {
    return this.transfer.preview(input, request.user);
  }

  @Post('import')
  apply(@Body() input: unknown, @Req() request: Request) {
    return this.transfer.apply(input, request.user);
  }
}
