import { AgentConversationService } from './agent-conversation.service';
import { streamDesktopPlan, submitDesktopReply } from './desktop-planning';
import {
  Controller,
  Get,
  Headers,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Request,
  UseGuards,
  UsePipes,
  ValidationPipe,
  Body,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ok } from '../api-compat/api-response';
import { AgentDraftPlannerService } from './agent-draft-planner.service';
import { AgentEventStreamService } from './agent-event-stream.service';
import { AgentPageEditService } from './page-edit.service';
import { AgentRunService } from './agent-run.service';
import { AgentRiskLevel, AgentRunScope } from './agent.types';
import {
  ClaimAgentClientStepDto,
  CompleteAgentClientStepDto,
  ResolveAgentApprovalDto,
} from './dto/agent-execution.dto';
import {
  CreateAgentRunDto,
  DesktopRunDto,
  PreparePageEditsDto,
  QueryAgentEventsDto,
  StreamAgentEventsDto,
  NativeSceneDesignDto,
  ContinueAgentTaskDto,
} from './dto/agent-run.dto';
import { AgentEvent } from './entities/agent-event.entity';
import { AgentRun } from './entities/agent-run.entity';
import { executionContinuation } from './task-continuation';
import { ComponentSettingsDto } from './dto/component-settings.dto';

type AuthenticatedAgentRequest = {
  user: { id: string };
};

@Controller('api/agent/runs')
@UseGuards(JwtAuthGuard)
@UsePipes(
  new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
    forbidUnknownValues: true,
  }),
)
export class AgentRunsController {
  constructor(
    private readonly plannerService: AgentDraftPlannerService,
    private readonly runService: AgentRunService,
    private readonly eventStreamService: AgentEventStreamService,
    private readonly pageEdits: AgentPageEditService,
    private readonly conversations: AgentConversationService,
  ) {}

  @Post(':runId/page-edit-preview')
  @HttpCode(200)
  async pageEditPreview(@Request() request: AuthenticatedAgentRequest, @Param('runId', new ParseUUIDPipe()) runId: string, @Body() dto: PreparePageEditsDto) {
    return ok(await this.pageEdits.prepare(request.user, runId, dto.content));
  }

  @Post('scene-design')
  @HttpCode(200)
  sceneDesign(@Body() dto: NativeSceneDesignDto) {
    return ok(this.plannerService.createNativeSceneDesign(dto));
  }

  @Post('component-settings')
  @HttpCode(200)
  async componentSettings(@Request() request: AuthenticatedAgentRequest, @Body() dto: ComponentSettingsDto, @Res({ passthrough: true }) response: Response) {
    return ok(await this.withPlanningAbort(response, signal => this.plannerService.suggestComponentSettings(request.user.id, dto, signal)));
  }

  @Post('scene-component-settings')
  @HttpCode(200)
  async sceneComponentSettings(@Request() request: AuthenticatedAgentRequest, @Body() dto: ComponentSettingsDto, @Res({ passthrough: true }) response: Response) {
    return ok(await this.withPlanningAbort(response, signal => this.plannerService.suggestComponentSettings(request.user.id, dto, signal, AgentRunScope.W3D)));
  }

  @Post('desktop-reply')
  @HttpCode(200)
  desktopReply(@Request() request: AuthenticatedAgentRequest, @Body() value: unknown) {
    submitDesktopReply(request.user.id, value);
    return ok({ received: true });
  }

  @Post('desktop-plan')
  async desktopPlan(@Request() request: AuthenticatedAgentRequest, @Body() dto: DesktopRunDto, @Res() response: Response) {
    const { desktopGuidance, ...input } = dto;
    return this.withPlanningAbort(response, signal => streamDesktopPlan(request.user.id, dto.modelId, desktopGuidance, response, signal, async () => {
      const result = await this.plannerService.createDraft(request.user.id, input, undefined, signal);
      return { ...this.toRunView(result.run), replayed: result.replayed };
    }));
  }

