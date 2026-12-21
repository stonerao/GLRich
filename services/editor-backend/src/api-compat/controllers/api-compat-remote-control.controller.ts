import {
  Body,
  Controller,
  ForbiddenException,
  Post,
  Request,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { ProjectsService } from '../../projects/projects.service';
import { bizError, ok } from '../api-response';
import {
  ApiCompatRemoteControlService,
  RemoteControlMessage,
} from '../services/api-compat-remote-control.service';

@Controller('api/remote-control')
@UseGuards(JwtAuthGuard)
export class ApiCompatRemoteControlController {
  constructor(
    private readonly remoteControlService: ApiCompatRemoteControlService,
    private readonly projectsService: ProjectsService,
  ) {}

  @Post('send')
  async send(
    @Request() req: { user: { id: string } },
    @Body() body: Partial<RemoteControlMessage>,
  ) {
    if (!body?.projectId) {
      return bizError(400, 'projectId 不能为空');
    }

    if (body.type !== 'business' && body.type !== 'event') {
      return bizError(400, 'type 必须为 business 或 event');
    }

    if (body.shareCode || body.demoSessionId) {
      return bizError(400, '分享控制请使用分享专用入口');
    }

    const project = await this.projectsService.findOneAccessibleByUser(
      body.projectId,
      req.user.id,
    );
    if (!(await this.projectsService.canEditProject(project, req.user.id))) {
      throw new ForbiddenException('无权控制该项目');
    }

    const result = await this.remoteControlService.acceptMessage({
      type: body.type,
      projectId: body.projectId,
      releaseId: body.releaseId,
      sourcePageUid: body.sourcePageUid,
      timestamp: body.timestamp,
      command: body.command,
      params: body.params,
      pageId: body.pageId,
      targetPageUid: body.targetPageUid,
      componentId: body.componentId,
      targetComponentId: body.targetComponentId,
      componentAction: body.componentAction,
      targetTriggerKey: body.targetTriggerKey,
      eventData: body.eventData,
    });

    return ok(result, '发送成功');
  }
}
