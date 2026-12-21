import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { z } from 'zod';
import { INDUSTRIAL_POLICY_VERSION } from '@w3d/industrial';
import { IndustrialStoreService } from './store.service';
import { IndustrialFactsService } from './facts.service';
import { IndustrialSession } from './entities/session';
import { IndustrialTaskRecord } from './entities/task';
import { IndustrialBusinessEvent } from './entities/event';
import { storedTaskInspection } from './task-inspection';
import { businessToday, hashValue, parseInput, record } from './value';
import { decodeTaskRecordCursor, encodeTaskRecordCursor, taskRecordPreview, taskRecordQuery, taskRecordView } from './task-records';

const resumeSchema = z.object({ taskId: z.string().uuid().optional() }).strict();

@Injectable()
export class IndustrialHistoryService {
  constructor(
    private readonly store: IndustrialStoreService,
    private readonly facts: IndustrialFactsService,
  ) {}

  summary(session: Pick<IndustrialSession, 'id' | 'userId' | 'version' | 'state' | 'createdAt' | 'updatedAt'>, userId: string, canWrite: boolean) {
    const isOwn = session.userId === userId;
    const supported = session.state.policyVersion === INDUSTRIAL_POLICY_VERSION;
    return {
      id: session.id,
      version: session.version,
      isOwn,
      createdAt: session.createdAt.toISOString(),
      updatedAt: session.updatedAt.toISOString(),
      businessDate: session.state.businessDate,
      operationsScenario: session.state.operationsScenario,
      businessScenario: session.state.businessScenario,
      generation: session.state.generation,
      configVersion: session.state.configVersion,
      policyVersion: session.state.policyVersion,
      canResume: isOwn && canWrite && supported,
      readonlyReason: !isOwn ? '其他用户的会话仅供查看' : !canWrite ? '当前账号没有正式业务写权限' : !supported ? '会话固定的规则版本不可用' : '',
    };
  }

  async list(projectId: string, userId: string) {
    const manager = this.store.database.manager;
    const project = await this.store.sources.authorize(manager, projectId, userId, false);
    const permission = await this.store.sources.permission(project, userId, manager);
    const canWrite = !project.config?.templateSource && ['OWNER', 'EDIT'].includes(permission || '');
    const sessions = await manager.getRepository(IndustrialSession).find({
      where: { businessProjectId: projectId },
      select: { id: true, userId: true, version: true, state: true, createdAt: true, updatedAt: true },
      order: { updatedAt: 'DESC', id: 'DESC' },
    });
    return { businessProjectId: projectId, sessions: sessions.map(session => this.summary(session, userId, canWrite)) };
  }

  async read(projectId: string, sessionId: string, userId: string, recordLimit?: number) {
    return this.store.database.transaction(async manager => {
      const project = await this.store.sources.authorize(manager, projectId, userId, false);
      const session = await manager.getRepository(IndustrialSession).findOne({ where: { id: sessionId, businessProjectId: projectId } });
      if (!session) throw new NotFoundException('历史业务会话不存在');
      const permission = await this.store.sources.permission(project, userId, manager);
      const summary = this.summary(session, userId, !project.config?.templateSource && ['OWNER', 'EDIT'].includes(permission || ''));
      try { this.facts.profile(session); } catch { summary.canResume = false; summary.readonlyReason = '会话固定的配置版本不可用'; }
      const events = await manager.getRepository(IndustrialBusinessEvent).find({ where: { businessProjectId: projectId, sessionId }, order: { sessionVersion: 'ASC' } });
      const tasks = await manager.getRepository(IndustrialTaskRecord).find({ where: { businessProjectId: projectId, originSessionId: sessionId }, order: { createdAt: 'DESC' } });
      const alarms = new Map<string, Record<string, unknown>>();
      const taskEvents = new Map<string, IndustrialBusinessEvent[]>();
      const observations: Record<string, unknown>[] = [];
      for (const event of events) {
        if (event.kind === 'observation.created') observations.push(record(event.payload.observation));
        if (event.kind === 'task.created' || event.kind === 'task.transitioned') {
          const taskId = record(event.payload.task).id;
          if (typeof taskId === 'string') {
            const records = taskEvents.get(taskId) || [];
            records.push(event);
            taskEvents.set(taskId, records);
          }
        }
        if (event.kind !== 'alarm.action') continue;
        const alarm = record(event.payload.alarm);
        if (typeof alarm.id === 'string') alarms.set(alarm.id, { ...alarm, availableActions: [], actionReasons: {} });
      }
      // 只展示该来源会话的持久化事实，不用调用者当前会话重新计算历史。
      return {
        session: summary,
        persistedOnly: true,
        tasks: tasks.map(task => ({
          ...task,
          ...storedTaskInspection(task, taskEvents.get(task.id) || []),
          availableActions: [],
          readonlyReason: '正在只读查看来源会话，请显式恢复后处理',
          ...taskRecordPreview(taskEvents.get(task.id) || [], recordLimit, true),
        })),
        alarms: [...alarms.values()],
        observations: observations.reverse(),
        entities: [],
        cameras: [],
      };
    });
  }

