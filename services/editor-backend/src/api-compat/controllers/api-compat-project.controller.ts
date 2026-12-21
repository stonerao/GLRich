import {
  Body,
  BadRequestException,
  ConflictException,
  Controller,
  Get,
  Headers,
  HttpCode,
  Post,
  Query,
  Request,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { ok, bizError } from '../api-response';
import { ApiCompatProjectService } from '../services/api-compat-project.service';
import { ApiCompatRuntimeExportService } from '../services/api-compat-runtime-export.service';
import { SaveProjectPageDto } from '../dto/save-project-page.dto';
import type { DesktopInput } from '../services/desktop/sources';

function queryRevision(revision: unknown) {
  return typeof revision === 'string' && /^[1-9]\d*$/.test(revision) ? Number(revision) : undefined;
}

@Controller('api/project')
@UseGuards(JwtAuthGuard)
export class ApiCompatProjectController {
  constructor(
    private readonly projectCompatService: ApiCompatProjectService,
    private readonly runtimeExportService: ApiCompatRuntimeExportService,
  ) {}

  @Get('list')
  async list(@Request() req: any, @Query() query: Record<string, any>) {
    const data = await this.projectCompatService.listProjects(req.user.id, query);
    return ok(data);
  }

  @Get('detail')
  async detail(
    @Request() req: any,
    @Query('id') id: string,
    @Query('knownContentRevision') knownContentRevision?: string,
    @Query('view') view?: string,
  ) {
    try {
      const data = await this.projectCompatService.getProjectDetail(id, req.user.id, knownContentRevision, view === 'directory');
      return ok(data);
    } catch (error) {
      const message = error instanceof Error ? error.message : '获取项目详情失败';
      return bizError(404, message);
    }
  }

  @Post('create')
  async create(@Request() req: any, @Body() body: Record<string, any>, @Headers('idempotency-key') requestId?: string) {
    try {
      const data = await this.projectCompatService.createProject(req.user.id, body as any, requestId);
      return ok(data, '创建成功');
    } catch (error) {
      if (requestId !== undefined) throw error;
      const message = error instanceof Error ? error.message : '创建项目失败';
      return bizError(400, message);
    }
  }

  @Post('idempotent/create')
  async createIdempotent(@Request() req: any, @Body() body: Record<string, any>, @Headers('idempotency-key') requestId?: string) {
    if (requestId === undefined) throw new BadRequestException('缺少请求标识');
    return this.create(req, body, requestId);
  }

  @Post('update')
  async update(@Request() req: any, @Body() body: Record<string, any>) {
    try {
      await this.projectCompatService.updateProject(req.user.id, body);
      return ok(null, '更新成功');
    } catch (error) {
      const message = error instanceof Error ? error.message : '更新项目失败';
      return bizError(400, message);
    }
  }

  @Post('delete')
  async remove(@Request() req: any, @Query('id') id: string) {
    try {
      await this.projectCompatService.deleteProject(id, req.user.id);
      return ok(null, '删除成功');
    } catch (error) {
      const message = error instanceof Error ? error.message : '删除项目失败';
      return bizError(400, message);
    }
  }

  @Post('status')
  async updateStatus(
    @Request() req: any,
    @Query('id') id: string,
    @Query('status') status: string,
  ) {
    try {
      await this.projectCompatService.updateProjectStatus(id, req.user.id, Number(status));
      return ok(null, '状态更新成功');
    } catch (error) {
      const message = error instanceof Error ? error.message : '状态更新失败';
      return bizError(400, message);
    }
  }

  @Post('copy')
  async copy(@Request() req: any, @Query('id') id: string, @Headers('idempotency-key') requestId?: string) {
    try {
      const newProjectId = await this.projectCompatService.copyProject(id, req.user.id, requestId);
      return ok(newProjectId, '复制成功');
    } catch (error) {
      if (requestId !== undefined) throw error;
      const message = error instanceof Error ? error.message : '复制项目失败';
      return bizError(400, message);
    }
  }

  @Post('idempotent/copy')
  async copyIdempotent(@Request() req: any, @Query('id') id: string, @Headers('idempotency-key') requestId?: string) {
    if (requestId === undefined) throw new BadRequestException('缺少请求标识');
    return this.copy(req, id, requestId);
  }

  @Get('export')
  async exportProject(@Request() req: any, @Query('id') id: string, @Res() res: Response) {
    try {
      const result = await this.projectCompatService.exportProject(req.user.id, id);
      const encodedFileName = encodeURIComponent(result.fileName);
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="project_export.json"; filename*=UTF-8''${encodedFileName}`,
      );
      return res.send(result.buffer);
    } catch (error) {
      const message = error instanceof Error ? error.message : '导出项目失败';
      return res.status(400).json(bizError(400, message));
    }
  }

  @Post('desktop-inspect')
  async inspectDesktop(@Request() req: any, @Body() body: DesktopInput) {
    const api = `${req.protocol}://${req.get('host')}/api`;
    return ok(await this.runtimeExportService.inspectDesktop(req.user.id, body, api));
  }

  @Post('desktop-runtime')
  @HttpCode(200)
  async desktopRuntime(@Request() req: any, @Body() body: DesktopInput, @Res() res: Response) {
    return this.sendRuntimeProjectExport(req.user.id, body.id, res, '生成桌面运行包失败', `${req.protocol}://${req.get('host')}/api`, body);
  }

  @Get('export-runtime')
  async exportRuntimeProject(@Request() req: any, @Query('id') id: string, @Query('renderer') renderer: string | undefined, @Res() res: Response) {
    if (renderer === 'vue') return res.status(400).json(bizError(400, 'Vue 运行包已下线，请使用 React 运行包'));
    if (renderer && renderer !== 'react') return res.status(400).json(bizError(400, '不支持的运行时类型'));
    return this.sendRuntimeProjectExport(req.user.id, id, res, '导出运行包失败', `${req.protocol}://${req.get('host')}/api`);
  }

  private async sendRuntimeProjectExport(
    userId: string,
    id: string,
    res: Response,
    fallbackMessage: string,
    requestApiBaseUrl?: string,
    desktop?: DesktopInput,
  ) {
    const controller = new AbortController();
    const cancel = () => { if (!res.writableFinished) controller.abort(); };
    res.on('close', cancel);
    let cleanup: (() => Promise<void>) | undefined;
    let releaseAbort: (() => void) | undefined;
    try {
      const result = await this.runtimeExportService.exportRuntimeProject(userId, id, requestApiBaseUrl, controller.signal, desktop);
      cleanup = result.cleanup;
      const stopDownload = () => res.destroy();
      result.signal.addEventListener('abort', stopDownload, { once: true });
      releaseAbort = () => result.signal.removeEventListener('abort', stopDownload);
      result.signal.throwIfAborted();
      const encodedFileName = encodeURIComponent(result.fileName);
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="project_runtime.zip"; filename*=UTF-8''${encodedFileName}`,
      );
      if (result.warnings?.length) {
        res.setHeader('X-GLRICH-Export-Warning-Count', String(result.warnings.length));
      }
      await new Promise<void>((resolve, reject) => {
        res.sendFile(result.filePath, error => error ? reject(error) : resolve());
      });
    } catch (error) {
      if (res.destroyed) return;
      if (res.headersSent) { res.destroy(); return; }
      const message = error instanceof Error ? error.message : fallbackMessage;
      return res.status(400).json(bizError(400, message));
    } finally {
      res.off('close', cancel);
      releaseAbort?.();
      await cleanup?.();
    }
  }

  @Post('import')
  async importProject(@Request() req: any, @Body() body: any, @Headers('idempotency-key') requestId?: string) {
    try {
      const newProjectId = await this.projectCompatService.importProjectFromJson(req.user.id, body, undefined, requestId);
      return ok(newProjectId, '导入成功');
    } catch (error) {
      if (requestId !== undefined) throw error;
      const message = error instanceof Error ? error.message : '导入项目失败';
      return bizError(400, message);
    }
  }

  @Post('import-zip')
  @UseInterceptors(FileInterceptor('file'))
  async importProjectZip(@Request() req: any, @UploadedFile() file: Express.Multer.File, @Body('legacyType') legacyType?: string, @Headers('idempotency-key') requestId?: string) {
    try {
      const newProjectId = await this.projectCompatService.importProjectFromZipFile(
        req.user.id,
        file,
        legacyType,
        requestId,
      );
      return ok(newProjectId, '导入成功');
    } catch (error) {
      if (requestId !== undefined) throw error;
      const message = error instanceof Error ? error.message : '导入项目失败';
      return bizError(400, message);
    }
  }

  @Post('idempotent/import-zip')
  @UseInterceptors(FileInterceptor('file'))
  async importProjectZipIdempotent(@Request() req: any, @UploadedFile() file: Express.Multer.File, @Body('legacyType') legacyType?: string, @Headers('idempotency-key') requestId?: string) {
    if (requestId === undefined) throw new BadRequestException('缺少请求标识');
    return this.importProjectZip(req, file, legacyType, requestId);
  }

  @Post('page/create')
  async createPage(@Request() req: any, @Body() body: Record<string, any>) {
    try {
      const { pageUid, draftRevision } = await this.projectCompatService.createPage(
        req.user.id,
        body,
      );
      return {
        code: 200,
        success: true,
        message: pageUid,
        data: '创建成功',
        timestamp: Date.now(),
        draftRevision,
      };
    } catch (error) {
      if (error instanceof ConflictException) throw error;
      const message = error instanceof Error ? error.message : '创建页面失败';
      return bizError(400, message);
    }
  }

  @Get('page/detail')
  async pageDetail(
    @Request() req: any,
    @Query('projectId') projectId: string,
    @Query('pageUid') pageUid?: string,
    @Query('id') id?: string,
  ) {
    try {
      const page = await this.projectCompatService.getPageDetail(projectId, req.user.id, {
        id,
        pageUid,
      });
      if (!page) {
        return bizError(404, '页面不存在');
      }
      return ok(page);
    } catch (error) {
      const message = error instanceof Error ? error.message : '获取页面详情失败';
      return bizError(400, message);
    }
  }

  @Post('page/save')
  async savePage(
    @Request() req: any,
    @Body() body: SaveProjectPageDto,
  ) {
    try {
      const data = await this.projectCompatService.savePage(req.user.id, body);
      return ok(data, '保存成功');
    } catch (error) {
      if (error instanceof ConflictException) {
        throw error;
      }
      const message = error instanceof Error ? error.message : '保存页面失败';
      return bizError(400, message);
    }
  }

  @Post('data-sources')
  async saveProjectSource(@Request() req: any, @Body() body: { projectId: string; expectedRevision: number; change: unknown; pageUid: string; lockSessionId?: string }) {
    return ok(await this.projectCompatService.saveProjectSource(body.projectId, req.user.id, body.expectedRevision, body.change, body.pageUid, body.lockSessionId));
  }

  @Get('shared-components')
  async listSharedComponents(@Request() req: any, @Query('projectId') projectId: string) {
    return ok(await this.projectCompatService.listSharedComponents(projectId, req.user.id));
  }

  @Post('shared-components')
  async applySharedComponent(@Request() req: any, @Body() body: { projectId: string; expectedRevision: number; change: unknown; lockSessionId?: string }) {
    return ok(await this.projectCompatService.applySharedComponent(body.projectId, req.user.id, body.expectedRevision, body.change, body.lockSessionId));
  }

  @Post('page/delete')
  async deletePage(
    @Request() req: any,
    @Query('projectId') projectId: string,
    @Query('pageUid') pageUid: string,
    @Query('expectedRevision') revision: string,
    @Body('lockSessionId') lockSessionId?: string,
  ) {
    try {
      const draftRevision = await this.projectCompatService.deletePage(req.user.id, {
        projectId,
        pageUid,
        expectedRevision: queryRevision(revision),
        lockSessionId,
      });
      return ok(null, '删除成功', draftRevision);
    } catch (error) {
      if (error instanceof ConflictException) throw error;
      const message = error instanceof Error ? error.message : '删除页面失败';
      return bizError(400, message);
    }
  }

  @Post('page/update')
  async updatePage(@Request() req: any, @Body() body: Record<string, any>) {
    try {
      const draftRevision = await this.projectCompatService.updatePage(req.user.id, body);
      return ok(null, '更新成功', draftRevision);
    } catch (error) {
      if (error instanceof ConflictException) throw error;
      const message = error instanceof Error ? error.message : '更新页面失败';
      return bizError(400, message);
    }
  }

  @Get('page/list')
  async pageList(@Request() req: any, @Query('projectId') projectId: string) {
    try {
      const pages = await this.projectCompatService.listPages(projectId, req.user.id);
      return ok(pages);
    } catch (error) {
      const message = error instanceof Error ? error.message : '获取页面列表失败';
      return bizError(400, message);
    }
  }

  @Post('page/copy')
  async copyPage(
    @Request() req: any,
    @Query('projectId') projectId: string,
    @Query('pageUid') pageUid: string,
    @Query('expectedRevision') revision: string,
  ) {
    try {
      const { pageUid: newPageUid, draftRevision } =
        await this.projectCompatService.copyPage(req.user.id, {
          projectId,
          pageUid,
          expectedRevision: queryRevision(revision),
        });
      return ok(newPageUid, '复制成功', draftRevision);
    } catch (error) {
      if (error instanceof ConflictException) throw error;
      const message = error instanceof Error ? error.message : '复制页面失败';
      return bizError(400, message);
    }
  }

  @Post('page/setHome')
  async setHome(
    @Request() req: any,
    @Body() body: { projectId: string; pageUid: string; expectedRevision: number },
  ) {
    try {
      const draftRevision = await this.projectCompatService.setHomePage(
        req.user.id,
        body,
      );
      return ok(null, '设置成功', draftRevision);
    } catch (error) {
      if (error instanceof ConflictException) throw error;
      const message = error instanceof Error ? error.message : '设置首页失败';
      return bizError(400, message);
    }
  }

  @Post('page/tree/save')
  async savePageTree(
    @Request() req: any,
    @Body()
    body: {
      projectId: string;
      pageFolders?: Array<{ id: string; name: string; parentId?: string | null; order?: number }>;
      pageFolderMap?: Record<string, string | null>;
      pageOrderMap?: Record<string, number>;
      expectedRevision?: number;
    },
  ) {
    try {
      const data = await this.projectCompatService.savePageTree(req.user.id, body);
      return ok(data, '保存成功');
    } catch (error) {
      if (error instanceof ConflictException) throw error;
      const message = error instanceof Error ? error.message : '保存页面目录失败';
      return bizError(400, message);
    }
  }

  @Get('page/lockStatus')
  async lockStatus(
    @Request() req: any,
    @Query('projectId') projectId: string,
    @Query('pageUid') pageUid: string,
  ) {
    try {
      const data = await this.projectCompatService.getPageLockStatus(
        projectId,
        req.user.id,
        pageUid,
      );
      return ok(data);
    } catch (error) {
      const message = error instanceof Error ? error.message : '获取锁状态失败';
      return bizError(400, message);
    }
  }

  @Post('page/updateLockStatus')
  async updateLock(
    @Request() req: any,
    @Body() body: { projectId: string; pageUid: string; lockStatus: number; force?: boolean; lockSessionId?: string; renew?: boolean },
  ) {
    try {
      const draftRevision = await this.projectCompatService.updatePageLockStatus(
        body.projectId,
        req.user.id,
        body.pageUid,
        Number(body.lockStatus),
        {
          id: req.user.id,
          username: req.user.username,
        },
        body.force === true,
        body.lockSessionId,
        body.renew === true,
      );
      return { ...ok(null, '更新成功'), draftRevision };
    } catch (error) {
      if (error instanceof ConflictException) throw error;
      const message = error instanceof Error ? error.message : '更新锁状态失败';
      return bizError(400, message);
    }
  }

  @Get('page/components')
  async pageComponents(
    @Request() req: any,
    @Query('projectId') projectId: string,
    @Query('pageUid') pageUid: string,
  ) {
    try {
      const data = await this.projectCompatService.getPageComponents(
        projectId,
        req.user.id,
        pageUid,
      );
      return ok(data);
    } catch (error) {
      const message = error instanceof Error ? error.message : '获取页面组件失败';
      return bizError(400, message);
    }
  }

  @Post('collaborator/add')
  async addCollaborator(@Request() req: any, @Body() body: Record<string, any>) {
    try {
      await this.projectCompatService.addCollaborator(req.user.id, body as any);
      return ok(null, '添加成功');
    } catch (error) {
      const message = error instanceof Error ? error.message : '添加协作者失败';
      return bizError(400, message);
    }
  }

  @Post('collaborator/remove')
  async removeCollaborator(@Request() req: any, @Query('id') id: string, @Query('projectId') projectId?: string) {
    try {
      await this.projectCompatService.removeCollaborator(req.user.id, id, projectId);
      return ok(null, '移除成功');
    } catch (error) {
      const message = error instanceof Error ? error.message : '移除协作者失败';
      return bizError(400, message);
    }
  }

  @Post('collaborator/updatePermission')
  async updateCollaboratorPermission(
    @Request() req: any,
    @Query('id') id: string,
    @Query('permissionType') permissionType: 'VIEW' | 'EDIT',
    @Query('projectId') projectId?: string,
  ) {
    try {
      await this.projectCompatService.updateCollaboratorPermission(
        req.user.id,
        id,
        permissionType,
        projectId,
      );
      return ok(null, '更新成功');
    } catch (error) {
      const message = error instanceof Error ? error.message : '更新协作者权限失败';
      return bizError(400, message);
    }
  }

  @Post('collaborator/updateStatus')
  async updateCollaboratorStatus(
    @Request() req: any,
    @Query('id') id: string,
    @Query('status') status: string,
    @Query('projectId') projectId?: string,
    @Query('confirmRoleGrant') confirmRoleGrant?: string,
  ) {
    try {
      await this.projectCompatService.updateCollaboratorStatus(req.user.id, id, Number(status), projectId, confirmRoleGrant === 'true');
      return ok(null, '更新成功');
    } catch (error) {
      const message = error instanceof Error ? error.message : '更新协作者状态失败';
      return bizError(400, message);
    }
  }

  @Get('collaborator/list')
  async collaboratorList(@Request() req: any, @Query('projectId') projectId: string) {
    try {
      const data = await this.projectCompatService.listCollaborators(req.user.id, projectId);
      return ok(data);
    } catch (error) {
      const message = error instanceof Error ? error.message : '获取协作者列表失败';
      return bizError(400, message);
    }
  }

  @Get('collaborator/options')
  async collaboratorOptions(@Request() req: any, @Query('types') types?: string, @Query('projectId') projectId?: string) {
    try {
      const data = await this.projectCompatService.getCollaboratorOptions(types, req.user.id, projectId);
      return ok(data);
    } catch (error) {
      const message = error instanceof Error ? error.message : '获取协作者选项失败';
      return bizError(400, message);
    }
  }

  @Post('share/create')
  async createShare(@Request() req: any, @Body() body: Record<string, any>) {
    try {
      const data = await this.projectCompatService.createShare(req.user.id, body as any);
      return ok(data, '发布成功');
    } catch (error) {
      const message = error instanceof Error ? error.message : '创建分享失败';
      return bizError(400, message);
    }
  }

  @Post('share/update')
  async updateShare(@Request() req: any, @Body() body: Record<string, any>) {
    try {
      await this.projectCompatService.updateShare(req.user.id, body);
      return ok(null, '更新成功');
    } catch (error) {
      const message = error instanceof Error ? error.message : '更新分享失败';
      return bizError(400, message);
    }
  }

  @Post('share/delete')
  async deleteShare(@Request() req: any, @Query('id') id: string) {
    try {
      await this.projectCompatService.deleteShare(req.user.id, id);
      return ok(null, '删除成功');
    } catch (error) {
      const message = error instanceof Error ? error.message : '删除分享失败';
      return bizError(400, message);
    }
  }

  @Get('share/list')
  async shareList(@Request() req: any, @Query() query: Record<string, any>) {
    try {
      const data = await this.projectCompatService.listShares(req.user.id, {
        pageNum: query.pageNum ? Number(query.pageNum) : undefined,
        pageSize: query.pageSize ? Number(query.pageSize) : undefined,
        projectName: query.projectName,
      });
      return ok(data);
    } catch (error) {
      const message = error instanceof Error ? error.message : '获取分享列表失败';
      return bizError(400, message);
    }
  }

  @Get('share/detail')
  async shareDetail(@Request() req: any, @Query('id') id: string) {
    try {
      const data = await this.projectCompatService.getShareDetail(req.user.id, id);
      return ok(data);
    } catch (error) {
      const message = error instanceof Error ? error.message : '获取分享详情失败';
      return bizError(400, message);
    }
  }

  @Post('share/status')
  async shareStatus(
    @Request() req: any,
    @Query('id') id: string,
    @Query('status') status: string,
  ) {
    try {
      await this.projectCompatService.updateShareStatus(req.user.id, id, Number(status));
      return ok(null, '更新成功');
    } catch (error) {
      const message = error instanceof Error ? error.message : '更新分享状态失败';
      return bizError(400, message);
    }
  }

  @Get('share/by-project')
  async shareByProject(@Request() req: any, @Query('projectId') projectId: string) {
    try {
      const data = await this.projectCompatService.getShareByProjectId(req.user.id, projectId);
      return ok(data);
    } catch (error) {
      const message = error instanceof Error ? error.message : '获取项目分享失败';
      return bizError(400, message);
    }
  }

  @Get('page/share/list')
  async pageShareList(@Request() req: any, @Query('projectShareId') projectShareId: string) {
    try {
      const data = await this.projectCompatService.listPageShares(req.user.id, projectShareId);
      return ok(data);
    } catch (error) {
      const message = error instanceof Error ? error.message : '获取页面分享列表失败';
      return bizError(400, message);
    }
  }

  @Post('page/share/update')
  async pageShareUpdate(@Request() req: any, @Body() body: { id: string; shortCode?: string; password?: string }) {
    try {
      await this.projectCompatService.updatePageShare(req.user.id, body);
      return ok(null, '更新成功');
    } catch (error) {
      const message = error instanceof Error ? error.message : '更新页面分享失败';
      return bizError(400, message);
    }
  }
}
