import { BadRequestException } from '@nestjs/common';
import {
  biQueryResultSchema,
  type BIFilter,
  type BIColumn,
  type BIQueryRequest,
} from '@w3d/contracts/schemas';
import type { AnalysisSource } from './source';
import { numeric, scalar } from './columns';

type BoxPlotRequest = Extract<BIQueryRequest, { kind: 'boxplot' }>;
type NumericFilter = Extract<
  BIFilter,
  { operator: 'numericRange' | 'outside' }
>;

function compareBounds(a: string, b: string) {
  const parts = (value: string) => {
    const match = /^(-?)(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/.exec(value)!;
    const digits = (match[2] + (match[3] || '')).replace(/^0+/, '');
    return {
      sign: digits ? (match[1] ? -1 : 1) : 0,
      digits,
      order:
        BigInt(digits.length - (match[3]?.length || 0)) + BigInt(match[4] || 0),
    };
  };
  const left = parts(a),
    right = parts(b);
  if (left.sign !== right.sign) return left.sign - right.sign;
  if (!left.sign) return 0;
  if (left.order !== right.order)
    return (left.order > right.order ? 1 : -1) * left.sign;
  const length = Math.max(left.digits.length, right.digits.length);
  const l = left.digits.padEnd(length, '0'),
    r = right.digits.padEnd(length, '0');
  return (l === r ? 0 : l > r ? 1 : -1) * left.sign;
}

export function compileNumericFilter(
  field: BIColumn,
  name: string,
  filter: NumericFilter,
) {
  if (!['number', 'bigint'].includes(field.type))
    throw new BadRequestException('数值区间需要数值字段');
  filter.bounds.forEach((value) => numeric(value));
  if (compareBounds(...filter.bounds) > 0)
    throw new BadRequestException('数值区间上下界倒置');
  // bounds 已由契约限制为有限数值字面量；文本绑定会被 MySQL 转为 double，丢失十进制边界。
  return filter.operator === 'outside'
    ? `(${name} < ${filter.bounds[0]} OR ${name} > ${filter.bounds[1]})`
    : `(${name} >= ${filter.bounds[0]} AND ${name} <= ${filter.bounds[1]})`;
}

export function compileBoxPlotQuery(
  request: BoxPlotRequest,
  context: {
    from: string;
    columns: BIColumn[];
    params: unknown[];
    quote: (name: string) => string;
    column: (name: string) => BIColumn;
  },
) {
  const { from, columns, params, quote: q, column } = context;
  if (!['number', 'bigint'].includes(column(request.metric).type))
    throw new BadRequestException('箱线统计需要数值字段');
  if (request.category && column(request.category).type === 'unsupported')
    throw new BadRequestException('当前字段不能作为箱线分组');
  const v = q('__bi_value'),
    g = q('__bi_group'),
    i = q('__bi_index');
  const n = q('__bi_valid'),
    r = q('__bi_rank');
  const category = request.category ? q(request.category) : null;
  const projected = `SELECT ${q(request.metric)} AS ${v}, ${category ? `FIRST_VALUE(${category}) OVER (PARTITION BY ${category} ORDER BY ${category})` : 'NULL'} AS ${g}, ${category ? `DENSE_RANK() OVER (ORDER BY CASE WHEN ${category} IS NULL THEN 0 ELSE 1 END, ${category}) - 1` : '0'} AS ${i} ${from}`;
  const ordered = `SELECT ${q('__bi_projected')}.*, ROW_NUMBER() OVER (PARTITION BY ${i} ORDER BY CASE WHEN ${v} IS NULL THEN 1 ELSE 0 END, ${v}) AS ${r}, COUNT(${v}) OVER (PARTITION BY ${i}) AS ${n} FROM ${q('__bi_projected')}`;
  const quartiles = [
    ['q1', '0.25'],
    ['median', '0.5'],
    ['q3', '0.75'],
  ];
  const neighbors = quartiles.flatMap(([key, fraction]) =>
    [1, 2].map(
      (offset) =>
        `MAX(CASE WHEN ${r} = FLOOR((${n} - 1) * ${fraction}) + ${offset} THEN ${v} END) OVER (PARTITION BY ${i}) AS ${q(`__bi_${key}_${offset}`)}`,
    ),
  );
  // Type 7：用完整分区中相邻顺序统计量插值；NULL 排在有效样本之后且不参与分母。
  const interpolated = quartiles.map(([key, fraction]) => {
    const lo = q(`__bi_${key}_1`),
      hi = q(`__bi_${key}_2`);
    return `${lo} + (COALESCE(${hi}, ${lo}) - ${lo}) * ((${n} - 1) * ${fraction} - FLOOR((${n} - 1) * ${fraction})) AS ${q(`__bi_${key}`)}`;
  });
  const q1 = q('__bi_q1'),
    q3 = q('__bi_q3'),
    low = q('__bi_low'),
    high = q('__bi_high'),
    out = q('__bi_out');
  const summaryFields = [
    i,
    g,
    q('__bi_rows'),
    n,
    q1,
    q('__bi_median'),
    q3,
    q('__bi_min'),
    q('__bi_max'),
    low,
    high,
    q('__bi_outliers'),
  ];
  return {
    sql: `WITH ${q('__bi_projected')} AS (${projected}),
${q('__bi_ordered')} AS (${ordered}),
${q('__bi_neighbors')} AS (SELECT ${q('__bi_ordered')}.*, ${neighbors.join(', ')} FROM ${q('__bi_ordered')}),
${q('__bi_quartiles')} AS (SELECT ${q('__bi_neighbors')}.*, ${interpolated.join(', ')} FROM ${q('__bi_neighbors')}),
${q('__bi_fences')} AS (SELECT ${q('__bi_quartiles')}.*, ${q1} - 1.5 * (${q3} - ${q1}) AS ${low}, ${q3} + 1.5 * (${q3} - ${q1}) AS ${high} FROM ${q('__bi_quartiles')}),
${q('__bi_classified')} AS (SELECT ${q('__bi_fences')}.*, CASE WHEN ${v} < ${low} OR ${v} > ${high} THEN 1 ELSE 0 END AS ${out} FROM ${q('__bi_fences')}),
${q('__bi_summary')} AS (SELECT ${i}, ${g}, COUNT(*) AS ${q('__bi_rows')}, MAX(${n}) AS ${n}, MAX(${q1}) AS ${q1}, MAX(${q('__bi_median')}) AS ${q('__bi_median')}, MAX(${q3}) AS ${q3}, MIN(CASE WHEN ${out} = 0 THEN ${v} END) AS ${q('__bi_min')}, MAX(CASE WHEN ${out} = 0 THEN ${v} END) AS ${q('__bi_max')}, MAX(${low}) AS ${low}, MAX(${high}) AS ${high}, SUM(${out}) AS ${q('__bi_outliers')} FROM ${q('__bi_classified')} GROUP BY ${i}, ${g}),
${q('__bi_points')} AS (SELECT ${i}, ${v}, COUNT(*) AS ${q('__bi_count')} FROM ${q('__bi_classified')} WHERE ${out} = 1 GROUP BY ${i}, ${v}),
${q('__bi_points_ranked')} AS (SELECT ${q('__bi_points')}.*, ROW_NUMBER() OVER (ORDER BY ${i}, ${v}) AS ${q('__bi_point_rank')} FROM ${q('__bi_points')})
SELECT 0 AS ${q('__bi_kind')}, ${summaryFields.join(', ')}, NULL AS ${v}, NULL AS ${q('__bi_count')} FROM ${q('__bi_summary')} WHERE ${i} < 4097
UNION ALL SELECT 1 AS ${q('__bi_kind')}, ${i}, ${Array.from({ length: 11 }, () => 'NULL').join(', ')}, ${v}, ${q('__bi_count')} FROM ${q('__bi_points_ranked')} WHERE ${q('__bi_point_rank')} <= 1024`,
    params,
    columns,
    dimensions: request.category ? [request.category] : [],
  };
}

export function readBoxPlotResult(
  source: AnalysisSource,
  request: BoxPlotRequest,
  columns: BIColumn[],
  rows: Record<string, unknown>[],
) {
  const summaries = rows.filter((row) => numeric(row.__bi_kind) === 0);
  if (summaries.length > 4096)
    throw new BadRequestException(
      '箱线结果超过 4096 个分组，请增加筛选；未返回部分统计',
    );
  const field = columns.find((item) => item.name === request.category);
  const groups = summaries
    .map((row) => {
      const q1 = numeric(row.__bi_q1, true),
        q3 = numeric(row.__bi_q3, true);
      return {
        groupIndex: numeric(row.__bi_index)!,
        value: field ? scalar(row.__bi_group, field, source) : null,
        rows: numeric(row.__bi_rows)!,
        valid: numeric(row.__bi_valid)!,
        q1,
        median: numeric(row.__bi_median, true),
        q3,
        lowerWhisker: q1 === null ? null : Math.min(q1, numeric(row.__bi_min)!),
        upperWhisker: q3 === null ? null : Math.max(q3, numeric(row.__bi_max)!),
        fences:
          q1 === null ? null : [String(row.__bi_low), String(row.__bi_high)],
        outlierCount: numeric(row.__bi_outliers)!,
      };
    })
    .sort((a, b) => a.groupIndex - b.groupIndex);
  const points = rows
    .filter((row) => numeric(row.__bi_kind) === 1)
    .map((row) => ({
      groupIndex: numeric(row.__bi_index)!,
      value: numeric(row.__bi_value)!,
      nativeValue: String(row.__bi_value),
      count: numeric(row.__bi_count)!,
    }))
    .sort((a, b) => a.groupIndex - b.groupIndex || a.value - b.value);
  const totalOutliers = groups.reduce(
    (sum, group) => sum + group.outlierCount,
    0,
  );
  const shownOutliers = points.reduce((sum, point) => sum + point.count, 0);
  return biQueryResultSchema.parse({
    schemaVersion: 'glrich.bi-query/v1',
    kind: 'boxplot',
    accessCode: request.accessCode,
    asOf: new Date().toISOString(),
    metric: request.metric,
    category: request.category || null,
    total: {
      rows: groups.reduce((sum, group) => sum + group.rows, 0),
      valid: groups.reduce((sum, group) => sum + group.valid, 0),
    },
    groups,
    points,
    totalOutliers,
    shownOutliers,
    truncated: shownOutliers < totalOutliers,
  });
}
