import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { In } from 'typeorm';
import type { EntityManager } from 'typeorm';
import { IndustrialStoreService } from './store.service';
import { IndustrialFactsService } from './facts.service';
import { IndustrialHistoryService } from './history.service';
import { IndustrialSession } from './entities/session';
import type { IndustrialRuntimeSession } from './entities/session';
import { IndustrialTaskRecord } from './entities/task';
import { IndustrialBusinessEvent } from './entities/event';
import { businessToday, hashValue, record } from './value';
import { storedTaskInspection } from './task-inspection';
import { groupTaskEvents } from './task-records';
import { taskPermissions } from './task-permissions';
import { decodeTaskPageCursor, encodeTaskPageCursor, taskPageQuery } from './task-page-query';

type Candidate = Pick<IndustrialTaskRecord, 'id' | 'createdAt' | 'title' | 'owner' | 'entityId' | 'origin' | 'status'> & {
  recordTotal: number | string | null;
  latestTask: Record<string, unknown> | string | null;
};

function jsonValue<T>(input: T | string): T {
  return typeof input === 'string' ? JSON.parse(input) : input;
}

@Injectable()
export class IndustrialTaskPageService {
  constructor(
    private readonly store: IndustrialStoreService,
    private readonly facts: IndustrialFactsService,
    private readonly history: IndustrialHistoryService,
  ) {}

  private async session(manager: EntityManager, projectId: string, sessionId: string): Promise<IndustrialRuntimeSession> {
    const raw = await manager.getRepository(IndustrialSession).createQueryBuilder('session')
      .select('session.id', 'id').addSelect('session.businessProjectId', 'businessProjectId')
      .addSelect('session.userId', 'userId').addSelect('session.version', 'version')
      .addSelect('session.state', 'state').addSelect('session.createdAt', 'createdAt')
      .addSelect('session.updatedAt', 'updatedAt')
      .addSelect("JSON_EXTRACT(session.source, '$.businessRuntime')", 'businessRuntime')
      .where('session.id = :sessionId AND session.businessProjectId = :projectId', { sessionId, projectId })
      .getRawOne<Omit<IndustrialRuntimeSession, 'source' | 'state'> & {
        state: IndustrialRuntimeSession['state'] | string;
        businessRuntime: IndustrialRuntimeSession['source']['businessRuntime'] | string;
      }>();
    if (!raw) throw new NotFoundException('业务会话不存在');
    return {
      id: raw.id, businessProjectId: raw.businessProjectId, userId: raw.userId,
      version: Number(raw.version), state: jsonValue(raw.state),
      createdAt: raw.createdAt, updatedAt: raw.updatedAt,
      source: { businessRuntime: jsonValue(raw.businessRuntime) },
    };
  }

  private candidates(manager: EntityManager, session: IndustrialRuntimeSession, current: boolean, past: boolean) {
    // 窗口排序只携带 ID 和计数，完整 payload 只读取每个任务的最后一条，绝不读取 result。
    return manager.query<Candidate[]>(`
      WITH ranked AS (
        SELECT event.id, task.id AS taskId,
          ROW_NUMBER() OVER (PARTITION BY task.id ORDER BY event.sessionVersion DESC, event.id DESC) AS rowPosition,
          COUNT(*) OVER (PARTITION BY task.id) AS recordTotal
        FROM industrial_business_events event
        INNER JOIN industrial_tasks task
          ON task.id = JSON_UNQUOTE(JSON_EXTRACT(event.payload, '$.task.id'))
          AND BINARY JSON_UNQUOTE(JSON_EXTRACT(event.payload, '$.task.id')) = BINARY task.id
          AND task.businessProjectId = event.businessProjectId AND task.originSessionId = event.sessionId
        WHERE event.businessProjectId = ? AND event.sessionId = ?
          AND event.kind IN ('task.created', 'task.transitioned') AND event.sessionVersion <= ?
          ${current ? "AND (task.origin = 'operations' OR event.businessDate <= ?)" : ''}
      )
      SELECT task.id, task.createdAt, task.title, task.owner, task.entityId, task.origin, task.status,
        ranked.recordTotal, ${past ? "JSON_EXTRACT(latest.payload, '$.task')" : 'NULL'} AS latestTask
      FROM industrial_tasks task
      LEFT JOIN ranked ON ranked.taskId = task.id AND ranked.rowPosition = 1
      ${past ? 'LEFT JOIN industrial_business_events latest ON latest.id = ranked.id' : ''}
      WHERE task.businessProjectId = ? AND task.originSessionId = ?
    `, [session.businessProjectId, session.id, session.version,
      ...(current ? [session.state.businessDate] : []), session.businessProjectId, session.id]);
  }