  @Post(':runId/desktop-task')
  async desktopTask(@Request() request: AuthenticatedAgentRequest, @Param('runId', new ParseUUIDPipe()) runId: string,
    @Body() dto: ContinueAgentTaskDto, @Res() response: Response) {
    return this.desktopContinuation(request.user.id, runId, response, dto);
  }

  @Post(':runId/desktop-industrial')
  async desktopIndustrial(@Request() request: AuthenticatedAgentRequest, @Param('runId', new ParseUUIDPipe()) runId: string, @Res() response: Response) {
    return this.desktopContinuation(request.user.id, runId, response);
  }

  private async desktopContinuation(owner: string, runId: string, response: Response, dto?: ContinueAgentTaskDto) {
    const run = await this.runService.getOwnedRun(owner, runId);
    return this.withPlanningAbort(response, signal => streamDesktopPlan(owner, run.contextJson?.industrial?.modelId, undefined, response, signal, async () => {
      const result = dto ? await this.plannerService.continueTask(owner, runId, dto, signal) : await this.plannerService.continueIndustrial(owner, runId, signal);
      return { run: result.run ? this.toRunView(result.run) : null, stopped: result.stopped };
    }));
  }

  @Post()
  @HttpCode(200)
  async create(
    @Request() request: AuthenticatedAgentRequest,
    @Body() dto: CreateAgentRunDto,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.withPlanningAbort(response, signal =>
      this.plannerService.createDraft(request.user.id, dto, undefined, signal),
    );
    return ok({
      ...this.toRunView(result.run),
      replayed: result.replayed,
    });
  }

  @Post(':runId/continue-industrial')
  @HttpCode(200)
  async continueIndustrial(
    @Request() request: AuthenticatedAgentRequest,
    @Param('runId', new ParseUUIDPipe()) runId: string,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.withPlanningAbort(response, signal =>
      this.plannerService.continueIndustrial(request.user.id, runId, signal),
    );
    return ok({ run: result.run ? this.toRunView(result.run) : null, stopped: result.stopped });
  }

  @Post('by-client-request/:clientRequestId/stop')
  @HttpCode(200)
  async stopPlanningRequest(
    @Request() request: AuthenticatedAgentRequest,
    @Param('clientRequestId', new ParseUUIDPipe()) clientRequestId: string,
  ) {
    return ok(this.toRunView(await this.runService.stopPlanningRequest(request.user.id, clientRequestId)));
  }

  @Get(':runId/execution')
  async execution(@Request() request: AuthenticatedAgentRequest, @Param('runId', new ParseUUIDPipe()) runId: string) {
    const { run, steps } = await this.runService.executionSnapshot(request.user.id, runId);
    const root = run.contextJson?.industrial?.recovery?.root || run.contextJson?.industrial?.rootRequestId || run.clientRequestId;
    const ledger = run.conversationId && !run.contextJson?.runtimeOnly && ['PAGE', 'CHART', 'W3D'].includes(run.scope)
      ? await this.conversations.recoveryState(request.user.id, run.conversationId, root) : undefined;
    return ok({ run: this.toRunView(run), continuation: executionContinuation(run, steps, ledger), steps: steps.map(step => ({
      id: step.id, key: step.planStepKey, position: step.position, toolName: step.toolName, riskLevel: step.riskLevel, status: step.status,
      clientCallId: step.clientCallId, result: step.resultJson, errorCode: step.errorCode, errorMessage: step.errorMessage,
      startedAt: step.startedAt, completedAt: step.completedAt,
    })) });
  }

  @Post(':runId/continue-task')
  @HttpCode(200)
  async continueTask(@Request() request: AuthenticatedAgentRequest, @Param('runId', new ParseUUIDPipe()) runId: string, @Body() dto: ContinueAgentTaskDto, @Res({ passthrough: true }) response: Response) {
    const result = await this.withPlanningAbort(response, signal => this.plannerService.continueTask(request.user.id, runId, dto, signal));
    return ok({ run: result.run ? this.toRunView(result.run) : null, stopped: result.stopped });
  }

