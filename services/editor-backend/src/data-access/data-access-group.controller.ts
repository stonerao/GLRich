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
  UseGuards,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiQuery } from '@nestjs/swagger';
import { DataAccessGroupService } from './data-access-group.service';
import {
  CreateDataAccessGroupDto,
  UpdateDataAccessGroupDto,
} from './dto/data-access-group.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermissionGuard } from '../common/guards/permission.guard';
import { RequirePermission } from '../common/decorators/require-permission.decorator';

@ApiTags('数据接入-集合管理')
@Controller(['api/data-access/group', 'w3d-api/data-access/group'])
@UseGuards(JwtAuthGuard)
export class DataAccessGroupController {
  constructor(private readonly groupService: DataAccessGroupService) {}

  @Post()
  @UseGuards(PermissionGuard)
  @RequirePermission('datamanagement:manage')
  @ApiOperation({ summary: '新增数据接入集合' })
  async create(@Body() dto: CreateDataAccessGroupDto, @Req() req: any) {
    return this.groupService.create(dto, req.user);
  }

  @Put(':id')
  @UseGuards(PermissionGuard)
  @RequirePermission('datamanagement:manage')
  @ApiOperation({ summary: '编辑数据接入集合' })
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateDataAccessGroupDto,
    @Req() req: any,
  ) {
    return this.groupService.update(id, dto, req.user);
  }

  @Get()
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
  async findAll(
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

  @Get(':id')
  @ApiOperation({ summary: '查询集合详情' })
  async findOne(@Param('id') id: string, @Req() req: any) {
    return this.groupService.findById(id, req.user);
  }

  @Delete(':id')
  @UseGuards(PermissionGuard)
  @RequirePermission('datamanagement:manage')
  @ApiOperation({ summary: '删除数据接入集合' })
  async remove(@Param('id') id: string, @Req() req: any) {
    await this.groupService.remove(id, req.user);
    return { message: '删除成功' };
  }
}
