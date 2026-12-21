import {
  Controller,
  Delete,
  Get,
  HttpException,
  Body,
  Param,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
  UseInterceptors,
  UploadedFile,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { ok, bizError } from '../api-response';
import { ApiCompatMediaService } from '../services/api-compat-media.service';
import type { ResourcePrincipal } from '../../resources/access.service';
import { MEDIA_UPLOAD_LIMITS } from '../../asset-cleanup/project-quota';

@Controller('api/media')
@UseGuards(JwtAuthGuard)
export class ApiCompatMediaController {
  constructor(private readonly mediaService: ApiCompatMediaService) {}

  @Get('resource/library')
  async mediaLibrary(
    @Req() req: { user: ResourcePrincipal },
    @Query('projectId') projectId: string,
  ) {
    return ok(await this.mediaService.mediaLibrary(projectId, req.user));
  }

  @Post('resource/upload')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MEDIA_UPLOAD_LIMITS.video + 1 } }))
  async uploadResource(
    @UploadedFile() file: Express.Multer.File,
    @Req() req: any,
  ) {
    try {
      const data = await this.mediaService.uploadMediaResource(
        file,
        {
          scope: req.body.scope,
          projectId: req.body.projectId,
          resourceName: req.body.resourceName || req.body.name,
          resourceType: req.body.resourceType,
          tags: req.body.tags,
          description: req.body.description,
        },
        req.user as ResourcePrincipal,
      );
      return ok(data, '上传成功');
    } catch (error) {
      const message = error instanceof Error ? error.message : '上传失败';
      return bizError(error instanceof HttpException ? error.getStatus() : 400, message);
    }
  }

  @Get('resource/list')
  async listResource(
    @Req() req: { user: ResourcePrincipal },
    @Query('scope') scope: 'public' | 'project' | undefined,
    @Query('projectId') projectId: string,
    @Query('resourceType') resourceType?: 'IMAGE' | 'VIDEO',
    @Query('builtinCategory') builtinCategory?: string,
    @Query('keyword') keyword?: string,
    @Query('page') page?: string,
    @Query('size') size?: string,
  ) {
    try {
      const data = await this.mediaService.listMediaResources(
        {
          scope,
          projectId,
          resourceType,
          builtinCategory,
          keyword,
          page: page ? Number(page) : undefined,
          size: size ? Number(size) : undefined,
        },
        req.user,
      );
      return ok(data);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : '获取资源列表失败';
      return bizError(400, message);
    }
  }

  @Get('resource/:id')
  async resourceDetail(
    @Param('id') id: string,
    @Req() req: { user: ResourcePrincipal },
  ) {
    try {
      const data = await this.mediaService.getMediaResourceDetail(id, req.user);
      return ok(data);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : '获取资源详情失败';
      return bizError(404, message);
    }
  }

  @Post('resource/rename/:id')
  async renameResource(
    @Param('id') id: string,
    @Body('resourceName') resourceName: string,
    @Req() req: { user: ResourcePrincipal },
    @Query('projectId') projectId?: string,
    @Query('scope') scope?: 'public' | 'project',
  ) {
    try {
      const data = await this.mediaService.renameMediaResource(
        id,
        resourceName,
        projectId,
        scope,
        req.user,
      );
      return ok(data, '重命名成功');
    } catch (error) {
      const message = error instanceof Error ? error.message : '重命名失败';
      return bizError(400, message);
    }
  }

  @Post('resource/delete/:id')
  async deleteResource(
    @Param('id') id: string,
    @Req() req: { user: ResourcePrincipal },
    @Query('projectId') projectId?: string,
    @Query('scope') scope?: 'public' | 'project',
  ) {
    try {
      await this.mediaService.deleteMediaResource(
        id,
        projectId,
        scope,
        req.user,
      );
      return ok(null, '删除成功');
    } catch (error) {
      const message = error instanceof Error ? error.message : '删除失败';
      return bizError(400, message);
    }
  }

  @Post('resource/:id/increment-use')
  async incrementResourceUse(
    @Param('id') id: string,
    @Req() req: { user: ResourcePrincipal },
  ) {
    try {
      await this.mediaService.incrementMediaUse(id, req.user);
      return ok(null, '更新成功');
    } catch (error) {
      const message = error instanceof Error ? error.message : '更新失败';
      return bizError(400, message);
    }
  }

  @Post('font/upload')
  @UseInterceptors(FileInterceptor('file'))
  async uploadFont(@UploadedFile() file: Express.Multer.File, @Req() req: any) {
    try {
      const data = await this.mediaService.uploadFont(
        file,
        req.user as ResourcePrincipal,
      );
      return ok(data, '上传成功');
    } catch (error) {
      const message = error instanceof Error ? error.message : '上传失败';
      return bizError(400, message);
    }
  }

  @Get('font/list')
  async listFonts(
    @Query('category') category?: string,
    @Query('keyword') keyword?: string,
    @Query('current') current?: string,
    @Query('size') size?: string,
  ) {
    try {
      const data = await this.mediaService.listFonts({
        category,
        keyword,
        current: current ? Number(current) : undefined,
        size: size ? Number(size) : undefined,
      });
      return ok(data);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : '获取字体列表失败';
      return bizError(400, message);
    }
  }

  @Get('font/:id')
  async fontDetail(
    @Param('id') id: string,
    @Req() req: { user: ResourcePrincipal },
  ) {
    try {
      const data = await this.mediaService.getFontDetail(id, req.user);
      return ok(data);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : '获取字体详情失败';
      return bizError(404, message);
    }
  }

  @Get('font/:id/css')
  async fontCss(
    @Param('id') id: string,
    @Res() res: Response,
    @Req() req: { user: ResourcePrincipal },
  ) {
    try {
      const css = await this.mediaService.getFontCss(id, req.user);
      res.setHeader('Content-Type', 'text/css; charset=utf-8');
      return res.send(css);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : '获取字体CSS失败';
      res.status(404);
      return res.send(message);
    }
  }

  @Post('font/delete/:id')
  async deleteFont(
    @Param('id') id: string,
    @Req() req: { user: ResourcePrincipal },
  ) {
    try {
      await this.mediaService.deleteFont(id, req.user);
      return ok(null, '删除成功');
    } catch (error) {
      const message = error instanceof Error ? error.message : '删除失败';
      return bizError(400, message);
    }
  }

  @Post('font/:id/increment-use')
  async incrementFontUse(
    @Param('id') id: string,
    @Req() req: { user: ResourcePrincipal },
  ) {
    try {
      await this.mediaService.incrementFontUse(id, req.user);
      return ok(null, '更新成功');
    } catch (error) {
      const message = error instanceof Error ? error.message : '更新失败';
      return bizError(400, message);
    }
  }
}
