import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  Query,
  Request,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RequirePermission } from '../common/decorators/require-permission.decorator';
import { PermissionGuard } from '../common/guards/permission.guard';
import { ok } from '../api-compat/api-response';
import { BugReportsService } from './bug-reports.service';
import {
  CreateBugReportDto,
  QueryBugReportDto,
  UpdateBugReportDto,
} from './dto/bug-report.dto';

@Controller('api/bug-report')
@UseGuards(JwtAuthGuard)
export class BugReportsController {
  constructor(private readonly bugReportsService: BugReportsService) {}

  @Post()
  async create(@Request() req: any, @Body() body: CreateBugReportDto) {
    return ok(await this.bugReportsService.create(req.user.id, body), '提交成功');
  }

  @Get('my')
  async my(@Request() req: any, @Query() query: QueryBugReportDto) {
    return ok(await this.bugReportsService.listMine(req.user.id, query));
  }

  @Get('list')
  @UseGuards(PermissionGuard)
  @RequirePermission('bug:manage')
  async list(@Query() query: QueryBugReportDto) {
    return ok(await this.bugReportsService.list(query));
  }

  @Get(':id')
  @UseGuards(PermissionGuard)
  @RequirePermission('bug:manage')
  async detail(@Param('id') id: string) {
    return ok(await this.bugReportsService.detail(id));
  }

  @Put(':id')
  @UseGuards(PermissionGuard)
  @RequirePermission('bug:manage')
  async update(
    @Param('id') id: string,
    @Request() req: any,
    @Body() body: UpdateBugReportDto,
  ) {
    return ok(await this.bugReportsService.update(id, req.user.id, body), '更新成功');
  }

  @Delete(':id')
  @UseGuards(PermissionGuard)
  @RequirePermission('bug:manage')
  async remove(@Param('id') id: string) {
    return ok(await this.bugReportsService.remove(id), '删除成功');
  }
}
