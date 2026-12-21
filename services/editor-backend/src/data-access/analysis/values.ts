import { BadRequestException } from '@nestjs/common';
import {
  biQueryResultSchema,
  type BIColumn,
  type BIQueryRequest,
  type BIQueryResult,
} from '@w3d/contracts/schemas';
import type { AnalysisSource } from './source';
import { numeric, scalar } from './columns';

type ValuesRequest = Extract<BIQueryRequest, { kind: 'values' }>;
interface ValuesContext {
  from: string;
  columns: BIColumn[];
  params: unknown[];
  quote: (name: string) => string;
  column: (name: string) => BIColumn;
  bind: (value: unknown, field: BIColumn) => string;
}

export function compileValuesQuery(
  source: AnalysisSource,
  request: ValuesRequest,
  context: ValuesContext,
) {
  const { from, columns, params, quote, column, bind } = context;
  const value = column(request.field),
    label = request.labelField ? column(request.labelField) : value;
  if ([value, label].some((field) => field.type === 'unsupported'))
    throw new BadRequestException('候选值字段类型不支持');
  const valueKey = quote('__bi_value'),
    labelKey = quote('__bi_label');
  const mapped = `SELECT ${quote(value.name)} AS ${valueKey}, FIRST_VALUE(${quote(label.name)}) OVER (PARTITION BY ${quote(value.name)} ORDER BY CASE WHEN ${quote(label.name)} IS NULL THEN 1 ELSE 0 END, ${quote(label.name)}) AS ${labelKey}, DENSE_RANK() OVER (PARTITION BY ${quote(value.name)} ORDER BY CASE WHEN ${quote(label.name)} IS NULL THEN 1 ELSE 0 END, ${quote(label.name)}) AS ${quote('__bi_variant')} ${from}`;
  const grouped = `SELECT ${valueKey}, ${labelKey}, COUNT(*) AS ${quote('__bi_count')}, MAX(${quote('__bi_variant')}) AS ${quote('__bi_variants')} FROM (${mapped}) ${quote('__bi_mapped')} GROUP BY ${valueKey}, ${labelKey}`;
  let filtered = `FROM (${grouped}) ${quote('__bi_values')}`;
  if (request.search) {
    const native =
      source.columns.find((field) => field.name === label.name)?.type || '';
    const text =
      label.type === 'string' && !/uuid|uniqueidentifier/i.test(native)
        ? labelKey
        : ['mysql', 'gbase'].includes(source.adapter.type)
          ? `CAST(${labelKey} AS CHAR)`
          : source.adapter.type === 'mssql'
            ? `CAST(${labelKey} AS NVARCHAR(MAX))`
            : `CAST(${labelKey} AS TEXT)`;
    const booleanSearch =
      label.type === 'boolean' &&
      ['是', '否', 'true', 'false', '1', '0'].includes(
        request.search.toLowerCase(),
      );
    if (booleanSearch)
      filtered += ` WHERE ${labelKey} = ${bind(['是', 'true', '1'].includes(request.search.toLowerCase()), label)}`;
    else {
      const search =
        '%' +
        request.search.replace(/[!%_]/g, (character) => '!' + character) +
        '%';
      const placeholder = bind(search, { ...label, type: 'string' });
      const empty =
        request.search === '空文本' &&
        label.type === 'string' &&
        !/uuid|uniqueidentifier/i.test(native);
      filtered += ` WHERE (${text} LIKE ${placeholder} ESCAPE '!'${['未分类', '缺失'].includes(request.search) ? ` OR ${valueKey} IS NULL` : ''}${empty ? ` OR ${labelKey} = ''` : ''})`;
    }
  }
  const page = `SELECT *, COUNT(*) OVER () AS ${quote('__bi_total')}, ROW_NUMBER() OVER (ORDER BY CASE WHEN ${valueKey} IS NULL THEN 0 ELSE 1 END, ${valueKey}) AS ${quote('__bi_rank')} ${filtered}`;
  const offset = (request.page - 1) * request.pageSize;
  return {
    sql: `SELECT * FROM (${page}) ${quote('__bi_page')} WHERE ${quote('__bi_rank')} > ${offset} AND ${quote('__bi_rank')} <= ${offset + request.pageSize} ORDER BY ${quote('__bi_rank')}`,
    countSql: `SELECT COUNT(*) AS ${quote('__bi_total')} ${filtered}`,
    params,
    columns,
    dimensions: [value.name, label.name],
  };
}

export async function readValuesResult(
  source: AnalysisSource,
  request: ValuesRequest,
  compiled: { columns: BIColumn[]; countSql?: string; params: unknown[] },
  rows: Record<string, unknown>[],
): Promise<BIQueryResult> {
  const column = compiled.columns.find(
    (field) => field.name === request.field,
  )!;
  const labelColumn = request.labelField
    ? compiled.columns.find((field) => field.name === request.labelField)!
    : null;
  const items = rows.map((row) => {
    if (numeric(row.__bi_variants)! > 1)
      throw new BadRequestException(
        '同一个筛选值对应多个标签，请修正来源的标签映射',
      );
    const value = scalar(row.__bi_value, column, source);
    const label = scalar(row.__bi_label, labelColumn || column, source);
    return {
      value,
      label:
        label === null
          ? '未分类（缺失）'
          : label === ''
            ? '空文本'
            : typeof label === 'boolean'
              ? label
                ? '是'
                : '否'
              : String(label),
      count: numeric(row.__bi_count)!,
    };
  });
  const total = rows.length
    ? numeric(rows[0].__bi_total)!
    : numeric(
        (await source.query(compiled.countSql!, compiled.params))[0].__bi_total,
      )!;
  return biQueryResultSchema.parse({
    schemaVersion: 'glrich.bi-query/v1',
    kind: 'values',
    accessCode: request.accessCode,
    asOf: new Date().toISOString(),
    column,
    labelColumn,
    items,
    total,
    page: request.page,
    pageSize: request.pageSize,
  });
}
