import { BadRequestException } from '@nestjs/common';
import {
  biQueryResultSchema,
  type BIFilter,
  type BIColumn,
  type BIQueryRequest,
} from '@w3d/contracts/schemas';
import type { AnalysisSource } from './source';
import { numeric } from './columns';

type HistogramRequest = Extract<BIQueryRequest, { kind: 'histogram' }>;
type BinFilter = Extract<BIFilter, { operator: 'bin' }>;

// 统计和明细使用同一个分箱表达式；保留原生上下界文本，避免十进制边界经 JS 舍入后漏选。
function bucketExpression(
  value: string,
  lower: () => string,
  upper: () => string,
  count: number,
) {
  return `CASE WHEN ${value} IS NULL THEN NULL WHEN 1.0 * ${lower()} = 1.0 * ${upper()} THEN CASE WHEN ${value} = ${lower()} THEN 0 ELSE -1 END WHEN ${value} = ${upper()} THEN ${count - 1} ELSE FLOOR((1.0 * ${value} - ${lower()}) / NULLIF(1.0 * ${upper()} - ${lower()}, 0) * ${count}) END`;
}

export function compileBinFilter(
  source: AnalysisSource,
  field: BIColumn,
  name: string,
  filter: BinFilter,
  params: unknown[],
) {
  if (!['number', 'bigint'].includes(field.type))
    throw new BadRequestException('直方分箱需要数值字段');
  const [lower, upper] = filter.bounds.map((value) => numeric(value)!);
  if (lower > upper || filter.index >= filter.binCount)
    throw new BadRequestException('直方分箱范围或序号无效');
  const bind = (value: string) => {
    params.push(value);
    return source.adapter.createPlaceholder(params.length);
  };
  return `${bucketExpression(
    name,
    () => bind(filter.bounds[0]),
    () => bind(filter.bounds[1]),
    filter.binCount,
  )} = ${filter.index}`;
}

export function compileHistogramQuery(
  request: HistogramRequest,
  context: {
    from: string;
    columns: BIColumn[];
    params: unknown[];
    quote: (name: string) => string;
    column: (name: string) => BIColumn;
  },
) {
  const { from, columns, params, quote, column } = context;
  if (!['number', 'bigint'].includes(column(request.metric).type))
    throw new BadRequestException('直方分箱需要数值字段');
  const value = quote('__bi_value'),
    lower = quote('__bi_min'),
    upper = quote('__bi_max');
  const measured = `SELECT ${quote(request.metric)} AS ${value}, MIN(${quote(request.metric)}) OVER () AS ${lower}, MAX(${quote(request.metric)}) OVER () AS ${upper} ${from}`;
  const bucket = bucketExpression(
    value,
    () => lower,
    () => upper,
    request.binCount,
  );
  const grouped = `SELECT ${value}, ${lower}, ${upper}, ${bucket} AS ${quote('__bi_bucket')} FROM (${measured}) ${quote('__bi_measured')}`;
  return {
    sql: `SELECT ${quote('__bi_bucket')}, COUNT(*) AS ${quote('__bi_rows')}, COUNT(${value}) AS ${quote('__bi_valid')}, MIN(${lower}) AS ${lower}, MAX(${upper}) AS ${upper} FROM (${grouped}) ${quote('__bi_histogram')} GROUP BY ${quote('__bi_bucket')} ORDER BY ${quote('__bi_bucket')}`,
    params,
    columns,
    dimensions: [],
  };
}

export function readHistogramResult(
  request: HistogramRequest,
  rows: Record<string, unknown>[],
) {
  const row = rows[0],
    total = {
      rows: rows.reduce((sum, item) => sum + numeric(item.__bi_rows)!, 0),
      valid: rows.reduce((sum, item) => sum + numeric(item.__bi_valid)!, 0),
      min: numeric(row?.__bi_min ?? null, true),
      max: numeric(row?.__bi_max ?? null, true),
    };
  const counts = new Map(
    rows
      .filter((item) => item.__bi_bucket !== null)
      .map((item) => [numeric(item.__bi_bucket)!, numeric(item.__bi_valid)!]),
  );
  const count = total.valid
    ? total.min === total.max
      ? 1
      : request.binCount
    : 0;
  const bins = Array.from({ length: count }, (_, index) => ({
    lower: total.min! + ((total.max! - total.min!) * index) / count,
    upper:
      index === count - 1
        ? total.max!
        : total.min! + ((total.max! - total.min!) * (index + 1)) / count,
    count: counts.get(index) ?? 0,
    filter: {
      field: request.metric,
      operator: 'bin' as const,
      bounds: [String(row.__bi_min), String(row.__bi_max)],
      binCount: request.binCount,
      index,
    },
  }));
  if (
    total.valid > total.rows ||
    bins.reduce((sum, bin) => sum + bin.count, 0) !== total.valid
  )
    throw new BadRequestException('直方分箱计数不守恒，请检查来源数值精度');
  return biQueryResultSchema.parse({
    schemaVersion: 'glrich.bi-query/v1',
    kind: 'histogram',
    accessCode: request.accessCode,
    asOf: new Date().toISOString(),
    metric: request.metric,
    total,
    bins,
  });
}
