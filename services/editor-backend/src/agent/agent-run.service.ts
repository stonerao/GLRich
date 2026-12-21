import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { createHash, randomUUID } from 'node:crypto';
import { DataSource, EntityManager, In, Repository } from 'typeorm';
import {
  AppendAgentEventInput,
  ClaimAgentClientStepInput,
  CompleteAgentClientStepInput,
  CreateAgentRunInput,
  CreateAgentRunResult,
  AgentClientDispatchResult,
  ResolveAgentApprovalInput,
} from './agent-run.contract';
import {
  hashAgentRunRequest,
  normalizeCreateAgentRunInput,
} from './agent-run-input';
import {
  AgentApprovalDecision,
  AgentEventType,
  AgentPlanDefinition,
  AgentRiskLevel,
  AgentRunScope,
  AgentRunStatus,
  AgentStepStatus,
} from './agent.types';
import { AgentConversation } from './entities/agent-conversation.entity';
import { AgentEvent } from './entities/agent-event.entity';
import { AgentRun } from './entities/agent-run.entity';
import { AgentStep } from './entities/agent-step.entity';
import { AgentEventStoreService } from './agent-event-store.service';
import { AgentSnapshotService } from './agent-snapshot.service';
import { AgentUsagePolicyService } from './agent-usage-policy.service';
import { industrialToolCatalog } from './industrial/tool-catalog';

@Injectable()
export class AgentRunService {
  private readonly planningControllers = new Map<string, AbortController>();

  constructor(
    @InjectRepository(AgentRun)
    private readonly runRepository: Repository<AgentRun>,
    private readonly dataSource: DataSource,
    private readonly snapshotService: AgentSnapshotService,
    private readonly eventStore: AgentEventStoreService,
    private readonly usagePolicy: AgentUsagePolicyService,
  ) {}

  /**
   * 同一用户重复提交 clientRequestId 时返回原 Run；请求内容变化则拒绝复用。
   */
  async createOrGet(input: CreateAgentRunInput): Promise<CreateAgentRunResult> {
    const normalized = normalizeCreateAgentRunInput(input);
    const requestHash = hashAgentRunRequest(normalized);
    const existing = await this.findByClientRequest(
      normalized.userId,
      normalized.clientRequestId,
    );
    if (existing) {
      return this.resolveExisting(existing, requestHash);
    }

    try {
      return await this.dataSource.transaction(async (manager) => {
        const concurrent = await manager.getRepository(AgentRun).findOne({
          where: {
            userId: normalized.userId,
            clientRequestId: normalized.clientRequestId,
          },
        });
        if (concurrent) {
          return this.resolveExisting(concurrent, requestHash);
        }
        return this.createRunInTransaction(manager, normalized, requestHash);
      });
    } catch (error) {
      // 唯一索引处理两个请求同时越过首次查询的竞争窗口。
      const concurrent = await this.findByClientRequest(
        normalized.userId,
        normalized.clientRequestId,
      );
      if (concurrent) {
        return this.resolveExisting(concurrent, requestHash);
      }
      throw error;
    }
  }

  /** 在事务内锁定 Run，原子递增 eventSeq 并同步写入 Outbox。 */
  async appendEvent(input: AppendAgentEventInput): Promise<AgentEvent> {
    return this.dataSource.transaction(async (manager) => {
      const run = await this.lockOwnedRun(manager, input.userId, input.runId);
      if (input.stepId) {
        const ownsStep = await manager.getRepository(AgentStep).exists({
          where: { id: input.stepId, runId: run.id },
        });
        if (!ownsStep) {
          throw new NotFoundException('Agent 步骤不存在');
        }
      }
      return this.eventStore.appendInTransaction(
        manager,
        run,
        input.eventType,
        input.payloadJson ?? null,
        input.stepId ?? null,
      );
    });
  }

  /** 仅按当前用户所有权读取 Run，避免跨用户访问。 */
  async getOwnedRun(userId: string, runId: string): Promise<AgentRun> {
    const run = await this.runRepository.findOne({
      where: { id: runId, userId },
    });
    if (!run) {
      throw new NotFoundException('Agent Run 不存在');
    }
    this.assertRuntimePlan(run);
    return run;
  }

