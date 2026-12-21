import { BadRequestException } from '@nestjs/common';
import {
  biQueryResultSchema,
  mergeBIStatistics,
  type BIColumn,
  type BIQueryRequest,
  type BIQueryResult,
  type BIStatistics,
} from '@w3d/contracts/schemas';
import type { AnalysisSource } from './source';
import { analysisColumns, analysisIdentifier, numeric, wallTime, scalar } from './columns';
import { compileValuesQuery, readValuesResult } from './values';
import {
  compileBinFilter,
  compileHistogramQuery,
  readHistogramResult,
} from './histogram';
import {
  compileBoxPlotQuery,
  compileNumericFilter,
  readBoxPlotResult,
} from './boxplot';
import {
  calendarDayExpression,
  calendarTimeZoneProbe,
  compileCalendarQuery,
  readCalendarResult,
} from './calendar';

export function compileAnalysisQuery(
  source: AnalysisSource,
  request: BIQueryRequest,
) {
  try {
    new Intl.DateTimeFormat('en', { timeZone: request.timeZone });
  } catch {
    throw new BadRequestException('分析时区无效');
  }
  const columns = analysisColumns(source),
    map = new Map(columns.map((column) => [column.name, column]));
  const column = (name: string) => {
    const result = map.get(name);
    if (!result)
      throw new BadRequestException(`分析字段「${name}」不在接入输出中`);
    return result;
  };
  const quote = (name: string) => analysisIdentifier(source.adapter.type, name);
  const params = [...source.params],
    conditions: string[] = [];
  const normalizeValue = (value: unknown, field: BIColumn) => {
    let normalized = value;
    if (value !== null) {
      if (field.type === 'number' && typeof value !== 'number')
        throw new BadRequestException(`筛选字段「${field.name}」需要数值引用`);
      if (
        field.type === 'bigint' &&
        (typeof value !== 'string' || !/^-?\d+$/.test(value))
      )
        throw new BadRequestException('大整数标识需使用原始文本');
      if (field.type === 'string' && typeof value !== 'string')
        throw new BadRequestException(`筛选字段「${field.name}」需要文本引用`);
      if (field.type === 'boolean' && typeof value !== 'boolean')
        throw new BadRequestException('布尔筛选类型不符');
      if (
        ['date', 'datetime', 'timestamp'].includes(field.type) &&
        !['string', 'number'].includes(typeof value)
      )
        throw new BadRequestException('时间筛选需要来源时间文本或毫秒时间戳');
      if (
        ['date', 'datetime', 'timestamp'].includes(field.type) &&
        typeof value === 'number'
      )
        normalized =
          field.type === 'timestamp'
            ? new Date(value).toISOString()
            : wallTime(
                new Date(value),
                request.timeZone,
                field.type === 'date',
              );
      if (
        field.type === 'timestamp' &&
        typeof normalized === 'string' &&
        ['mysql', 'gbase'].includes(source.adapter.type)
      )
        normalized = /Z$/.test(normalized)
          ? normalized.replace('T', ' ').replace(/Z$/, '')
          : new Date(normalized)
              .toISOString()
              .replace('T', ' ')
              .replace('Z', '');
    }
    return normalized;
  };
  const bind = (value: unknown, field: BIColumn) => {
    params.push(normalizeValue(value, field));
    return source.adapter.createPlaceholder(params.length);
  };
  const compactValues =
    source.adapter.type === 'mssql' &&
    source.params.length +
      request.filters.reduce(
        (count, filter) =>
          count + (filter.operator === 'values' ? filter.values.length : 2),
        0,
      ) >
      2000;
  for (const filter of request.filters) {
    const field = column(filter.field),
      name = quote(field.name);
    if (field.type === 'unsupported')
      throw new BadRequestException('当前字段类型不支持分析筛选');
    if (filter.operator === 'day') {
      conditions.push(
        `${calendarDayExpression(source, field, request.timeZone)} = ${bind(filter.date, { ...field, type: 'date' })}`,
      );
    } else if (filter.operator === 'bin') {
      conditions.push(compileBinFilter(source, field, name, filter, params));
    } else if (
      filter.operator === 'numericRange' ||
      filter.operator === 'outside'
    ) {
      conditions.push(compileNumericFilter(field, name, filter));
    } else if (filter.operator === 'overlap') {
      const end = column(filter.endField);
      if (
        ![field, end].every((item) =>
          ['date', 'datetime', 'timestamp'].includes(item.type),
        ) ||
        filter.values[0] > filter.values[1]
      )
        throw new BadRequestException(
          '区间筛选需要可信开始／结束时间及有效范围',
        );
      const milliseconds =
        filter.values[0] !== filter.values[1] &&
        ['datetime', 'timestamp'].includes(field.type);
      conditions.push(
        `${quote(end.name)} >= ${name} AND ${name} ${milliseconds ? '<' : '<='} ${bind(filter.values[1] + (milliseconds ? 1 : 0), field)} AND ${quote(end.name)} > ${bind(filter.values[0], end)}`,
      );
    } else if (filter.operator === 'range') {
      if (filter.values.some((value) => value === null))
        throw new BadRequestException('范围筛选不能使用 null');
      if (
        ['datetime', 'timestamp'].includes(field.type) &&
        typeof filter.values[1] === 'number'
      )
        conditions.push(
          `${name} >= ${bind(filter.values[0], field)} AND ${name} < ${bind(filter.values[1] + 1, field)}`,
        );
      else
        conditions.push(
          `${name} BETWEEN ${bind(filter.values[0], field)} AND ${bind(filter.values[1], field)}`,
        );
    } else if (filter.operator === 'before') {
      if (
        !['date', 'datetime', 'timestamp'].includes(field.type) ||
        filter.value === null
      )
        throw new BadRequestException('截至筛选需要真实时间字段及有效游标');
      const milliseconds =
        ['datetime', 'timestamp'].includes(field.type) &&
        typeof filter.value === 'number';
      conditions.push(
        `${name} ${milliseconds ? '<' : '<='} ${bind(milliseconds ? (filter.value as number) + 1 : filter.value, field)}`,
      );
    } else {
      const values = filter.values.filter((value) => value !== null),
        parts: string[] = [];
      if (values.length && compactValues) {
        const normalized = values.map((value) => normalizeValue(value, field));
        params.push(
          JSON.stringify(
            normalized.map((value) =>
              typeof value === 'boolean' ? Number(value) : value,
            ),
          ),
        );
        const placeholder = source.adapter.createPlaceholder(params.length);
        // 大集合只占一个 SQL Server 参数；WITH 保留超过 4000 字符的原值。
        parts.push(
          `${name} IN (SELECT ${quote('value')} FROM OPENJSON(${placeholder}) WITH (${quote('value')} nvarchar(max) '$'))`,
        );
      } else {
        for (let index = 0; index < values.length; index += 1000) {
          parts.push(
            `${name} IN (${values
              .slice(index, index + 1000)
              .map((value) => bind(value, field))
              .join(', ')})`,
          );
        }
      }
      if (filter.values.includes(null)) parts.push(`${name} IS NULL`);
      conditions.push(parts.length ? `(${parts.join(' OR ')})` : '1 = 0');
    }
  }
  const from = `FROM (${source.sql}) ${quote('__bi_source')}${conditions.length ? ` WHERE ${conditions.join(' AND ')}` : ''}`;
  if (request.kind === 'calendar')
    return compileCalendarQuery(source, request, {
      from, columns, params, quote, column,
    });
  if (request.kind === 'boxplot')
    return compileBoxPlotQuery(request, {
      from,
      columns,
      params,
      quote,
      column,
    });
  if (request.kind === 'histogram')
    return compileHistogramQuery(request, {
      from,
      columns,
      params,
      quote,
      column,
    });
  if (request.kind === 'values')
    return compileValuesQuery(source, request, {
      from,
      columns,
      params,
      quote,
      column,
      bind,
    });
  if (request.kind === 'aggregate') {
    const dimensions = [
      ...request.dimensions,
      ...(request.column ? [request.column] : []),
    ];
    if (new Set(dimensions).size !== dimensions.length)
      throw new BadRequestException('分析维度与列维度不得重复');
    dimensions.forEach((name) => {
      if (column(name).type === 'unsupported')
        throw new BadRequestException('当前字段类型不能作为分析维度');
    });
    if (
      request.aggregate !== 'count' &&
      (!request.metric ||
        !['number', 'bigint'].includes(column(request.metric).type))
    )
      throw new BadRequestException('非计数统计需要真实数值字段');
    const sourceMetric =
      request.aggregate === 'count' ? null : quote(request.metric!);
    const keys = dimensions.map((_, index) => quote(`__bi_d${index}`));
    const metric =
      sourceMetric && (dimensions.length ? quote('__bi_value') : sourceMetric);
    // 每个维度先取同一数据库分区的代表值，避免大小写不敏感分组被前端再次拆开。
    const canonical = dimensions.map(
      (name, index) =>
        `FIRST_VALUE(${quote(name)}) OVER (PARTITION BY ${quote(name)} ORDER BY ${quote(name)}) AS ${keys[index]}`,
    );
    const aggregateFrom = dimensions.length
      ? `FROM (SELECT ${[...canonical, ...(sourceMetric ? [`${sourceMetric} AS ${quote('__bi_value')}`] : [])].join(', ')} ${from}) ${quote('__bi_canonical')}`
      : from;
    const statistics = `COUNT(*) AS ${quote('__bi_rows')}, ${metric ? `COUNT(${metric})` : 'COUNT(*)'} AS ${quote('__bi_valid')}, ${metric ? `SUM(${metric})` : 'COUNT(*)'} AS ${quote('__bi_sum')}, ${metric ? `MIN(${metric})` : 'COUNT(*)'} AS ${quote('__bi_min')}, ${metric ? `MAX(${metric})` : 'COUNT(*)'} AS ${quote('__bi_max')}`;
    const grouped = `SELECT ${[...keys, statistics].join(', ')}${dimensions.length ? `, ROW_NUMBER() OVER (ORDER BY ${keys.join(', ')}) AS ${quote('__bi_rank')}` : ''} ${aggregateFrom}${dimensions.length ? ` GROUP BY ${keys.join(', ')}` : ''}`;
    const sql = dimensions.length
      ? `SELECT * FROM (${grouped}) ${quote('__bi_groups')} WHERE ${quote('__bi_rank')} <= 4097 ORDER BY ${quote('__bi_rank')}`
      : grouped;
    return { sql, params, columns, dimensions };
  }
  const fields = [...new Set([...request.fields, request.rowKey])];
  fields.forEach((name) => {
    if (column(name).type === 'unsupported')
      throw new BadRequestException('当前字段类型不支持分析明细');
  });
  const order = request.orderBy.map((item) => {
    if (column(item.field).type === 'unsupported')
      throw new BadRequestException('当前字段类型不支持明细排序');
    const name = quote(item.field);
    return `CASE WHEN ${name} IS NULL THEN 1 ELSE 0 END, ${name} ${item.direction.toUpperCase()}`;
  });
  if (!request.orderBy.some((item) => item.field === request.rowKey))
    order.push(`${quote(request.rowKey)} ASC`);
  const inner = `SELECT ${fields.map((name, index) => `${quote(name)} AS ${quote(`__bi_f${index}`)}`).join(', ')}, COUNT(*) OVER () AS ${quote('__bi_total')}, COUNT(*) OVER (PARTITION BY ${quote(request.rowKey)}) AS ${quote('__bi_duplicates')}, ROW_NUMBER() OVER (ORDER BY ${order.join(', ')}) AS ${quote('__bi_rank')} ${from}`;
  const invalid = `CASE WHEN ${quote('__bi_f' + fields.indexOf(request.rowKey))} IS NULL OR ${quote('__bi_duplicates')} <> 1 THEN 1 ELSE 0 END`;
  // 唯一键属于完整查询范围，不能只检查当前页里碰巧出现的记录。
  const checked = `SELECT *, MAX(${invalid}) OVER () AS ${quote('__bi_invalid_key')} FROM (${inner}) ${quote('__bi_checked')}`;
  const offset = (request.page - 1) * request.pageSize;
  return {
    sql: `SELECT * FROM (${checked}) ${quote('__bi_page')} WHERE ${quote('__bi_rank')} > ${offset} AND ${quote('__bi_rank')} <= ${offset + request.pageSize} ORDER BY ${quote('__bi_rank')}`,
    params,
    columns,
    dimensions: fields,
    countSql: `SELECT COUNT(*) AS ${quote('__bi_total')}, COALESCE(MAX(${invalid}), 0) AS ${quote('__bi_invalid_key')} FROM (${inner}) ${quote('__bi_count')}`,
  };
}

