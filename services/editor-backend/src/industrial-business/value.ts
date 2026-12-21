import { BadRequestException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import type { ZodType } from 'zod';
import { businessDateAt, businessTimestampMs } from '@w3d/industrial';

export function parseInput<T>(schema: ZodType<T>, input: unknown): T {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    throw new BadRequestException({
      code: 'INDUSTRIAL_INPUT_INVALID',
      message: parsed.error.issues.map(
        (issue) => `${issue.path.join('.')}: ${issue.message}`,
      ),
    });
  }
  return parsed.data;
}

export function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([key, item]) => [key, canonical(item)]),
    );
  }
  return value;
}

export function hashValue(value: unknown): string {
  return createHash('sha256')
    .update(JSON.stringify(canonical(value)))
    .digest('hex');
}

export function businessToday(nowMs: number, timeZone: string): string {
  try {
    return businessDateAt(nowMs, timeZone);
  } catch {
    throw new BadRequestException({
      code: 'BUSINESS_TIME_ZONE_INVALID',
      message: '业务时区无效',
    });
  }
}

export function assertBusinessDate(date: string, today: string): void {
  const timestamp = Date.parse(`${date}T00:00:00Z`);
  if (
    !Number.isFinite(timestamp) ||
    date > today ||
    new Date(timestamp).toISOString().slice(0, 10) !== date
  ) {
    throw new BadRequestException({
      code: 'BUSINESS_DATE_INVALID',
      message: '业务日期必须为有效日期且不能晚于当日',
    });
  }
}

export function dueDate(value: string, timeZone: string, nowMs: number): Date {
  let timestamp = NaN;
  const matched =
    /^(\d{4}-\d{2}-\d{2})[T ]([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d)(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})?$/.exec(
      value,
    );
  try {
    if (
      matched &&
      new Date(`${matched[1]}T00:00:00Z`).toISOString().slice(0, 10) ===
        matched[1]
    )
      timestamp = businessTimestampMs(value, timeZone);
  } catch {
    timestamp = NaN;
  }
  if (!Number.isFinite(timestamp) || timestamp <= nowMs) {
    throw new BadRequestException({
      code: 'TASK_DUE_DATE_INVALID',
      message: '任务期限必须为有效的将来时间',
    });
  }
  return new Date(timestamp);
}
