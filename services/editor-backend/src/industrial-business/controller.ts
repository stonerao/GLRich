import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { IndustrialSessionService } from './session.service';
import { IndustrialTasksService } from './tasks.service';
import { IndustrialRecordsService } from './records.service';
import { IndustrialHistoryService } from './history.service';
import { taskRecordLimit } from './task-records';
import { IndustrialTaskPageService } from './task-page.service';

type AuthenticatedRequest = { user: { id: string } };

function requiredSession(value?: string): string {
  if (typeof value !== 'string' || !value.trim()) {
    throw new BadRequestException('sessionId 不能为空');
  }
  return value.trim();
}

@UseGuards(JwtAuthGuard)
@Controller('api/industrial-business/projects/:projectId')
export class IndustrialBusinessController {
  constructor(
    private readonly sessions: IndustrialSessionService,
    private readonly tasks: IndustrialTasksService,
    private readonly records: IndustrialRecordsService,
    private readonly history: IndustrialHistoryService,
    private readonly taskPages: IndustrialTaskPageService,
  ) {}

  @Get('context')
  context(
    @Param('projectId') projectId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.sessions.context(projectId, req.user.id);
  }

  @Post('sessions')
  createSession(
    @Param('projectId') projectId: string,
    @Req() req: AuthenticatedRequest,
    @Body() input: unknown,
  ) {
    return this.sessions.create(projectId, req.user.id, input);
  }

  @Get('sessions')
  listSessions(@Param('projectId') projectId: string, @Req() req: AuthenticatedRequest) {
    return this.history.list(projectId, req.user.id);
  }

  @Get('sessions/:sessionId/history')
  historyRecords(@Param('projectId') projectId: string, @Param('sessionId') sessionId: string, @Req() req: AuthenticatedRequest, @Query('recordLimit') recordLimit?: string) {
    return this.history.read(projectId, sessionId, req.user.id, taskRecordLimit(recordLimit));
  }

  @Get('sessions/:sessionId/tasks/:taskId/records')
  taskRecords(@Param('projectId') projectId: string, @Param('sessionId') sessionId: string, @Param('taskId') taskId: string, @Req() req: AuthenticatedRequest, @Query() query: Record<string, unknown>) {
    return this.history.taskRecords(projectId, requiredSession(sessionId), taskId, req.user.id, query);
  }

  @Get('sessions/:sessionId/tasks')
  taskPage(@Param('projectId') projectId: string, @Param('sessionId') sessionId: string, @Req() req: AuthenticatedRequest, @Query() query: Record<string, unknown>) {
    return this.taskPages.page(projectId, requiredSession(sessionId), req.user.id, query);
  }

  @Post('sessions/:sessionId/resume')
  resumeSession(@Param('projectId') projectId: string, @Param('sessionId') sessionId: string, @Req() req: AuthenticatedRequest, @Body() input: unknown) {
    return this.history.resume(projectId, sessionId, req.user.id, input);
  }

  @Get('sessions/:sessionId')
  readSession(
    @Param('projectId') projectId: string,
    @Param('sessionId') sessionId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.sessions.read(projectId, sessionId, req.user.id);
  }

  @Post('sessions/:sessionId/commands')
  command(
    @Param('projectId') projectId: string,
    @Param('sessionId') sessionId: string,
    @Req() req: AuthenticatedRequest,
    @Body() input: unknown,
  ) {
    return this.sessions.command(projectId, sessionId, req.user.id, input);
  }

  @Get('tasks')
  listTasks(
    @Param('projectId') projectId: string,
    @Query('sessionId') sessionId: string | undefined,
    @Req() req: AuthenticatedRequest,
    @Query('recordLimit') recordLimit?: string,
  ) {
    return this.tasks.list(projectId, requiredSession(sessionId), req.user.id, taskRecordLimit(recordLimit));
  }

  @Post('tasks')
  createTask(
    @Param('projectId') projectId: string,
    @Req() req: AuthenticatedRequest,
    @Body() input: unknown,
  ) {
    return this.tasks.create(projectId, req.user.id, input);
  }

  @Post('tasks/:taskId/transitions')
  transitionTask(
    @Param('projectId') projectId: string,
    @Param('taskId') taskId: string,
    @Req() req: AuthenticatedRequest,
    @Body() input: unknown,
  ) {
    return this.tasks.transition(projectId, taskId, req.user.id, input);
  }

  @Get('alarms')
  listAlarms(
    @Param('projectId') projectId: string,
    @Query('sessionId') sessionId: string | undefined,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.records.alarms(
      projectId,
      requiredSession(sessionId),
      req.user.id,
    );
  }

  @Post('alarms/actions')
  alarmAction(
    @Param('projectId') projectId: string,
    @Req() req: AuthenticatedRequest,
    @Body() input: unknown,
  ) {
    return this.records.alarmAction(projectId, req.user.id, input);
  }

  @Get('observations')
  listObservations(
    @Param('projectId') projectId: string,
    @Query('sessionId') sessionId: string | undefined,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.records.observations(
      projectId,
      requiredSession(sessionId),
      req.user.id,
    );
  }

  @Post('observations')
  observe(
    @Param('projectId') projectId: string,
    @Req() req: AuthenticatedRequest,
    @Body() input: unknown,
  ) {
    return this.records.observe(projectId, req.user.id, input);
  }
}