  async taskRecords(projectId: string, sessionId: string, taskId: string, userId: string, input: unknown) {
    const query = taskRecordQuery(input);
    return this.store.database.transaction('REPEATABLE READ', async manager => {
      await this.store.sources.authorizeRead(manager, projectId, userId);
      const session = await manager.getRepository(IndustrialSession).createQueryBuilder('session')
        .select(['session.version AS version'])
        .addSelect("JSON_UNQUOTE(JSON_EXTRACT(session.state, '$.businessDate'))", 'businessDate')
        .addSelect("JSON_UNQUOTE(JSON_EXTRACT(session.source, '$.businessRuntime.businessTimeZone'))", 'timeZone')
        .where('session.id = :sessionId AND session.businessProjectId = :projectId', { sessionId, projectId })
        .getRawOne<{ version: number; businessDate: string; timeZone: string }>();
      if (!session) throw new NotFoundException('历史业务会话不存在');
      const task = await manager.getRepository(IndustrialTaskRecord).findOne({ where: { id: taskId, businessProjectId: projectId, originSessionId: sessionId } });
      if (!task) throw new NotFoundException('任务不属于所选来源会话');
      const scope = hashValue([projectId, sessionId, task.id, userId, query.view]);
      // 后续页沿用首次会话版本和业务日期，不混入新追加记录或回放日期变更。
      const cursor = query.before ? decodeTaskRecordCursor(query.before) : undefined;
      if (cursor && (cursor.scope !== scope || cursor.through > session.version || cursor.taskVersion > task.version)) throw new BadRequestException('任务记录游标与当前查询不一致');
      const through = cursor?.through ?? session.version;
      const businessDate = cursor?.businessDate ?? session.businessDate;
      const base = manager.getRepository(IndustrialBusinessEvent).createQueryBuilder('event')
        .where('event.businessProjectId = :projectId AND event.sessionId = :sessionId', { projectId, sessionId })
        .andWhere('event.kind IN (:...kinds)', { kinds: ['task.created', 'task.transitioned'] })
        .andWhere("BINARY JSON_UNQUOTE(JSON_EXTRACT(event.payload, '$.task.id')) = BINARY :taskId", { taskId: task.id })
        .andWhere('event.sessionVersion <= :through', { through });
      if (query.view === 'current' && task.origin === 'business') base.andWhere('event.businessDate <= :businessDate', { businessDate });
      let taskVersion = cursor?.taskVersion ?? task.version;
      if (!cursor && query.view === 'current' && task.origin === 'business' && businessDate !== businessToday(Date.now(), session.timeZone)) {
        const latest = await base.clone().select(['event.payload']).orderBy('event.sessionVersion', 'DESC').addOrderBy('event.id', 'DESC').take(1).getOne();
        taskVersion = Number(record(latest?.payload.task).version ?? task.version);
      }
      if (query.taskVersion !== undefined && query.taskVersion !== taskVersion) throw new ConflictException({ code: 'INDUSTRIAL_TASK_RECORD_VERSION_CONFLICT', message: '任务已更新，请刷新任务后重新读取记录' });
      const total = await base.clone().getCount();
      if (cursor) base.andWhere('(event.sessionVersion < :version OR (event.sessionVersion = :version AND event.id < :id))', cursor);
      const events = await base.select(['event.id', 'event.createdAt', 'event.userId', 'event.sessionVersion', 'event.payload'])
        .orderBy('event.sessionVersion', 'DESC').addOrderBy('event.id', 'DESC').take(query.limit + 1).getMany();
      const hasMore = events.length > query.limit;
      const page = events.slice(0, query.limit);
      const oldest = page.at(-1);
      return {
        items: [...page].reverse().map(event => taskRecordView(event, query.view === 'history')),
        total,
        hasMore,
        nextBefore: hasMore && oldest ? encodeTaskRecordCursor({ version: oldest.sessionVersion, id: oldest.id, through, taskVersion, businessDate, scope }) : null,
        snapshotVersion: through,
        taskVersion,
        businessDate,
      };
    });
  }

  async resume(projectId: string, sessionId: string, userId: string, input: unknown) {
    const request = parseInput(resumeSchema, input ?? {});
    return this.store.domain(() => this.store.database.transaction(async manager => {
      const session = await this.store.session(manager, projectId, sessionId, userId, true);
      const project = await this.store.sources.authorize(manager, projectId, userId, true, true);
      if (project.config?.templateSource) throw new ForbiddenException('模板来源不开放正式会话恢复');
      this.facts.profile(session);
      await this.store.sources.authorizeRetained(manager, project, userId, session.source);
      if (hashValue(session.source.businessRuntime) !== session.state.configVersion) throw new ForbiddenException('会话固定的配置指纹不可用');
      let task: IndustrialTaskRecord | null = null;
      if (request.taskId) {
        task = await manager.getRepository(IndustrialTaskRecord).findOne({ where: { id: request.taskId, businessProjectId: projectId, originSessionId: sessionId } });
        if (!task) throw new NotFoundException('任务不属于所选来源会话');
      }
      const source = session.source;
      return {
        session: this.store.response(session),
        serverNowMs: Date.now(),
        sourceView: {
          projectData: source.scene,
          projectSource: {
            projectId: source.sourceSceneProjectId,
            projectName: String(source.scene.name || '会话固定来源'),
            kind: source.sourceReleaseId ? 'published' : 'draft',
            revision: source.sourceReleaseId || `${source.sourceRevision}:session-${session.id}`,
            releaseId: source.sourceReleaseId || '',
            versionName: '会话保留的固定场景',
            syncedAt: session.createdAt.toISOString(),
          },
          businessReleaseId: source.businessReleaseId || null,
          sceneHash: source.sceneHash,
        },
        ...(task ? { taskContext: { origin: task.origin, scenario: task.scenario, businessDate: task.businessDate } } : {}),
      };
    }));
  }
}
