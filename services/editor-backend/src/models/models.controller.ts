import {
  Controller,
  Get,
  Post,
  Delete,
  Param,
  Query,
  UseInterceptors,
  Req,
  BadRequestException,
  Patch,
  Body,
  UseGuards,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiQuery,
  ApiParam,
  ApiConsumes,
} from '@nestjs/swagger';
import { FileFieldsInterceptor } from '@nestjs/platform-express';
import { ModelsService } from './models.service';
import { QueryModelsDto } from './dto/query-models.dto';
import { UploadModelDto } from './dto/upload-model.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ModelReadAuthGuard } from './read-auth.guard';
import { ModelAccessService, ModelPrincipal } from './access.service';
import { ModelUploadSlotsInterceptor } from './upload/slots.interceptor';

type ModelRequest = {
  user?: ModelPrincipal;
  files?: { file?: Express.Multer.File[]; thumbnail?: Express.Multer.File[] };
};

@ApiTags('模型')
@Controller('w3d-api/models')
export class ModelsController {
  constructor(
    private readonly modelsService: ModelsService,
    private readonly access: ModelAccessService,
  ) {}

  @Get('capabilities')
  @UseGuards(JwtAuthGuard)
  capabilities(@Req() req: ModelRequest, @Query() query: QueryModelsDto) {
    if (query.scope === 'all')
      throw new BadRequestException('请选择公共或项目模型库');
    return this.access.capabilities(
      req.user!,
      query.scope || 'public',
      query.projectId,
    );
  }

  @Get('uploads/:clientUploadId')
  @UseGuards(JwtAuthGuard)
  uploadResult(
    @Req() req: ModelRequest,
    @Param('clientUploadId') clientUploadId: string,
  ) {
    return this.modelsService.uploadResult(req.user!, clientUploadId);
  }

  @Get()
  @UseGuards(ModelReadAuthGuard)
  @ApiOperation({ summary: '获取模型列表' })
  @ApiQuery({ name: 'projectId', required: false, description: '项目ID' })
  @ApiQuery({
    name: 'scope',
    required: false,
    description: 'project/public/all',
  })
  @ApiQuery({ name: 'path', required: false, description: '按分类路径过滤' })
  @ApiQuery({ name: 'keyword', required: false, description: '关键字搜索' })
  @ApiQuery({ name: 'page', required: false, description: '页码' })
  @ApiQuery({ name: 'pageSize', required: false, description: '每页数量' })
  @ApiResponse({ status: 200, description: '获取模型列表成功' })
  async findAll(@Query() query: QueryModelsDto, @Req() req: ModelRequest) {
    await this.access.assertRead(
      req.user,
      query.scope || 'project',
      query.projectId,
    );
    return this.modelsService.findAll(query);
  }

  @Get(':id/info')
  @UseGuards(ModelReadAuthGuard)
  @ApiOperation({ summary: '获取模型详情' })
  @ApiParam({ name: 'id', description: '模型ID' })
  @ApiResponse({ status: 200, description: '获取模型详情成功' })
  async findById(@Param('id') id: string, @Req() req: ModelRequest) {
    const model = await this.modelsService.findById(id);
    if (model)
      await this.access.assertRead(req.user, model.scope, model.projectId);
    return model;
  }

  @Post('upload')
  @UseGuards(JwtAuthGuard)
  @UseInterceptors(
    ModelUploadSlotsInterceptor,
    FileFieldsInterceptor([
      { name: 'file', maxCount: 1 },
      { name: 'thumbnail', maxCount: 1 },
    ]),
  )
  @ApiOperation({ summary: '上传模型文件' })
  @ApiConsumes('multipart/form-data')
  @ApiResponse({ status: 201, description: '上传模型成功' })
  async uploadModel(@Req() req: ModelRequest, @Body() dto: UploadModelDto) {
    const files = req.files;
    const modelFile = files?.file?.[0];
    const thumbnailFile = files?.thumbnail?.[0];
    const { projectId, name, path, fileDetails, scope, clientUploadId } = dto;

    if (!name.trim()) {
      throw new BadRequestException('模型名称不能为空');
    }
    if ((scope || 'project') !== 'public' && !projectId) {
      throw new BadRequestException('项目ID不能为空');
    }

    const uploadDto: UploadModelDto = {
      projectId,
      name: name.trim(),
      path: path || '3D资源/用户上传',
      scope,
      clientUploadId,
    };

    let parsedFileDetails: Record<string, unknown> | undefined;
    if (fileDetails) {
      try {
        const parsed: unknown = JSON.parse(fileDetails);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
          throw new Error('invalid metadata');
        parsedFileDetails = parsed as Record<string, unknown>;
      } catch {
        throw new BadRequestException('模型元数据必须是 JSON 对象');
      }
    }

    return this.modelsService.uploadModel(
      uploadDto,
      modelFile!,
      thumbnailFile,
      parsedFileDetails,
      req.user!,
    );
  }

  @Patch(':id/rename')
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: '重命名模型' })
  @ApiParam({ name: 'id', description: '模型ID' })
  async renameModel(
    @Param('id') id: string,
    @Body('name') name: string,
    @Query('projectId') projectId?: string,
    @Query('scope') scope?: string,
    @Req() req?: ModelRequest,
  ) {
    return this.modelsService.renameModel(
      id,
      name,
      { projectId, scope },
      req!.user!,
    );
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: '删除模型文件' })
  @ApiParam({ name: 'id', description: '模型ID' })
  async deleteModel(
    @Param('id') id: string,
    @Query('projectId') projectId?: string,
    @Query('scope') scope?: string,
    @Req() req?: ModelRequest,
  ): Promise<{ message: string }> {
    await this.modelsService.deleteModel(id, { projectId, scope }, req!.user!);
    return { message: '模型删除成功' };
  }
}