  async stopClientRun(userId: string, runId: string): Promise<AgentRun> {
    const run = await this.dataSource.transaction(async manager => {
      const run = await this.lockOwnedRun(manager, userId, runId);
      if ([AgentRunStatus.SUCCEEDED, AgentRunStatus.FAILED, AgentRunStatus.CANCELLED].includes(run.status)) return run;
      if (run.status === AgentRunStatus.PAUSED && run.errorCode === 'AGENT_USER_STOPPED') return run;
      run.status = AgentRunStatus.PAUSED;
      run.errorCode = 'AGENT_USER_STOPPED';
      run.errorMessage = '用户已停止执行，已完成动作保留；在途结果仍需核验';
      await manager.getRepository(AgentRun).save(run);
      await this.eventStore.appendInTransaction(manager, run, AgentEventType.RUN_PAUSED, { runStatus: run.status, errorCode: run.errorCode }, null);
      return run;
    });
    if (run.status === AgentRunStatus.PAUSED) {
      this.planningControllers.get(runId)?.abort(new Error('用户已停止规划，已完成动作保留'));
    }
    return run;
  }

  async stopPlanningRequest(userId: string, clientRequestId: string): Promise<AgentRun> {
    const run = await this.findByClientRequest(userId, clientRequestId);
    if (!run) throw new NotFoundException('Agent Run 尚未创建');
    return this.stopClientRun(userId, run.id);
  }

  async bindPlanningCancellation(userId: string, runId: string) {
    const controller = new AbortController();
    this.planningControllers.set(runId, controller);
    const release = () => {
      if (this.planningControllers.get(runId) === controller) this.planningControllers.delete(runId);
    };
    try {
      const run = await this.getOwnedRun(userId, runId);
      if (run.status !== AgentRunStatus.PLANNING) controller.abort(new Error('Agent 规划已停止'));
      return { signal: controller.signal, abort: (reason: unknown) => controller.abort(reason), release };
    } catch (error) {
      release();
      throw error;
    }
  }

  async industrialQueryResults(userId: string, runId: string) {
    const run = await this.getOwnedRun(userId, runId);
    const names = new Set(['get_page_state', 'list_actions', 'get_scene_summary', 'list_objects', 'get_object', 'get_view_objects', 'read_details']);
    const steps = await this.dataSource.getRepository(AgentStep).find({ where: { runId }, order: { position: 'ASC' } });
    if (run.status !== AgentRunStatus.SUCCEEDED || !steps.length || steps.some(step =>
      step.status !== AgentStepStatus.SUCCEEDED || step.riskLevel !== AgentRiskLevel.READ || !step.resultJson ||
      !/^(chart|w3d)\.industrial_/.test(step.toolName) || !names.has(step.toolName.replace(/^(chart|w3d)\.industrial_/, ''))))
      throw new ConflictException('只有已成功的工业只读查询批次允许继续规划');
    return { run, results: steps.map(step => ({ toolName: step.toolName, input: step.inputJson, result: step.resultJson })) };
  }

  async executionSnapshot(userId: string, runId: string) {
    const run = await this.getOwnedRun(userId, runId);
    const steps = await this.dataSource.getRepository(AgentStep).find({ where: { runId: run.id }, order: { position: 'ASC' } });
    return { run, steps };
  }

