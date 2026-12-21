import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  Query,
  Req,
  HttpCode,
  HttpStatus,
  UseGuards,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiQuery } from '@nestjs/swagger';
import { DataAccessService } from './data-access.service';
import { DbSourceService } from './db-source.service';
import { FileSourceService } from './file-source.service';
import { DataAccessGroupService } from './data-access-group.service';
import {
  CreateDataAccessDto,
  ResultBlueprintDraftDto,
  UpdateDataAccessDto,
  UpdateDataAccessFolderDto,
  ExecuteDataAccessDto,
  ReadBlueprintSampleDto,
  BatchExportDataAccessDto,
  BatchImportDataAccessDto,
} from './dto/data-access.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RequirePermission } from '../common/decorators/require-permission.decorator';
import { PermissionGuard } from '../common/guards/permission.guard';
import { DataAccessAnalysisService } from './analysis/service';

@ApiTags('数据接入-接入管理')
@Controller(['api/data-access', 'w3d-api/data-access'])
@UseGuards(JwtAuthGuard)
export class DataAccessController {
  constructor(
    private readonly accessService: DataAccessService,
    private readonly dbSourceService: DbSourceService,
    private readonly fileSourceService: FileSourceService,
    private readonly groupService: DataAccessGroupService,
    private readonly analysisService: DataAccessAnalysisService,
  ) {}

