import { BadRequestException } from '@nestjs/common';
import { z } from 'zod';
import type { IndustrialBusinessEvent } from './entities/event';
import { parseInput, record } from './value';

const recordLimitSchema = z.coerce.number().int().min(0).max(200);
const pageQuerySchema = z.object({
  before: z.string().max(512).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(200),
  view: z.enum(['current', 'history']).default('current'),
  taskVersion: z.coerce.number().int().positive().optional(),
}).strict();
const cursorSchema = z.object({
  version: z.number().int().nonnegative(),
  id: z.string().uuid(),
  through: z.number().int().nonnegative(),
  taskVersion: z.number().int().positive(),
  businessDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  scope: z.string().length(64),
}).strict().refine((cursor) => cursor.version <= cursor.through);

export type TaskRecordCursor = z.infer<typeof cursorSchema>;

export function taskRecordLimit(input: unknown) {
  return input === undefined ? undefined : parseInput(recordLimitSchema, input);
}

export function taskRecordQuery(input: unknown) {
  return parseInput(pageQuerySchema, input);
}

export function decodeTaskRecordCursor(input: string) {
  try {
    return parseInput(cursorSchema, JSON.parse(Buffer.from(input, 'base64url').toString('utf8')));
  } catch {
    throw new BadRequestException('任务记录游标无效');
  }
}

export function encodeTaskRecordCursor(cursor: TaskRecordCursor) {
  return Buffer.from(JSON.stringify(cursor)).toString('base64url');
}

export function taskRecordView(
  event: Pick<IndustrialBusinessEvent, 'id' | 'createdAt' | 'userId' | 'payload'>,
  history: boolean,
) {
  const task = record(event.payload.task);
  return {
    id: event.id,
    time: event.createdAt.toISOString(),
    userId: event.userId,
    action: history ? event.payload.action || 'create' : event.payload.action ?? 'create',
    status: task.status,
    note: history ? event.payload.note || task.note : task.note,
  };
}

export function taskRecordPreview(
  events: IndustrialBusinessEvent[],
  limit: number | undefined,
  history: boolean,
) {
  const visible = limit === undefined ? events : limit === 0 ? [] : events.slice(-limit);
  return {
    records: visible.map((event) => taskRecordView(event, history)),
    ...(limit !== undefined ? { recordTotal: events.length, recordsPaged: true } : {}),
  };
}

export function groupTaskEvents(events: IndustrialBusinessEvent[]) {
  const grouped = new Map<string, IndustrialBusinessEvent[]>();
  for (const event of events) {
    if (event.kind !== 'task.created' && event.kind !== 'task.transitioned') continue;
    const id = record(event.payload.task).id;
    if (typeof id !== 'string') continue;
    const group = grouped.get(id) || [];
    group.push(event);
    grouped.set(id, group);
  }
  return grouped;
}