  async recentIndustrialPagination(userId: string, current: AgentRun) {
    const isRecord = (value: unknown): value is Record<string, unknown> =>
      value !== null && typeof value === 'object' && !Array.isArray(value);
    const key = current.contextJson?.editorInstanceId;
    if (current.contextJson?.runtimeOnly !== true || !key || !current.conversationId || !current.projectId) return null;
    const query = this.dataSource.getRepository(AgentStep).createQueryBuilder('step')
      .innerJoinAndSelect('step.run', 'run')
      .where('run.userId = :userId', { userId })
      .andWhere('run.conversationId = :conversationId', { conversationId: current.conversationId })
      .andWhere('run.projectId = :projectId', { projectId: current.projectId })
      .andWhere('run.scope = :scope', { scope: current.scope })
      .andWhere('run.status = :runStatus', { runStatus: AgentRunStatus.SUCCEEDED })
      .andWhere('step.status = :stepStatus', { stepStatus: AgentStepStatus.SUCCEEDED })
      .andWhere('step.riskLevel = :riskLevel', { riskLevel: AgentRiskLevel.READ })
      .andWhere('step.toolName IN (:...names)', { names: [`${current.scope.toLowerCase()}.industrial_list_objects`, `${current.scope.toLowerCase()}.industrial_get_view_objects`] });
    if (current.pageUid) query.andWhere('run.pageUid = :pageUid', { pageUid: current.pageUid });
    else query.andWhere('run.pageUid IS NULL');
    const rows = await query.orderBy('step.updatedAt', 'DESC').addOrderBy('step.position', 'DESC').take(32).getMany();
    const step = rows.find(item => item.run.contextJson?.runtimeOnly === true && item.run.contextJson.editorInstanceId === key);
    const result = step?.resultJson;
    if (!result || result.accepted !== true || !isRecord(result.data)) return null;
    const data = result.data;
    // 只看最后一页；末页或无效 next 不能退回更早的可续页回执。
    if (data.hasMore === false) return { hasMore: false, next: null };
    if (data.hasMore !== true) return null;
    if (!isRecord(data.next) || data.next.tool !== 'list_objects' || !isRecord(data.next.args) || data.next.args.page !== 'next') return null;
    const source = data.next.args;
    const args: Record<string, string | boolean> = { page: 'next' };
    for (const name of ['query', 'kind', 'area']) {
      if (source[name] === undefined) continue;
      if (typeof source[name] !== 'string' || source[name].length > 500) return null;
      args[name] = source[name];
    }
    if (source.inView !== undefined) {
      if (typeof source.inView !== 'boolean') return null;
      args.inView = source.inView;
    }
    return { hasMore: true, next: { tool: 'list_objects', args } };
  }

  /** 为 SSE 重连读取指定序号之后的持久化事件。 */
  async listEventsAfter(
    userId: string,
    runId: string,
    afterEventSeq = '0',
    limit = 200,
  ): Promise<AgentEvent[]> {
    await this.getOwnedRun(userId, runId);
    return this.eventStore.listAfter(runId, afterEventSeq, limit);
  }

  async listEventPage(
    userId: string,
    runId: string,
    afterEventSeq: string,
    limit: number,
  ): Promise<{ events: AgentEvent[]; total: string }> {
    const run = await this.getOwnedRun(userId, runId);
    // 事件只追加，发号与事件同事务提交；计数和本页上界取同一已提交快照。
    const events = await this.eventStore.listAfter(
      runId,
      afterEventSeq,
      limit + 1,
      run.eventSeq,
    );
    return { events, total: run.eventSeq };
  }

  /** 将新建任务推进到规划中；重复调用不会重复产生模型请求。 */
  async startPlanning(
    userId: string,
    runId: string,
  ): Promise<{ run: AgentRun; started: boolean }> {
    return this.usagePolicy.withPlanningLock(userId, async (manager) => {
      const run = await this.lockOwnedRun(manager, userId, runId);
      if (run.status !== AgentRunStatus.CREATED) {
        return { run, started: false };
      }

      await this.usagePolicy.assertPlanningQuota(manager, userId, run.id);
      run.status = AgentRunStatus.PLANNING;
      run.startedAt = run.startedAt ?? new Date();
      await manager.getRepository(AgentRun).save(run);
      await this.eventStore.appendInTransaction(
        manager,
        run,
        AgentEventType.RUN_STATUS_CHANGED,
        { runStatus: AgentRunStatus.PLANNING },
        null,
      );
      return { run, started: true };
    });
  }