export async function executeAnalysisQuery(
  source: AnalysisSource,
  request: BIQueryRequest,
): Promise<BIQueryResult> {
  const compiled = compileAnalysisQuery(source, request);
  if (source.adapter.type === 'mssql' && compiled.params.length > 2100)
    throw new BadRequestException('当前查询参数超过 SQL Server 支持的范围，请收窄接入参数或筛选条件');
  const map = new Map(compiled.columns.map((column) => [column.name, column]));
  const calendarFields = [
    ...request.filters.filter(filter => filter.operator === 'day').map(filter => filter.field),
    ...(request.kind === 'calendar' ? [request.timeField] : []),
  ];
  const probes = new Set(
    calendarFields.map(name => calendarTimeZoneProbe(source, map.get(name)!, request.timeZone))
      .filter((sql): sql is string => !!sql),
  );
  for (const sql of probes) {
    const result = await source.query(sql, []);
    if (!result[0]?.__bi_zone)
      throw new BadRequestException('数据库缺少所选时区数据，无法执行日历统计或日期筛选；未返回部分结果');
  }
  const rows = await source.query(compiled.sql, compiled.params),
    asOf = new Date().toISOString();
  if (request.kind === 'calendar') return readCalendarResult(source, request, rows);
  if (request.kind === 'boxplot')
    return readBoxPlotResult(source, request, compiled.columns, rows);
  if (request.kind === 'histogram') return readHistogramResult(request, rows);
  if (request.kind === 'values')
    return readValuesResult(source, request, compiled, rows);
  if (request.kind === 'aggregate') {
    if (rows.length > 4096)
      throw new BadRequestException(
        '分析结果超过 4096 个分组，请增加筛选或减少维度；未返回部分总计',
      );
    const groups = rows.map((row) => ({
      values: compiled.dimensions.map((name, index) =>
        scalar(row[`__bi_d${index}`], map.get(name)!, source),
      ),
      statistics: {
        rows: numeric(row.__bi_rows)!,
        valid: numeric(row.__bi_valid)!,
        sum: numeric(row.__bi_sum, true),
        min: numeric(row.__bi_min, true),
        max: numeric(row.__bi_max, true),
      } as BIStatistics,
    }));
    return biQueryResultSchema.parse({
      schemaVersion: 'glrich.bi-query/v1',
      kind: 'aggregate',
      accessCode: request.accessCode,
      asOf,
      dimensions: compiled.dimensions,
      metric: request.aggregate === 'count' ? null : request.metric,
      aggregate: request.aggregate,
      groups,
      total: mergeBIStatistics(groups.map((group) => group.statistics)),
    });
  }
  const summary =
    rows[0] || (await source.query(compiled.countSql!, compiled.params))[0];
  if (numeric(summary.__bi_invalid_key) !== 0)
    throw new BadRequestException(
      '明细键不是当前结果内非空唯一字段，请选择真实唯一键',
    );
  const total = numeric(summary.__bi_total)!;
  return biQueryResultSchema.parse({
    schemaVersion: 'glrich.bi-query/v1',
    kind: 'records',
    accessCode: request.accessCode,
    asOf: new Date().toISOString(),
    fields: compiled.dimensions.map((name) => map.get(name)!),
    rowKey: request.rowKey,
    page: request.page,
    pageSize: request.pageSize,
    total,
    rows: rows.map((row) =>
      Object.fromEntries(
        compiled.dimensions.map((name, index) => [
          name,
          scalar(row[`__bi_f${index}`], map.get(name)!, source),
        ]),
      ),
    ),
  });
}
