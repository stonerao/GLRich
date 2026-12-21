import {
  Body,
  Controller,
  Get,
  Delete,
  Put,
  Query,
  Res,
  Param,
  Post,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  ImportFileSourceDto,
  ParseFileSourceDto,
  DeleteFileSourceDto,
  UpdateFileSourceDataDto,
  UpdateFileSourceInfoDto,
} from './dto/file-source.dto';
import { FileSourceService } from './file-source.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermissionGuard } from '../common/guards/permission.guard';
import { RequirePermission } from '../common/decorators/require-permission.decorator';
import { FileSourceLifecycleService } from './files/service';
import type { DataAccessUserContext } from './db-source.service';
import type { Response } from 'express';

@ApiTags('数据接入-文件数据源')
@Controller(['api/data-access/file-source', 'w3d-api/data-access/file-source'])
@UseGuards(JwtAuthGuard)
export class FileSourceController {
  constructor(
    private readonly fileSourceService: FileSourceService,
    private readonly lifecycle: FileSourceLifecycleService,
  ) {}

  @Post('upload')
  @UseGuards(PermissionGuard)
  @RequirePermission('datamanagement:manage')
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: 100 * 1024 * 1024 } }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: '上传 Excel、CSV、JSON、TXT 文件（最大 100 MB）' })
  async upload(
    @Req() req: { user: DataAccessUserContext },
    @UploadedFile() file?: Express.Multer.File,
  ) {
    return this.fileSourceService.saveUpload(req.user.id, file);
  }

  @Post('parse')
  @UseGuards(PermissionGuard)
  @RequirePermission('datamanagement:manage')
  @ApiOperation({ summary: '解析文件并返回工作表预览' })
  async parse(
    @Body() dto: ParseFileSourceDto,
    @Req() req: { user: DataAccessUserContext },
  ) {
    return this.fileSourceService.parse(dto, req.user.id);
  }

  @Post('import')
  @UseGuards(PermissionGuard)
  @RequirePermission('datamanagement:manage')
  @ApiOperation({ summary: '导入文件工作表到数据库' })
  async importFile(
    @Body() dto: ImportFileSourceDto,
    @Req() req: { user: DataAccessUserContext },
  ) {
    return this.fileSourceService.importFile(dto, req.user);
  }

  @Get()
  @ApiOperation({ summary: '查询文件数据源列表' })
  async findAll(@Req() req: any) {
    return this.fileSourceService.findAll(req.user);
  }

  @Get(':id')
  @ApiOperation({ summary: '查询文件数据源详情' })
  async findOne(@Param('id') id: string, @Req() req: any) {
    return this.fileSourceService.findById(id, req.user);
  }

  @Get(':id/tables')
  @ApiOperation({ summary: '查询文件数据源下的表' })
  async findTables(@Param('id') id: string, @Req() req: any) {
    return this.fileSourceService.findTables(id, req.user);
  }

  @Get('table/:tableName/columns')
  @ApiOperation({ summary: '查询文件数据表字段' })
  async getTableColumns(
    @Param('tableName') tableName: string,
    @Req() req: any,
  ) {
    return this.fileSourceService.getTableColumns(tableName, req.user);
  }

  @Put(':id')
  @UseGuards(PermissionGuard)
  @RequirePermission('datamanagement:manage')
  updateInfo(
    @Param('id') id: string,
    @Body() dto: UpdateFileSourceInfoDto,
    @Req() req: any,
  ) {
    return this.lifecycle.updateInfo(id, dto, req.user);
  }

  @Post(':id/update-plan')
  @UseGuards(PermissionGuard)
  @RequirePermission('datamanagement:manage')
  updatePlan(
    @Param('id') id: string,
    @Body() dto: UpdateFileSourceDataDto,
    @Req() req: any,
  ) {
    return this.lifecycle.updateData(id, dto, req.user, true);
  }

  @Post(':id/update')
  @UseGuards(PermissionGuard)
  @RequirePermission('datamanagement:manage')
  updateData(
    @Param('id') id: string,
    @Body() dto: UpdateFileSourceDataDto,
    @Req() req: any,
  ) {
    return this.lifecycle.updateData(id, dto, req.user, false);
  }

  @Get(':id/versions')
  versions(@Param('id') id: string, @Req() req: any) {
    return this.lifecycle.versions(id, req.user);
  }

  @Get(':id/dependencies')
  dependencies(@Param('id') id: string, @Req() req: any) {
    return this.lifecycle.dependencies(id, req.user);
  }

  @Get(':id/export')
  async export(
    @Param('id') id: string,
    @Query('version') version: string | undefined,
    @Req() req: any,
    @Res() res: Response,
  ) {
    const result = await this.lifecycle.export(
      id,
      req.user,
      version === undefined ? undefined : Number(version),
    );
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader(
      'Content-Disposition',
      "attachment; filename*=UTF-8''" + encodeURIComponent(result.fileName),
    );
    res.send(result.buffer);
  }

  @Delete(':id')
  @UseGuards(PermissionGuard)
  @RequirePermission('datamanagement:manage')
  remove(
    @Param('id') id: string,
    @Body() dto: DeleteFileSourceDto,
    @Req() req: any,
  ) {
    return this.lifecycle.remove(id, dto, req.user);
  }
}