  /** 保存经过规范化的草案计划，并为每个工具调用建立独立 Step。 */
  async completePlanning(
    userId: string,
    runId: string,
    plan: AgentPlanDefinition,
  ): Promise<AgentRun> {
    return this.dataSource.transaction(async (manager) => {
      const run = await this.lockOwnedRun(manager, userId, runId);
      if (run.status !== AgentRunStatus.PLANNING) {
        if ([AgentRunStatus.PAUSED, AgentRunStatus.CANCELLED].includes(run.status)) return run;
        if (run.planJson) {
          return run;
        }
        throw new ConflictException('Agent Run 当前状态不允许保存计划');
      }
      this.assertRuntimePlan(run, plan.steps);

      const stepRepository = manager.getRepository(AgentStep);
      const steps = plan.steps.map((definition, index) =>
        stepRepository.create({
          runId: run.id,
          position: index + 1,
          planStepKey: definition.key,
          idempotencyKey: `agent-step:${run.id}:${index + 1}`,
          toolName: definition.toolName,
          riskLevel: definition.riskLevel,
          requiresConfirmation: definition.requiresConfirmation ? 1 : 0,
          executionTarget: definition.executionTarget,
          clientCallId: null,
          clientLeaseOwner: null,
          clientLeaseExpiresAt: null,
          targetType: run.scope,
          targetId: run.pageUid || run.projectId,
          baseRevision: run.baseRevision,
          inputJson: definition.input,
          resultJson: null,
          status: definition.requiresConfirmation
            ? AgentStepStatus.AWAITING_CONFIRMATION
            : AgentStepStatus.PENDING,
          errorCode: null,
          errorMessage: null,
          startedAt: null,
          completedAt: null,
        }),
      );
      if (steps.length > 0) {
        await stepRepository.save(steps);
      }

      const requiresConfirmation = plan.steps.some(
        (step) => step.requiresConfirmation,
      );
      run.planJson = plan;
      run.planHash = this.hashPlan(plan);
      run.approvedPlanHash = null;
      run.approvedAt = null;
      run.resultSummary = plan.summary;
      run.status =
        plan.steps.length === 0
          ? AgentRunStatus.SUCCEEDED
          : requiresConfirmation
            ? AgentRunStatus.AWAITING_CONFIRMATION
            : AgentRunStatus.READY;
      run.completedAt =
        run.status === AgentRunStatus.SUCCEEDED ? new Date() : null;
      await manager.getRepository(AgentRun).save(run);

      await this.eventStore.appendInTransaction(
        manager,
        run,
        AgentEventType.PLAN_CREATED,
        { message: plan.summary, runStatus: run.status },
        null,
      );
      return run;
    });
  }

  /** 审批只对当前 planHash 生效，拒绝“确认旧计划、执行新计划”。 */
  async resolveApproval(input: ResolveAgentApprovalInput): Promise<AgentRun> {
    return this.dataSource.transaction(async (manager) => {
      const run = await this.lockOwnedRun(manager, input.userId, input.runId);
      this.assertRuntimePlan(run);
      if (!run.planHash || run.planHash !== input.planHash) {
        throw new ConflictException({
          code: 'AGENT_PLAN_CHANGED',
          message: 'Agent 计划已变化，请重新查看后再确认',
        });
      }
      if (
        input.decision === AgentApprovalDecision.APPROVE &&
        run.approvedPlanHash === input.planHash
      ) {
        return run;
      }
      if (run.status !== AgentRunStatus.AWAITING_CONFIRMATION) {
        throw new ConflictException({
          code: 'AGENT_APPROVAL_NOT_ALLOWED',
          message: 'Agent Run 当前状态不允许审批',
        });
      }

      const stepRepository = manager.getRepository(AgentStep);
      const steps = await stepRepository.find({ where: { runId: run.id } });
      this.assertRuntimePlan(run, steps);
      const resolvedAt = new Date();
      if (input.decision === AgentApprovalDecision.REJECT) {
        for (const step of steps) {
          if (step.status === AgentStepStatus.AWAITING_CONFIRMATION) {
            step.status = AgentStepStatus.CANCELLED;
            step.completedAt = resolvedAt;
          }
        }
        run.status = AgentRunStatus.CANCELLED;
        run.completedAt = resolvedAt;
      } else {
        for (const step of steps) {
          if (step.status === AgentStepStatus.AWAITING_CONFIRMATION) {
            step.status = AgentStepStatus.PENDING;
          }
        }
        run.approvedPlanHash = input.planHash;
        run.approvedAt = resolvedAt;
        run.status = AgentRunStatus.READY;
      }
      if (steps.length) await stepRepository.save(steps);
      await manager.getRepository(AgentRun).save(run);
      await this.eventStore.appendInTransaction(
        manager,
        run,
        AgentEventType.APPROVAL_RESOLVED,
        {
          runStatus: run.status,
          planHash: input.planHash,
          approvalDecision: input.decision,
        },
        null,
      );
      return run;
    });
  }

