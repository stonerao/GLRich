import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  Request,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CreateProjectDto } from './dto/create-project.dto';
import { UpdateProjectDto } from './dto/update-project.dto';
import { ProjectsService } from './projects.service';

@ApiTags('项目')
@ApiBearerAuth('JWT-auth')
@UseGuards(JwtAuthGuard)
@Controller('w3d-api/projects')
export class ProjectsController {
  constructor(private readonly projectsService: ProjectsService) {}

  @Get()
  @ApiOperation({ summary: '获取当前用户的项目列表' })
  @ApiResponse({ status: 200, description: '成功获取项目列表' })
  async findAll(@Request() req: any) {
    return await this.projectsService.findAllVisibleByUser(
      req.user.id,
      this.isSuperAdminUser(req.user),
    );
  }

  @Get(':id')
  @ApiOperation({ summary: '获取指定项目详情和配置' })
  @ApiResponse({ status: 200, description: '成功获取项目详情' })
  @ApiResponse({ status: 404, description: '项目不存在' })
  async findOne(@Param('id') id: string, @Request() req: any) {
    return await this.projectsService.findOneVisibleByUser(
      id,
      req.user.id,
      this.isSuperAdminUser(req.user),
    );
  }

  private isSuperAdminUser(user: any) {
    return (
      user?.isSuperAdmin === true ||
      Number(user?.isSuperAdmin || 0) === 1 ||
      String(user?.username || '').toLowerCase() === 'admin'
    );
  }

  @Post()
  @ApiOperation({ summary: '创建新项目' })
  @ApiResponse({ status: 201, description: '创建成功' })
  async create(@Body() dto: CreateProjectDto, @Request() req: any) {
    return await this.projectsService.create(req.user.id, dto);
  }

  @Put(':id')
  @ApiOperation({ summary: '更新项目配置' })
  @ApiResponse({ status: 200, description: '更新成功' })
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateProjectDto,
    @Request() req: any,
  ) {
    if (dto.expectedRevision !== undefined) {
      if (dto.config === undefined) {
        throw new BadRequestException('带版本保存必须提供项目配置');
      }
      return this.projectsService.updateDraftWithExpectedRevision(
        id,
        req.user.id,
        dto.expectedRevision,
        {
          config: dto.config,
          draftUpdatedAt: dto.draftUpdatedAt || new Date(),
          name: dto.name,
          description: dto.description,
          projectType: dto.projectType,
        },
      );
    }
    return await this.projectsService.update(id, req.user.id, dto);
  }

  @Delete(':id')
  @ApiOperation({ summary: '删除项目' })
  @ApiResponse({ status: 200, description: '删除成功' })
  async remove(@Param('id') id: string, @Request() req: any) {
    return await this.projectsService.remove(id, req.user.id);
  }
}