  private async withPlanningAbort<T>(
    response: Response,
    operation: (signal: AbortSignal) => Promise<T>,
  ): Promise<T> {
    const controller = new AbortController();
    const closed = () => {
      if (!response.writableEnded) controller.abort(new Error('规划请求连接已关闭'));
    };
    response.once('close', closed);
    if (response.destroyed) closed();
    try {
      return await operation(controller.signal);
    } finally {
      response.removeListener('close', closed);
    }
  }

  @Post(':runId/approval')
  @HttpCode(200)
  async approval(
    @Request() request: AuthenticatedAgentRequest,
    @Param('runId', new ParseUUIDPipe()) runId: string,
    @Body() dto: ResolveAgentApprovalDto,
  ) {
    const run = await this.runService.resolveApproval({
      userId: request.user.id,
      runId,
      planHash: dto.planHash,
      decision: dto.decision,
    });
    return ok(this.toRunView(run));
  }

  @Post(':runId/client/dispatch')
  @HttpCode(200)
  async dispatchClientStep(
    @Request() request: AuthenticatedAgentRequest,
    @Param('runId', new ParseUUIDPipe()) runId: string,
    @Body() dto: ClaimAgentClientStepDto,
  ) {
    const result = await this.runService.claimClientStep({
      userId: request.user.id,
      runId,
      clientInstanceId: dto.clientInstanceId,
    });
    return ok({
      status: result.status,
      runStatus: result.run.status,
      blockedReason: result.blockedReason ?? null,
      step: result.step
        ? {
            id: result.step.id,
            runId: result.run.id,
            stepKey: result.step.planStepKey,
            callId: result.step.clientCallId,
            toolName: result.step.toolName,
            riskLevel: result.step.riskLevel,
            executionTarget: result.step.executionTarget,
            baseRevision: result.step.baseRevision,
            input: result.step.inputJson,
            leaseExpiresAt: result.step.clientLeaseExpiresAt,
          }
        : null,
    });
  }

  @Post(':runId/stop')
  @HttpCode(200)
  async stopClientRun(
    @Request() request: AuthenticatedAgentRequest,
    @Param('runId', new ParseUUIDPipe()) runId: string,
  ) {
    return ok(this.toRunView(await this.runService.stopClientRun(request.user.id, runId)));
  }

  @Post(':runId/client/results')
  @HttpCode(200)
  async completeClientStep(
    @Request() request: AuthenticatedAgentRequest,
    @Param('runId', new ParseUUIDPipe()) runId: string,
    @Body() dto: CompleteAgentClientStepDto,
  ) {
    const result = await this.runService.completeClientStep({
      userId: request.user.id,
      runId,
      clientInstanceId: dto.clientInstanceId,
      clientCallId: dto.clientCallId,
      success: dto.success,
      resultJson: dto.result,
      errorCode: dto.errorCode,
      errorMessage: dto.errorMessage,
    });
    return ok({
      runStatus: result.run.status,
      stepStatus: result.step.status,
      callId: result.step.clientCallId,
    });
  }

  @Get(':runId')
  async detail(
    @Request() request: AuthenticatedAgentRequest,
    @Param('runId', new ParseUUIDPipe()) runId: string,
  ) {
    const run = await this.runService.getOwnedRun(request.user.id, runId);
    return ok(this.toRunView(run));
  }

  @Get(':runId/events')
  async events(
    @Request() request: AuthenticatedAgentRequest,
    @Param('runId', new ParseUUIDPipe()) runId: string,
    @Query() query: QueryAgentEventsDto,
  ) {
    const { events, total } = await this.runService.listEventPage(
      request.user.id,
      runId,
      query.after,
      query.limit,
    );
    const hasMore = events.length > query.limit;
    const items = events
      .slice(0, query.limit)
      .map((event) => this.toEventView(event));
    return ok({
      items,
      total,
      nextAfter: items.at(-1)?.seq ?? query.after,
      hasMore,
    });
  }