  /**
   * 原子领取客户端 READ/DRAFT/guarded WRITE 工具；DESTRUCTIVE 继续硬拒绝。
   */
  async claimClientStep(
    input: ClaimAgentClientStepInput,
  ): Promise<AgentClientDispatchResult> {
    return this.dataSource.transaction(async (manager) => {
      const run = await this.lockOwnedRun(manager, input.userId, input.runId);
      if (
        run.status === AgentRunStatus.SUCCEEDED ||
        run.status === AgentRunStatus.FAILED ||
        run.status === AgentRunStatus.CANCELLED ||
        run.status === AgentRunStatus.PAUSED
      ) {
        return { status: 'COMPLETED', run, step: null };
      }
      if (run.status === AgentRunStatus.AWAITING_CONFIRMATION) {
        throw new ConflictException({
          code: 'AGENT_APPROVAL_REQUIRED',
          message: '请先确认当前 Agent 计划',
        });
      }
      if (
        run.status !== AgentRunStatus.READY &&
        run.status !== AgentRunStatus.EXECUTING
      ) {
        throw new ConflictException({
          code: 'AGENT_DISPATCH_NOT_ALLOWED',
          message: 'Agent Run 当前状态不允许领取工具调用',
        });
      }

      const stepRepository = manager.getRepository(AgentStep);
      const steps = await stepRepository.find({
        where: { runId: run.id },
        order: { position: 'ASC' },
      });
      this.assertRuntimePlan(run);
      this.assertRuntimePlan(run, steps);
      const active = steps.find(
        (step) => step.status === AgentStepStatus.AWAITING_CLIENT,
      );
      const now = new Date();
      if (active) {
        const leaseActive = Boolean(
          active.clientLeaseExpiresAt && active.clientLeaseExpiresAt > now,
        );
        if (leaseActive && active.clientLeaseOwner !== input.clientInstanceId) {
          return { status: 'BUSY', run, step: null };
        }
        if (leaseActive) {
          active.clientLeaseExpiresAt = this.createClientLeaseExpiry();
          await stepRepository.save(active);
          return { status: 'DISPATCHED', run, step: active };
        }
        if (active.riskLevel === AgentRiskLevel.WRITE) {
          active.status = AgentStepStatus.VERIFYING;
          active.clientLeaseOwner = null;
          active.clientLeaseExpiresAt = null;
          run.status = AgentRunStatus.PAUSED;
          run.errorCode = 'AGENT_WRITE_OUTCOME_UNCERTAIN';
          run.errorMessage = '写操作回执超时，已暂停自动执行并等待人工核验';
          await stepRepository.save(active);
          await manager.getRepository(AgentRun).save(run);
          await this.eventStore.appendInTransaction(
            manager,
            run,
            AgentEventType.RUN_PAUSED,
            { runStatus: run.status, errorCode: run.errorCode },
            active.id,
          );
          return {
            status: 'BLOCKED',
            run,
            step: active,
            blockedReason: run.errorCode,
          };
        }
        active.clientLeaseOwner = input.clientInstanceId;
        active.clientLeaseExpiresAt = this.createClientLeaseExpiry();
        await stepRepository.save(active);
        await this.eventStore.appendInTransaction(
          manager,
          run,
          AgentEventType.CLIENT_TOOL_REQUESTED,
          {
            toolName: active.toolName,
            clientCallId: active.clientCallId ?? undefined,
          },
          active.id,
        );
        return { status: 'DISPATCHED', run, step: active };
      }

      const next = this.findRunnableStep(run, steps);
      if (!next) {
        if (
          steps.every((step) =>
            [AgentStepStatus.SUCCEEDED, AgentStepStatus.SKIPPED].includes(
              step.status,
            ),
          )
        ) {
          run.status = AgentRunStatus.SUCCEEDED;
          run.completedAt = now;
          await manager.getRepository(AgentRun).save(run);
          await this.eventStore.appendInTransaction(
            manager,
            run,
            AgentEventType.RUN_COMPLETED,
            { runStatus: run.status },
            null,
          );
          return { status: 'COMPLETED', run, step: null };
        }
        return {
          status: 'BLOCKED',
          run,
          step: null,
          blockedReason: 'AGENT_STEP_DEPENDENCY_BLOCKED',
        };
      }
      if (next.executionTarget !== 'client') {
        return {
          status: 'BLOCKED',
          run,
          step: null,
          blockedReason: 'AGENT_CLIENT_ADAPTER_UNAVAILABLE',
        };
      }
      if (next.riskLevel === AgentRiskLevel.DESTRUCTIVE) {
        return {
          status: 'BLOCKED',
          run,
          step: null,
          blockedReason: 'AGENT_DESTRUCTIVE_EXECUTION_DISABLED',
        };
      }
      if (
        next.requiresConfirmation === 1 &&
        run.approvedPlanHash !== run.planHash
      ) {
        throw new ConflictException({
          code: 'AGENT_APPROVAL_REQUIRED',
          message: '工具调用尚未绑定有效审批',
        });
      }
      if (next.riskLevel === AgentRiskLevel.WRITE) {
        await this.snapshotService.ensureBeforeSnapshot(
          manager,
          input.userId,
          run,
          next,
        );
      }

      next.clientCallId = next.clientCallId ?? randomUUID();
      next.clientLeaseOwner = input.clientInstanceId;
      next.clientLeaseExpiresAt = this.createClientLeaseExpiry();
      next.startedAt = next.startedAt ?? now;
      next.status = AgentStepStatus.AWAITING_CLIENT;
      run.status = AgentRunStatus.EXECUTING;
      await stepRepository.save(next);
      await manager.getRepository(AgentRun).save(run);
      await this.eventStore.appendInTransaction(
        manager,
        run,
        AgentEventType.CLIENT_TOOL_REQUESTED,
        {
          toolName: next.toolName,
          clientCallId: next.clientCallId,
          stepStatus: next.status,
        },
        next.id,
      );
      return { status: 'DISPATCHED', run, step: next };
    });
  }