  @Post(':accessCode/analysis/schema')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: '读取已授权接入的分析字段' })
  analysisSchema(
    @Param('accessCode') accessCode: string,
    @Body('params') params: Record<string, any> | undefined,
    @Body('accessId') accessId: string | undefined,
    @Req() req: any,
  ) {
    return this.analysisService.schema(accessCode, req.user, params, accessId);
  }

  @Post(':accessCode/analysis/query')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: '全范围聚合或分页读取已授权接入' })
  analysisQuery(
    @Param('accessCode') accessCode: string,
    @Body() body: Record<string, unknown>,
    @Req() req: any,
  ) {
    return this.analysisService.query(accessCode, body, req.user);
  }

  @Post()
  @UseGuards(PermissionGuard)
  @RequirePermission('datamanagement:manage')
  @ApiOperation({ summary: '新增数据接入' })
  async create(@Body() dto: CreateDataAccessDto, @Req() req: any) {
    return this.accessService.create(dto, req.user);
  }

  @Put(':id')
  @UseGuards(PermissionGuard)
  @RequirePermission('datamanagement:manage')
  @ApiOperation({ summary: '编辑数据接入' })
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateDataAccessDto,
    @Req() req: any,
  ) {
    return this.accessService.update(id, dto, req.user);
  }

  @Put(':id/result-blueprint')
  @UseGuards(PermissionGuard)
  @RequirePermission('datamanagement:manage')
  @ApiOperation({ summary: '保存数据集结果蓝图' })
  async updateResultBlueprint(@Param('id') id: string, @Body() dto: ResultBlueprintDraftDto, @Req() req: any) {
    return this.accessService.updateResultBlueprint(id, dto, req.user);
  }

  @Put(':id/folder')
  @UseGuards(PermissionGuard)
  @RequirePermission('datamanagement:manage')
  @ApiOperation({ summary: '移动数据接入到文件夹' })
  async updateFolder(
    @Param('id') id: string,
    @Body() dto: UpdateDataAccessFolderDto,
    @Req() req: any,
  ) {
    return this.accessService.updateFolder(id, dto, req.user);
  }

  @Get('list')
  @ApiOperation({ summary: '查询数据接入列表' })
  @ApiQuery({
    name: 'dbCode',
    required: false,
    description: '按数据库编码过滤',
  })
  @ApiQuery({
    name: 'sourceType',
    required: false,
    description: '按数据源类型过滤',
  })
  @ApiQuery({
    name: 'fileSourceId',
    required: false,
    description: '按文件数据源过滤',
  })
  async findAll(
    @Req() req: any,
    @Query('dbCode') dbCode?: string,
    @Query('sourceType') sourceType?: string,
    @Query('fileSourceId') fileSourceId?: string,
    @Query('httpSourceId') httpSourceId?: string,
  ) {
    if (dbCode) {
      return this.accessService.findByDbCode(dbCode, req.user);
    }
    if (sourceType || fileSourceId || httpSourceId) {
      return this.accessService.findBySource({
        sourceType,
        fileSourceId,
        httpSourceId,
        user: req.user,
      });
    }
    return this.accessService.findAll(req.user);
  }

  @Get('db-source')
  @ApiOperation({ summary: '查询数据库源列表' })
  async findDbSources(@Req() req: any) {
    return this.dbSourceService.findAll(req.user);
  }

  @Get('file-source')
  @ApiOperation({ summary: '查询文件数据源列表' })
  async findFileSources(@Req() req: any) {
    return this.fileSourceService.findAll(req.user);
  }

  @Get('group')
  @ApiOperation({ summary: '查询集合列表' })
  @ApiQuery({
    name: 'dbCode',
    required: false,
    description: '按数据库编码过滤',
  })
  @ApiQuery({
    name: 'sourceType',
    required: false,
    description: '按数据源类型过滤',
  })
  @ApiQuery({
    name: 'fileSourceId',
    required: false,
    description: '按文件数据源过滤',
  })
  async findGroups(
    @Req() req: any,
    @Query('dbCode') dbCode?: string,
    @Query('sourceType') sourceType?: string,
    @Query('fileSourceId') fileSourceId?: string,
    @Query('httpSourceId') httpSourceId?: string,
  ) {
    return this.groupService.findBySource(
      { sourceType, dbCode, fileSourceId, httpSourceId },
      req.user,
    );
  }

  @Post('batch/export')
  @UseGuards(PermissionGuard)
  @RequirePermission('datamanagement:manage')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: '批量导出数据接入配置' })
  async batchExport(@Body() dto: BatchExportDataAccessDto, @Req() req: any) {
    return this.accessService.batchExport(dto, req.user);
  }

  @Post('batch/import')
  @UseGuards(PermissionGuard)
  @RequirePermission('datamanagement:manage')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: '批量导入数据接入配置' })
  async batchImport(@Body() dto: BatchImportDataAccessDto, @Req() req: any) {
    return this.accessService.batchImport(dto, req.user);
  }

  @Get('code/:accessCode/blueprint-outputs')
  async outputCatalog(@Param('accessCode') accessCode: string, @Query('accessId') accessId: string | undefined, @Req() req: any) {
    return this.accessService.outputCatalog(accessCode, req.user, accessId);
  }

  @Post('code/:accessCode/blueprint-sample')
  @HttpCode(HttpStatus.OK)
  async blueprintSample(@Param('accessCode') accessCode: string, @Body() dto: ReadBlueprintSampleDto, @Req() req: any) {
    return this.accessService.blueprintSample(accessCode, dto, req.user);
  }

  @Get('code/:accessCode')
  @ApiOperation({ summary: '按编码查询数据接入' })
  async findByCode(@Param('accessCode') accessCode: string, @Req() req: any) {
    return this.accessService.findByAccessCode(accessCode, req.user);
  }

  @Get(':id')
  @ApiOperation({ summary: '查询数据接入详情' })
  async findOne(@Param('id') id: string, @Req() req: any) {
    return this.accessService.findById(id, req.user);
  }

  @Delete(':id')
  @UseGuards(PermissionGuard)
  @RequirePermission('datamanagement:manage')
  @ApiOperation({ summary: '删除数据接入' })
  async remove(@Param('id') id: string, @Req() req: any) {
    await this.accessService.remove(id, req.user);
    return { message: '删除成功' };
  }

  @Post('execute')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: '执行数据接入查询' })
  async execute(@Body() dto: ExecuteDataAccessDto, @Req() req: any) {
    return this.accessService.execute(dto, req.user);
  }
}