  private createdFacts(manager: EntityManager, session: IndustrialRuntimeSession, ids: string[]) {
    return manager.getRepository(IndustrialBusinessEvent).createQueryBuilder('event')
      .select(['event.id', 'event.kind', 'event.businessProjectId', 'event.sessionId', 'event.payload'])
      .innerJoin(`(
        SELECT createdEvent.id,
          ROW_NUMBER() OVER (
            PARTITION BY BINARY JSON_UNQUOTE(JSON_EXTRACT(createdEvent.payload, '$.task.id'))
            ORDER BY createdEvent.sessionVersion ASC, createdEvent.id ASC
          ) AS rowPosition
        FROM industrial_business_events createdEvent
        WHERE createdEvent.businessProjectId = :projectId AND createdEvent.sessionId = :sessionId
          AND createdEvent.kind = 'task.created' AND createdEvent.sessionVersion <= :version
          AND BINARY JSON_UNQUOTE(JSON_EXTRACT(createdEvent.payload, '$.task.id')) IN (:...ids)
      )`, 'created', 'created.id = event.id AND created.rowPosition = 1')
      .setParameters({ projectId: session.businessProjectId, sessionId: session.id, version: session.version, ids })
      .getMany();
  }

  async page(projectId: string, sessionId: string, userId: string, input: unknown) {
    const query = taskPageQuery(input);
    return this.store.domain(() => this.store.database.transaction('REPEATABLE READ', async manager => {
      const access = await this.store.sources.authorizeRead(manager, projectId, userId);
      const session = await this.session(manager, projectId, sessionId);
      const current = query.view === 'current';
      if (current) this.store.assertSessionPolicy(session);
      const scope = hashValue([projectId, sessionId, userId, query.view, query.origin, query.status, query.search]);
      const cursor = query.after ? decodeTaskPageCursor(query.after) : undefined;
      if (cursor && cursor.scope !== scope) throw new BadRequestException('任务列表游标与当前查询不一致');
      if (cursor && cursor.version !== session.version) throw new ConflictException({
        code: 'INDUSTRIAL_TASK_PAGE_CONFLICT', message: '来源会话已更新，请刷新任务列表',
      });
      const nowMs = cursor?.nowMs ?? Date.now();
      const past = current && session.state.businessDate !== businessToday(nowMs, session.source.businessRuntime.businessTimeZone);
      const candidates = (await this.candidates(manager, session, current, past))
        .filter(task => !current || Number(task.recordTotal) > 0)
        .map(task => ({
          ...task,
          visible: past && task.origin === 'business' ? record(jsonValue(task.latestTask)) : {},
        }));
      const search = query.search.toLowerCase();
      const matches = candidates.filter(task => {
        const visible = { ...task, ...task.visible };
        return (query.origin === 'all' || visible.origin === query.origin)
          && (query.status === 'all' || visible.status === query.status)
          && `${visible.title} ${visible.owner} ${visible.entityId}`.toLowerCase().includes(search);
      }).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || (a.id > b.id ? -1 : a.id < b.id ? 1 : 0));
      const afterTime = cursor ? Date.parse(cursor.createdAt) : 0;
      const remaining = cursor ? matches.filter(task => task.createdAt.getTime() < afterTime
        || (task.createdAt.getTime() === afterTime && task.id < cursor.id)) : matches;
      const selected = remaining.slice(0, query.limit);
      const focus = query.focusTaskId ? candidates.find(task => task.id === query.focusTaskId) : undefined;
      const ids = [...new Set([...selected.map(task => task.id), ...(focus ? [focus.id] : [])])];
      const stored = ids.length ? await manager.getRepository(IndustrialTaskRecord).findBy({
        businessProjectId: projectId, originSessionId: sessionId, id: In(ids),
      }) : [];
      const created = ids.length ? groupTaskEvents(await this.createdFacts(manager, session, ids)) : new Map<string, IndustrialBusinessEvent[]>();
      const storedById = new Map(stored.map(task => [task.id, task]));
      const canWrite = access.canEdit && session.userId === userId;
      const row = (candidate: (typeof candidates)[number]) => {
        const task = storedById.get(candidate.id)!;
        const visible = { ...task, ...candidate.visible } as IndustrialTaskRecord;
        return {
          ...visible, ...storedTaskInspection(task, created.get(task.id) || []),
          ...(current ? { processId: this.facts.taskProcessId(session, visible) } : {}),
          records: [], recordTotal: Number(candidate.recordTotal || 0), recordsPaged: true,
          ...(current ? taskPermissions(this.facts, session, visible, nowMs, canWrite)
            : { availableActions: [], readonlyReason: '正在只读查看来源会话，请显式恢复后处理' }),
        };
      };
      let historySession: ReturnType<IndustrialHistoryService['summary']> | undefined;
      if (!current) {
        historySession = this.history.summary(session, userId, access.canEdit);
        try { this.facts.profile(session); } catch { historySession.canResume = false; historySession.readonlyReason = '会话固定的配置版本不可用'; }
      }
      const last = selected.at(-1), hasMore = remaining.length > query.limit;
      return {
        tasks: selected.map(row), focusedTask: focus ? row(focus) : null,
        total: matches.length, hasMore,
        nextAfter: hasMore && last ? encodeTaskPageCursor({ scope, version: session.version, nowMs, createdAt: last.createdAt.toISOString(), id: last.id }) : null,
        snapshotVersion: session.version, businessDate: session.state.businessDate, serverNowMs: nowMs,
        ...(historySession ? { historySession } : {}),
      };
    }));
  }
}