  /** 客户端以稳定 callId 回传结果；重复回传不会重复推进 Run。 */
  async completeClientStep(
    input: CompleteAgentClientStepInput,
  ): Promise<{ run: AgentRun; step: AgentStep }> {
    this.assertClientResultSize(input.resultJson);
    return this.dataSource.transaction(async (manager) => {
      const run = await this.lockOwnedRun(manager, input.userId, input.runId);
      const stepRepository = manager.getRepository(AgentStep);
      const userStopped = run.status === AgentRunStatus.PAUSED && run.errorCode === 'AGENT_USER_STOPPED';
      const step = await stepRepository
        .createQueryBuilder('step')
        .setLock('pessimistic_write')
        .where('step.runId = :runId', { runId: run.id })
        .andWhere('step.clientCallId = :clientCallId', {
          clientCallId: input.clientCallId,
        })
        .getOne();
      if (!step) throw new NotFoundException('Agent 客户端工具调用不存在');
      if (
        step.status === AgentStepStatus.SUCCEEDED ||
        step.status === AgentStepStatus.FAILED
      ) {
        return { run, step };
      }
      if (step.status !== AgentStepStatus.AWAITING_CLIENT) {
        throw new ConflictException('Agent 步骤当前状态不允许回传结果');
      }
      const completedAt = new Date();
      if (step.clientLeaseOwner !== input.clientInstanceId) {
        throw new ConflictException({
          code: 'AGENT_CLIENT_LEASE_LOST',
          message: '客户端工具租约已由其他编辑器实例接管',
        });
      }
      if (
        !step.clientLeaseExpiresAt ||
        step.clientLeaseExpiresAt <= completedAt
      ) {
        throw new ConflictException({
          code: 'AGENT_CLIENT_LEASE_EXPIRED',
          message: '客户端工具租约已过期，请重新读取 Run 状态',
        });
      }

      const committedRevision =
        input.success && step.riskLevel === AgentRiskLevel.WRITE
          ? await this.snapshotService.verifyClientWrite(
              manager,
              input.userId,
              run,
              step,
              input.resultJson,
            )
          : null;
      step.clientLeaseExpiresAt = null;
      step.completedAt = completedAt;
      if (input.success) {
        step.status = AgentStepStatus.SUCCEEDED;
        step.resultJson = input.resultJson ?? {};
        step.errorCode = null;
        step.errorMessage = null;
      } else {
        step.status = AgentStepStatus.FAILED;
        step.resultJson = null;
        step.errorCode = (input.errorCode || 'CLIENT_TOOL_FAILED').slice(0, 64);
        step.errorMessage = (input.errorMessage || '客户端工具执行失败').slice(
          0,
          2000,
        );
      }
      await stepRepository.save(step);

      if (committedRevision !== null) {
        run.baseRevision = String(committedRevision);
        await stepRepository
          .createQueryBuilder()
          .update(AgentStep)
          .set({ baseRevision: String(committedRevision) })
          .where('runId = :runId', { runId: run.id })
          .andWhere('status = :status', { status: AgentStepStatus.PENDING })
          .execute();
      }

      if (userStopped) {
        run.status = AgentRunStatus.PAUSED;
        run.completedAt = null;
      } else if (input.success) {
        const unfinished = await stepRepository.exists({
          where: {
            runId: run.id,
            status: In([
              AgentStepStatus.PENDING,
              AgentStepStatus.AWAITING_CONFIRMATION,
              AgentStepStatus.AWAITING_CLIENT,
              AgentStepStatus.RUNNING,
              AgentStepStatus.VERIFYING,
            ]),
          },
        });
        run.status = unfinished
          ? AgentRunStatus.READY
          : AgentRunStatus.SUCCEEDED;
        run.completedAt = unfinished ? null : completedAt;
      } else {
        run.status = AgentRunStatus.FAILED;
        run.errorCode = step.errorCode;
        run.errorMessage = step.errorMessage;
        run.completedAt = completedAt;
      }
      await manager.getRepository(AgentRun).save(run);
      await this.eventStore.appendInTransaction(
        manager,
        run,
        AgentEventType.CLIENT_TOOL_RESULT,
        {
          toolName: step.toolName,
          clientCallId: step.clientCallId ?? undefined,
          stepStatus: step.status,
          errorCode: step.errorCode ?? undefined,
        },
        step.id,
      );
      if (run.status === AgentRunStatus.SUCCEEDED) {
        await this.eventStore.appendInTransaction(
          manager,
          run,
          AgentEventType.RUN_COMPLETED,
          { runStatus: run.status },
          null,
        );
      } else if (run.status === AgentRunStatus.FAILED) {
        await this.eventStore.appendInTransaction(
          manager,
          run,
          AgentEventType.RUN_FAILED,
          {
            runStatus: run.status,
            errorCode: run.errorCode ?? undefined,
            message: run.errorMessage ?? undefined,
          },
          null,
        );
      }
      return { run, step };
    });
  }

