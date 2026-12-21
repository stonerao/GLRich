import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  Req,
  HttpCode,
  HttpStatus,
  UseGuards,
} from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { DbSourceService } from './db-source.service';
import {
  CreateDbSourceDto,
  UpdateDbSourceDto,
  TestDbConnectionDto,
  TestSavedDbConnectionDto,
} from './dto/db-source.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RequirePermission } from '../common/decorators/require-permission.decorator';
import { PermissionGuard } from '../common/guards/permission.guard';
import { DbSource } from './entities/db-source.entity';

@ApiTags('数据接入-数据库管理')
@Controller(['api/data-access/db-source', 'w3d-api/data-access/db-source'])
@UseGuards(JwtAuthGuard)
export class DbSourceController {
  constructor(private readonly dbSourceService: DbSourceService) {}

  private present(source: DbSource) {
    const { password, ...metadata } = source;
    return { ...metadata, passwordConfigured: Boolean(password) };
  }

  @Post()
  @UseGuards(PermissionGuard)
  @RequirePermission('datamanagement:manage')
  @ApiOperation({ summary: '新增数据库源' })
  async create(@Body() dto: CreateDbSourceDto, @Req() req: any) {
    return this.present(await this.dbSourceService.create(dto, req.user));
  }

  @Put(':id')
  @UseGuards(PermissionGuard)
  @RequirePermission('datamanagement:manage')
  @ApiOperation({ summary: '编辑数据库源' })
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateDbSourceDto,
    @Req() req: any,
  ) {
    return this.present(await this.dbSourceService.update(id, dto, req.user));
  }

  @Get()
  @ApiOperation({ summary: '查询数据库源列表' })
  async findAll(@Req() req: any) {
    return (await this.dbSourceService.findAll(req.user)).map((source) =>
      this.present(source),
    );
  }

  @Get('code/:dbCode')
  @ApiOperation({ summary: '按编码查询数据库源' })
  async findByCode(@Param('dbCode') dbCode: string, @Req() req: any) {
    return this.present(
      await this.dbSourceService.findByDbCode(dbCode, req.user),
    );
  }

  @Get('tables/:dbCode')
  @ApiOperation({ summary: '获取数据库所有表名' })
  async getTables(@Param('dbCode') dbCode: string, @Req() req: any) {
    return this.dbSourceService.getTables(dbCode, req.user);
  }

  @Get('columns/:dbCode/:tableName')
  @ApiOperation({ summary: '获取表字段信息' })
  async getTableColumns(
    @Param('dbCode') dbCode: string,
    @Param('tableName') tableName: string,
    @Req() req: any,
  ) {
    return this.dbSourceService.getTableColumns(dbCode, tableName, req.user);
  }

  @Get(':id')
  @ApiOperation({ summary: '查询数据库源详情' })
  async findOne(@Param('id') id: string, @Req() req: any) {
    return this.present(await this.dbSourceService.findById(id, req.user));
  }

  @Delete(':id')
  @UseGuards(PermissionGuard)
  @RequirePermission('datamanagement:manage')
  @ApiOperation({ summary: '删除数据库源' })
  async remove(@Param('id') id: string, @Req() req: any) {
    await this.dbSourceService.remove(id, req.user);
    return { message: '删除成功' };
  }

  @Post('test-connection')
  @UseGuards(PermissionGuard)
  @RequirePermission('datamanagement:manage')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: '测试数据库连接' })
  async testConnection(@Body() dto: TestDbConnectionDto) {
    return this.dbSourceService.testConnection(dto);
  }

  @Post(':id/test-connection')
  @UseGuards(PermissionGuard)
  @RequirePermission('datamanagement:manage')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: '使用已保存数据库源测试连接' })
  async testSavedConnection(
    @Param('id') id: string,
    @Body() dto: TestSavedDbConnectionDto,
    @Req() req: any,
  ) {
    return this.dbSourceService.testSavedConnection(id, dto, req.user);
  }
}
