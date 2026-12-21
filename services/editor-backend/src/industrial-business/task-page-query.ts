import { BadRequestException } from '@nestjs/common';
import { z } from 'zod';
import { parseInput } from './value';

const querySchema = z.object({
  after: z.string().max(512).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  view: z.enum(['current', 'history']).default('current'),
  origin: z.enum(['all', 'operations', 'business']).default('all'),
  status: z.enum(['all', 'pending', 'processing', 'review', 'completed']).default('all'),
  search: z.string().default(''),
  focusTaskId: z.string().uuid().optional(),
}).strict();
const cursorSchema = z.object({
  scope: z.string().length(64),
  version: z.number().int().nonnegative(),
  nowMs: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
  createdAt: z.string().datetime(),
  id: z.string().uuid(),
}).strict();

export type TaskPageCursor = z.infer<typeof cursorSchema>;

export function taskPageQuery(input: unknown) {
  return parseInput(querySchema, input);
}

export function encodeTaskPageCursor(cursor: TaskPageCursor) {
  return Buffer.from(JSON.stringify(cursor)).toString('base64url');
}

export function decodeTaskPageCursor(input: string) {
  try {
    return parseInput(cursorSchema, JSON.parse(Buffer.from(input, 'base64url').toString('utf8')));
  } catch {
    throw new BadRequestException('任务列表游标无效');
  }
}