  /** 记录规划失败；错误落库后用户仍可通过 Run API 查看和重试。 */
  async failPlanning(
    userId: string,
    runId: string,
    errorCode: string,
    errorMessage: string,
  ): Promise<AgentRun> {
    return this.dataSource.transaction(async (manager) => {
      const run = await this.lockOwnedRun(manager, userId, runId);
      if (
        run.status === AgentRunStatus.SUCCEEDED ||
        run.status === AgentRunStatus.FAILED ||
        run.status === AgentRunStatus.CANCELLED ||
        run.status === AgentRunStatus.PAUSED
      ) {
        return run;
      }

      run.status = AgentRunStatus.FAILED;
      run.errorCode = errorCode.slice(0, 64);
      run.errorMessage = errorMessage;
      run.completedAt = new Date();
      await manager.getRepository(AgentRun).save(run);
      await this.eventStore.appendInTransaction(
        manager,
        run,
        AgentEventType.RUN_FAILED,
        {
          runStatus: AgentRunStatus.FAILED,
          errorCode: run.errorCode,
          message: run.errorMessage,
        },
        null,
      );
      return run;
    });
  }

  private async createRunInTransaction(
    manager: EntityManager,
    input: CreateAgentRunInput,
    requestHash: string,
  ): Promise<CreateAgentRunResult> {
    const repository = manager.getRepository(AgentRun);
    if (input.conversationId) {
      const conversation = await manager.findOne(AgentConversation, {
        where: { id: input.conversationId, userId: input.userId }, lock: { mode: 'pessimistic_write' },
      });
      if (!conversation) throw new NotFoundException({ code: 'AGENT_CONVERSATION_GONE', message: 'Agent 会话不存在' });
      const root = input.contextJson?.industrial?.recovery?.root || input.clientRequestId;
      const stopped = conversation.metadataJson?.stoppedRecoveries as Record<string, boolean> | undefined;
      if (stopped?.[root]) throw new ConflictException('用户已停止自动修复');
      if (conversation.metadataJson?.archivedAt) throw new ConflictException({ code: 'AGENT_CONVERSATION_ARCHIVED', message: '会话已归档，请恢复后继续' });
    }
    const run = repository.create({
      id: randomUUID(),
      userId: input.userId,
      clientRequestId: input.clientRequestId,
      requestHash,
      inputText: input.inputText,
      scope: input.scope,
      projectId: input.projectId ?? null,
      conversationId: input.conversationId ?? null,
      pageUid: input.pageUid ?? null,
      baseRevision: input.baseRevision ?? null,
      contextJson: input.contextJson ?? null,
      planJson: null,
      planHash: null,
      approvedPlanHash: null,
      approvedAt: null,
      status: AgentRunStatus.CREATED,
      eventSeq: '0',
      resultSummary: null,
      errorCode: null,
      errorMessage: null,
      startedAt: null,
      completedAt: null,
    });
    await repository.save(run);
    await this.eventStore.appendInTransaction(
      manager,
      run,
      AgentEventType.RUN_CREATED,
      { runStatus: AgentRunStatus.CREATED },
      null,
    );
    return { run, created: true };
  }

