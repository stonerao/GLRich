import {
  Controller,
  Post,
  Get,
  Delete,
  Patch,
  Param,
  Query,
  UseInterceptors,
  Body,
  BadRequestException,
  Req,
  UseGuards,
} from '@nestjs/common';
import { FileFieldsInterceptor } from '@nestjs/platform-express';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiConsumes,
  ApiParam,
  ApiQuery,
} from '@nestjs/swagger';
import { ResourcesService } from './resources.service';
import { UploadResourceDto } from './dto/upload-resource.dto';
import { ResourceResponseDto } from './dto/resource-response.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ModelReadAuthGuard } from '../models/read-auth.guard';
import { ResourceAccessService, type ResourcePrincipal } from './access.service';

@ApiTags('资源')
@Controller('w3d-api/resources')
export class ResourcesController {
  constructor(
    private readonly resourcesService: ResourcesService,
    private readonly access: ResourceAccessService,
  ) {}

  @Get('capabilities')
  @UseGuards(JwtAuthGuard)
  capabilities(
    @Req() req: { user: ResourcePrincipal },
    @Query('scope') scope: string,
    @Query('projectId') projectId?: string,
  ) {
    if (scope !== 'public' && scope !== 'project')
      throw new BadRequestException('请选择公共或项目资源库');
    if (scope === 'project' && !projectId?.trim())
      throw new BadRequestException('项目ID不能为空');
    return this.access.capabilities(req.user, scope, projectId || '');
  }

  @Post('upload')
  @UseGuards(JwtAuthGuard)
  @UseInterceptors(
    FileFieldsInterceptor([
      { name: 'file', maxCount: 1 },
      { name: 'thumbnail', maxCount: 1 },
    ]),
  )
  @ApiOperation({ summary: '上传资源文件' })
  @ApiConsumes('multipart/form-data')
  @ApiResponse({
    status: 201,
    description: '上传成功',
    type: ResourceResponseDto,
  })
  async uploadResource(@Req() req: any): Promise<ResourceResponseDto> {
    const file = req.files?.file?.[0];
    const thumbnailFile = req.files?.thumbnail?.[0];
    const { projectId, resourceName, resourceType, scope } = req.body;

    if (!resourceName || !resourceType) {
      throw new BadRequestException(
        [
          !resourceName && '资源名称不能为空',
          !resourceType && '资源类型不能为空',
        ].filter(Boolean),
      );
    }

    // project scope 必须有 projectId；public scope 由 service 归一化到 __public__
    if ((scope || 'project') !== 'public' && !projectId) {
      throw new BadRequestException('项目ID不能为空');
    }

    const uploadDto: UploadResourceDto = {
      projectId: projectId || '',
      resourceName,
      resourceType,
      scope,
    };

    return this.resourcesService.uploadResource(
      uploadDto,
      file,
      thumbnailFile,
      req.user as ResourcePrincipal,
    );
  }

  @Get('project/:projectId')
  @UseGuards(ModelReadAuthGuard)
  @ApiOperation({ summary: '按项目获取资源列表' })
  @ApiParam({ name: 'projectId', description: '项目ID' })
  @ApiQuery({
    name: 'resourceType',
    required: false,
    description: '资源类型过滤',
  })
  @ApiQuery({
    name: 'scope',
    required: false,
    description: 'project/public/all',
  })
  @ApiResponse({
    status: 200,
    description: '获取成功',
    type: [ResourceResponseDto],
  })
  async getResourcesByProject(
    @Param('projectId') projectId: string,
    @Req() req: { user?: ResourcePrincipal },
    @Query('resourceType') resourceType?: string,
    @Query('scope') scope?: string,
  ): Promise<ResourceResponseDto[]> {
    if (resourceType) {
      return this.resourcesService.getResourcesByProjectAndType(
        projectId,
        resourceType,
        scope as 'public' | 'project' | 'all',
        req.user,
      );
    }
    return this.resourcesService.getResourcesByProjectId(
      projectId,
      scope as 'public' | 'project' | 'all',
      req.user,
    );
  }

  @Get(':id')
  @UseGuards(ModelReadAuthGuard)
  @ApiOperation({ summary: '根据ID获取资源详情' })
  @ApiParam({ name: 'id', description: '资源ID' })
  @ApiResponse({
    status: 200,
    description: '获取成功',
    type: ResourceResponseDto,
  })
  async getResourceById(
    @Param('id') id: string,
    @Req() req: { user?: ResourcePrincipal },
  ): Promise<ResourceResponseDto> {
    return this.resourcesService.getResourceById(id, req.user);
  }

  @Patch(':id/rename')
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: '重命名资源' })
  @ApiParam({ name: 'id', description: '资源ID' })
  async renameResource(
    @Param('id') id: string,
    @Body('resourceName') resourceName: string,
    @Req() req: { user: ResourcePrincipal },
    @Query('projectId') projectId?: string,
    @Query('scope') scope?: string,
  ): Promise<ResourceResponseDto> {
    return this.resourcesService.renameResource(
      id,
      resourceName,
      { projectId, scope },
      req.user,
    );
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: '删除资源' })
  @ApiParam({ name: 'id', description: '资源ID' })
  async deleteResource(
    @Param('id') id: string,
    @Req() req: { user: ResourcePrincipal },
    @Query('projectId') projectId?: string,
    @Query('scope') scope?: string,
  ): Promise<{ message: string }> {
    await this.resourcesService.deleteResource(
      id,
      { projectId, scope },
      req.user,
    );
    return { message: '资源删除成功' };
  }
}
