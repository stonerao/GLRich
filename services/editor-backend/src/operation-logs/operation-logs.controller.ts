import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ok, bizError } from '../api-compat/api-response';
import { RequirePermission } from '../common/decorators/require-permission.decorator';
import { PermissionGuard } from '../common/guards/permission.guard';
import { QueryOperationLogDto } from './dto/query-operation-log.dto';
import { OperationLogsService } from './operation-logs.service';

@Controller('api/operation-log')
@UseGuards(JwtAuthGuard, PermissionGuard)
@RequirePermission('operationLog:manage')
export class OperationLogsController {
  constructor(private readonly operationLogsService: OperationLogsService) {}

  @Get('list')
  async list(@Query() query: QueryOperationLogDto) {
    return ok(await this.operationLogsService.list(query));
  }

  @Get(':id')
  async detail(@Param('id') id: string) {
    const detail = await this.operationLogsService.detail(id);
    if (!detail) {
      return bizError(404, '日志不存在');
    }
    return ok(detail);
  }
}