  private hashPlan(plan: AgentPlanDefinition): string {
    return createHash('sha256').update(JSON.stringify(plan)).digest('hex');
  }

  private findRunnableStep(
    run: AgentRun,
    steps: AgentStep[],
  ): AgentStep | null {
    const planSteps = new Map(
      (run.planJson?.steps ?? []).map((definition) => [
        definition.key,
        definition,
      ]),
    );
    const statusByKey = new Map(
      steps.map((step) => [step.planStepKey, step.status]),
    );
    return (
      steps.find((step) => {
        if (step.status !== AgentStepStatus.PENDING) return false;
        const definition = planSteps.get(step.planStepKey);
        if (!definition) return false;
        return definition.dependsOn.every(
          (key) => statusByKey.get(key) === AgentStepStatus.SUCCEEDED,
        );
      }) ?? null
    );
  }

  private createClientLeaseExpiry(): Date {
    return new Date(Date.now() + 30_000);
  }

  private assertClientResultSize(result: Record<string, unknown> | undefined) {
    const bytes = Buffer.byteLength(JSON.stringify(result ?? {}), 'utf8');
    if (bytes > 32 * 1024) {
      throw new ConflictException({
        code: 'AGENT_CLIENT_RESULT_TOO_LARGE',
        message: '客户端工具结果不能超过 32KB',
      });
    }
  }

  private async lockOwnedRun(
    manager: EntityManager,
    userId: string,
    runId: string,
  ): Promise<AgentRun> {
    const run = await manager
      .getRepository(AgentRun)
      .createQueryBuilder('run')
      .setLock('pessimistic_write')
      .where('run.id = :runId', { runId })
      .andWhere('run.userId = :userId', { userId })
      .getOne();
    if (!run) {
      throw new NotFoundException('Agent Run 不存在');
    }
    return run;
  }

  /**
   * 幂等键是否已被使用。
   *
   * 供调用方在**创建 Run 之前**区分「新请求」与「重放」：重放不会产生新计划，
   * 因此不该被「目标版本是否仍最新」这类前置校验拦下（幂等哈希含 `baseRevision`，
   * 拦下来会让崩溃恢复路径无谓失败）。
   */
  async existsByClientRequest(
    userId: string,
    clientRequestId: string,
  ): Promise<boolean> {
    return Boolean(await this.findByClientRequest(userId, clientRequestId));
  }

  findByClientRequest(
    userId: string,
    clientRequestId: string,
  ): Promise<AgentRun | null> {
    return this.runRepository.findOne({ where: { userId, clientRequestId } });
  }

  private resolveExisting(
    run: AgentRun,
    requestHash: string,
  ): CreateAgentRunResult {
    if (run.requestHash !== requestHash) {
      throw new ConflictException('clientRequestId 已被其他请求使用');
    }
    this.assertRuntimePlan(run);
    return { run, created: false };
  }

  private assertRuntimePlan(
    run: AgentRun,
    steps: Array<{
      toolName: string;
      riskLevel: AgentRiskLevel;
      executionTarget: string;
      requiresConfirmation: boolean | number;
    }> = run.planJson?.steps ?? [],
  ) {
    if (run.contextJson?.runtimeOnly !== true) return;
    const validScope = [AgentRunScope.CHART, AgentRunScope.W3D].includes(run.scope);
    if (!validScope || !run.projectId || steps.some(step => {
      const tool = industrialToolCatalog.find(candidate => step.toolName === `${run.scope.toLowerCase()}.${candidate.name}`);
      return !tool || step.riskLevel !== tool.riskLevel || step.executionTarget !== tool.executionTarget ||
        (tool.requiresConfirmation && !step.requiresConfirmation);
    })) {
      throw new ConflictException('运行态计划包含未授权的工具或执行规则');
    }
  }
}
