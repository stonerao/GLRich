import {
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Patch,
  Query,
  Request,
  Res,
  UseGuards,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ok } from '../api-compat/api-response';
import { AgentConversationService } from './agent-conversation.service';
import { AIService } from '../ai/ai.service';
import type { Response } from 'express';
import { desktopModelingPlan, modelingReferences } from './desktop-modeling';
import { AgentAttachmentService } from './agent-attachment.service';
import { BranchAgentConversationDto } from './dto/branch-agent-conversation.dto';
import {
  CreateAgentConversationDto,
  RetrySubmissionDto,
  QueryAgentMessagesDto,
  QueryConversationsDto,
  UpdateConversationDto,
} from './dto/agent-conversation.dto';

type AuthenticatedAgentRequest = {
  user: { id: string };
};

@Controller('api/agent/conversations')
@UseGuards(JwtAuthGuard)
@UsePipes(
  new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
    forbidUnknownValues: true,
  }),
)
export class AgentConversationsController {
  constructor(private readonly conversationService: AgentConversationService, private readonly ai: AIService, private readonly files: AgentAttachmentService) {}

  @Post(':conversationId/desktop-references')
  @HttpCode(200)
  async desktopReferences(@Request() request: AuthenticatedAgentRequest,
    @Param('conversationId', new ParseUUIDPipe()) id: string, @Body() payload: unknown) {
    const chat = await this.conversationService.get(request.user.id, id);
    return ok(await modelingReferences(this.files, request.user.id, id, chat.projectId, payload));
  }

  @Post(':conversationId/blender-plan')
  @HttpCode(200)
  async blenderPlan(@Request() request: AuthenticatedAgentRequest,
    @Param('conversationId', new ParseUUIDPipe()) id: string, @Body() payload: unknown, @Res({ passthrough: true }) response: Response) {
    const chat = await this.conversationService.get(request.user.id, id);
    if (chat.archivedAt || chat.activeRunId) throw new ConflictException('当前编辑会话有进行中的操作或已归档');
    const cancellation = new AbortController(), stop = () => cancellation.abort();
    response.once('close', stop);
    try {
      const plan = await desktopModelingPlan(this.ai, this.files, request.user.id, id, chat.projectId, payload, cancellation.signal);
      await this.conversationService.fillTitleFromFirstUserMessage(id, (payload as { prompt: string }).prompt);
      return ok(plan);
    } finally { response.off('close', stop); }
  }

  @Get()
  async list(@Request() request: AuthenticatedAgentRequest, @Query() query: QueryConversationsDto) {
    return ok(await this.conversationService.list(request.user.id, query));
  }

  @Post()
  @HttpCode(200)
  async create(
    @Request() request: AuthenticatedAgentRequest,
    @Body() dto: CreateAgentConversationDto,
  ) {
    return ok(
      await this.conversationService.create(request.user.id, {
        title: dto.title,
        projectId: dto.projectId,
      }),
    );
  }

  @Post(':conversationId/branch')
  @HttpCode(200)
  async branch(
    @Request() request: AuthenticatedAgentRequest,
    @Param('conversationId', new ParseUUIDPipe()) conversationId: string,
    @Body() dto: BranchAgentConversationDto = {},
  ) {
    return ok(
      await this.conversationService.branch(
        request.user.id,
        conversationId,
        dto.throughMessageId,
      ),
    );
  }

  @Post(':conversationId/compact')
  @HttpCode(200)
  async compact(
    @Request() request: AuthenticatedAgentRequest,
    @Param('conversationId', new ParseUUIDPipe()) conversationId: string,
  ) {
    return ok(await this.conversationService.compact(request.user.id, conversationId));
  }

  @Post(':conversationId/recovery/:root/stop')
  @HttpCode(200)
  async stopRecovery(@Request() request: AuthenticatedAgentRequest,
    @Param('conversationId', new ParseUUIDPipe()) conversationId: string,
    @Param('root', new ParseUUIDPipe()) root: string) {
    await this.conversationService.stopRecovery(request.user.id, conversationId, root);
    return ok({ stopped: true });
  }

  @Post(':conversationId/retry-submission')
  @HttpCode(200)
  async retrySubmission(
    @Request() request: AuthenticatedAgentRequest,
    @Param('conversationId', new ParseUUIDPipe()) conversationId: string,
    @Body() dto: RetrySubmissionDto,
  ) {
    return ok(await this.conversationService.reserveRecovery(request.user.id, conversationId,
      dto.rootRequestId, 'transport:' + dto.requestId + ':' + dto.attempt, dto.status ? 'HTTP ' + dto.status : '连接中断，提交结果待确认'));
  }

  @Get(':conversationId')
  async get(
    @Request() request: AuthenticatedAgentRequest,
    @Param('conversationId', new ParseUUIDPipe()) conversationId: string,
  ) {
    return ok(await this.conversationService.get(request.user.id, conversationId));
  }

  @Patch(':conversationId')
  async update(
    @Request() request: AuthenticatedAgentRequest,
    @Param('conversationId', new ParseUUIDPipe()) conversationId: string,
    @Body() dto: UpdateConversationDto,
  ) {
    return ok(await this.conversationService.update(request.user.id, conversationId, dto));
  }

  @Delete(':conversationId')
  async remove(
    @Request() request: AuthenticatedAgentRequest,
    @Param('conversationId', new ParseUUIDPipe()) conversationId: string,
  ) {
    return ok(await this.conversationService.remove(request.user.id, conversationId));
  }

  @Get(':conversationId/messages')
  async listMessages(
    @Request() request: AuthenticatedAgentRequest,
    @Param('conversationId', new ParseUUIDPipe()) conversationId: string,
    @Query() query: QueryAgentMessagesDto,
  ) {
    return ok(
      await this.conversationService.listMessages(request.user.id, conversationId, {
        after: query.after,
        before: query.before,
        limit: query.limit,
      }),
    );
  }
}