  @Get(':runId/stream')
  async stream(
    @Request() request: AuthenticatedAgentRequest,
    @Param('runId', new ParseUUIDPipe()) runId: string,
    @Query() query: StreamAgentEventsDto,
    @Headers('last-event-id') lastEventId: string | undefined,
    @Res() response: Response,
  ) {
    await this.runService.getOwnedRun(request.user.id, runId);
    const releaseConnection = this.eventStreamService.acquireConnection(
      request.user.id,
    );
    response.status(200);
    response.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    response.setHeader('Cache-Control', 'no-cache, no-transform');
    response.setHeader('Connection', 'keep-alive');
    response.setHeader('X-Accel-Buffering', 'no');
    response.flushHeaders();

    const stream = this.eventStreamService.create(
      runId,
      lastEventId?.trim() || query.after,
    );
    let closed = false;
    let blocked = false;
    const pendingPayloads: string[] = [];
    let subscription: ReturnType<typeof stream.subscribe> | null = null;
    const closeStream = () => {
      if (closed) return;
      closed = true;
      subscription?.unsubscribe();
      response.removeListener('drain', flushPending);
      releaseConnection();
    };
    const writePayload = (payload: string) => {
      if (closed) return;
      if (blocked) {
        if (pendingPayloads.length >= 200) {
          closeStream();
          response.end();
          return;
        }
        pendingPayloads.push(payload);
        return;
      }
      blocked = !response.write(payload);
    };
    function flushPending() {
      if (closed) return;
      blocked = false;
      while (pendingPayloads.length) {
        const payload = pendingPayloads.shift();
        if (payload && !response.write(payload)) {
          blocked = true;
          return;
        }
      }
    }
    response.on('drain', flushPending);
    response.once('close', closeStream);
    writePayload('retry: 3000\n\n');
    subscription = stream.subscribe({
      next: (message) => {
        const id = message.id ? `id: ${message.id}\n` : '';
        writePayload(
          `${id}event: ${message.event}\ndata: ${JSON.stringify(message.data)}\n\n`,
        );
      },
      complete: () => {
        closeStream();
        response.end();
      },
    });
  }

  private toRunView(run: AgentRun) {
    const planSteps = run.planJson?.steps ?? [];
    const executionMode =
      planSteps.length > 0 &&
      planSteps.every((step) => step.riskLevel === AgentRiskLevel.DRAFT)
        ? ('draft_only' as const)
        : planSteps.length > 0 &&
            planSteps.every((step) => step.riskLevel === AgentRiskLevel.READ)
          ? ('read_tools' as const)
          : ('guarded_tools' as const);
    return {
      id: run.id,
      clientRequestId: run.clientRequestId,
      scope: run.scope,
      editorInstanceId: run.contextJson?.editorInstanceId || null,
      referencedComponentId: run.contextJson?.referencedComponentId,
      resolutionProfile: run.contextJson?.resolutionProfile,
      contentFingerprint: run.contextJson?.contentFingerprint,
      ...(run.contextJson?.runtimeOnly === true
        ? { runtimeOnly: true, runtimeContextKey: run.contextJson.editorInstanceId || null }
        : {}),
      executionMode,
      status: run.status,
      input: run.inputText,
      projectId: run.projectId,
      conversationId: run.conversationId,
      pageUid: run.pageUid,
      baseRevision: run.baseRevision,
      planHash: run.planHash,
      approvedPlanHash: run.approvedPlanHash,
      approvedAt: run.approvedAt,
      plan: run.planJson
        ? {
            ...run.planJson,
            steps: run.planJson.steps.map((step) => ({
              ...step,
              executable:
                [
                  AgentRiskLevel.READ,
                  AgentRiskLevel.DRAFT,
                  AgentRiskLevel.WRITE,
                ].includes(step.riskLevel) && step.executionTarget === 'client',
            })),
          }
        : null,
      resultSummary: run.resultSummary,
      error:
        run.errorCode || run.errorMessage
          ? { code: run.errorCode, message: run.errorMessage }
          : null,
      lastEventSeq: run.eventSeq,
      createdAt: run.createdAt,
      updatedAt: run.updatedAt,
      startedAt: run.startedAt,
      completedAt: run.completedAt,
    };
  }

  private toEventView(event: AgentEvent) {
    return {
      id: event.id,
      runId: event.runId,
      stepId: event.stepId,
      seq: event.eventSeq,
      type: event.eventType,
      data: event.payloadJson,
      createdAt: event.createdAt,
    };
  }
}
