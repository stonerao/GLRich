import { BadRequestException } from '@nestjs/common';
import {
  biFilterSchema,
  biQueryResultSchema,
  mergeBIStatistics,
  type BIColumn,
  type BIQueryRequest,
} from '@w3d/contracts/schemas';
import { analysisIdentifier, numeric, scalar } from './columns';
import type { AnalysisSource } from './source';

type CalendarRequest = Extract<BIQueryRequest, { kind: 'calendar' }>;
const windowsTimeZones: Record<string, string> = {
  UTC: 'UTC',
  'Asia/Shanghai': 'China Standard Time',
  'Asia/Tokyo': 'Tokyo Standard Time',
  'Europe/London': 'GMT Standard Time',
  'America/New_York': 'Eastern Standard Time',
};

export function calendarDayExpression(
  source: AnalysisSource,
  field: BIColumn,
  timeZone: string,
) {
  const type = source.adapter.type;
  const name = analysisIdentifier(type, field.name);
  if (field.type === 'date' || field.type === 'datetime')
    return type === 'dm' ? `TRUNC(${name})` : `CAST(${name} AS DATE)`;
  if (field.type !== 'timestamp')
    throw new BadRequestException(
      '日历查询需要真实日期或时间字段，请在来源中明确时间类型',
    );
  // 带时区时间先转换为业务时区；墙上时间和纯日期保持来源日期语义。
  const zone = new Intl.DateTimeFormat('en', { timeZone }).resolvedOptions()
    .timeZone;
  const literal = (value: string) => `'${value.replace(/'/g, "''")}'`;
  if (type === 'mysql' || type === 'gbase')
    return zone === 'UTC'
      ? `CAST(${name} AS DATE)`
      : `CAST(CONVERT_TZ(${name}, '+00:00', ${literal(zone)}) AS DATE)`;
  if (type === 'mssql') {
    const windowsZone = windowsTimeZones[zone];
    if (!windowsZone)
      throw new BadRequestException(
        '当前 SQL Server 日历时区尚无明确映射，请使用时区配置中的具名选项',
      );
    return `CAST(${name} AT TIME ZONE ${literal(windowsZone)} AS DATE)`;
  }
  if (type === 'dm')
    return `TRUNC(CAST(${name} AT TIME ZONE ${literal(zone)} AS TIMESTAMP))`;
  return `CAST(${name} AT TIME ZONE ${literal(zone)} AS DATE)`;
}

export function calendarTimeZoneProbe(
  source: AnalysisSource,
  field: BIColumn,
  timeZone: string,
) {
  const zone = new Intl.DateTimeFormat('en', { timeZone }).resolvedOptions()
    .timeZone;
  if (
    field.type !== 'timestamp' ||
    !['mysql', 'gbase'].includes(source.adapter.type) ||
    zone === 'UTC'
  )
    return null;
  return `SELECT CONVERT_TZ('2000-01-01 12:00:00', '+00:00', '${zone.replace(/'/g, "''")}') AS __bi_zone`;
}

export function compileCalendarQuery(
  source: AnalysisSource,
  request: CalendarRequest,
  context: {
    from: string;
    params: unknown[];
    columns: BIColumn[];
    column: (name: string) => BIColumn;
    quote: (name: string) => string;
  },
) {
  const { from, params, columns, column, quote } = context;
  const field = column(request.timeField);
  const day = quote('__bi_day');
  const time = quote('__bi_time');
  const metric = request.aggregate === 'count' ? null : request.metric;
  if (
    request.aggregate !== 'count' &&
    (!metric || !['number', 'bigint'].includes(column(metric).type))
  )
    throw new BadRequestException('非计数日历统计需要真实数值字段');
  const value = metric ? quote('__bi_value') : null;
  const records = `SELECT ${quote(field.name)} AS ${time}, ${calendarDayExpression(source, field, request.timeZone)} AS ${day}${metric ? `, ${quote(metric)} AS ${value}` : ''} ${from}`;
  const statistics = `COUNT(*) AS ${quote('__bi_rows')}, ${value ? `COUNT(${value})` : 'COUNT(*)'} AS ${quote('__bi_valid')}, ${value ? `SUM(${value})` : 'COUNT(*)'} AS ${quote('__bi_sum')}, ${value ? `MIN(${value})` : 'COUNT(*)'} AS ${quote('__bi_min')}, ${value ? `MAX(${value})` : 'COUNT(*)'} AS ${quote('__bi_max')}`;
  const grouped = `SELECT ${day}, ${statistics}, COUNT(${time}) - COUNT(${day}) AS ${quote('__bi_invalid_time')}, MIN(${day}) OVER () AS ${quote('__bi_first_day')} FROM (${records}) ${quote('__bi_calendar_rows')} GROUP BY ${day}`;
  const year = (expression: string) =>
    ['mysql', 'gbase', 'mssql'].includes(source.adapter.type)
      ? `YEAR(${expression})`
      : `EXTRACT(YEAR FROM ${expression})`;
  return {
    sql: `SELECT * FROM (${grouped}) ${quote('__bi_calendar')} WHERE ${day} IS NULL OR ${year(day)} = ${request.year ?? year(quote('__bi_first_day'))} ORDER BY CASE WHEN ${day} IS NULL THEN 1 ELSE 0 END, ${day}`,
    params,
    columns,
    dimensions: [field.name],
  };
}

export function readCalendarResult(
  source: AnalysisSource,
  request: CalendarRequest,
  rows: Record<string, unknown>[],
) {
  if (rows.some((row) => numeric(row.__bi_invalid_time)! > 0))
    throw new BadRequestException(
      '来源时间无法转换为日历日期，请检查数据库时区数据和时间字段；未返回部分统计',
    );
  let undated = 0;
  const days = rows.flatMap((row) => {
    if (row.__bi_day === null) {
      undated += numeric(row.__bi_rows)!;
      return [];
    }
    const date = scalar(
      row.__bi_day,
      {
        name: request.timeField,
        label: '',
        type: 'date',
        primary: false,
        nullable: false,
      },
      source,
    );
    const filter = biFilterSchema.safeParse({
      field: request.timeField,
      operator: 'day',
      date,
    });
    if (!filter.success)
      throw new BadRequestException('来源包含无效日历日期，未返回部分统计');
    return [
      {
        date,
        statistics: {
          rows: numeric(row.__bi_rows)!,
          valid: numeric(row.__bi_valid)!,
          sum: numeric(row.__bi_sum, true),
          min: numeric(row.__bi_min, true),
          max: numeric(row.__bi_max, true),
        },
        filter: filter.data,
      },
    ];
  });
  const year =
    request.year ??
    (days.length
      ? Number(String(days[0].date).slice(0, 4))
      : Number(
          new Intl.DateTimeFormat('en', {
            timeZone: request.timeZone,
            year: 'numeric',
          }).format(new Date()),
        ));
  return biQueryResultSchema.parse({
    schemaVersion: 'glrich.bi-query/v1',
    kind: 'calendar',
    accessCode: request.accessCode,
    asOf: new Date().toISOString(),
    timeField: request.timeField,
    timeZone: request.timeZone,
    year,
    metric: request.aggregate === 'count' ? null : request.metric,
    aggregate: request.aggregate,
    days,
    total: mergeBIStatistics(days.map((day) => day.statistics)),
    undated,
  });
}
