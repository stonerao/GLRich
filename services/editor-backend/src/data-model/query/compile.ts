import { BadRequestException } from '@nestjs/common';
import { analysisIdentifier } from '../../data-access/analysis/columns';
import type { ModelSourceConnection } from '../source';
import type { ModelDefinition, ModelQuery } from '../types';
import type { ModelBase } from './base';

export function compileModelQuery(
  base: ModelBase,
  source: ModelSourceConnection,
  definition: ModelDefinition,
  request: ModelQuery,
) {
  const quote = (name: string) => analysisIdentifier(source.adapter.type, name),
    known = new Map(base.columns.map((column) => [column.name, column]));
  const column = (name: string) => {
    const result = known.get(name);
    if (!result) throw new BadRequestException(`模型没有字段「${name}」`);
    return result;
  };
  const fields = request.selectFields?.length
    ? [...new Set(request.selectFields)]
    : base.columns.map((item) => item.name);
  const expressionOf = (name: string) =>
    base.expressions?.get(name) || { sql: quote(name), aggregate: false };
  const sourceExpression = (name: string) => {
    const expression = expressionOf(name).sql;
    return expression === quote(name)
      ? `${quote('__model_rows')}.${expression}`
      : expression;
  };
  fields.forEach(column);
  if (!fields.length) throw new BadRequestException('模型没有可查询字段');
  const defaults: NonNullable<ModelQuery['aggregations']> =
    definition.modelType === 'AGGREGATION'
      ? fields.flatMap((field) => {
          const aggregate = base.fields.get(field)?.aggregationType;
          return aggregate &&
            aggregate !== 'NONE' &&
            !expressionOf(field).aggregate
            ? [
                {
                  field,
                  function: aggregate as NonNullable<
                    ModelQuery['aggregations']
                  >[number]['function'],
                },
              ]
            : [];
        })
      : [];
  const aggregations = request.aggregations ?? defaults,
    agg = new Map(aggregations.map((item) => [item.field, item]));
  if (agg.size !== aggregations.length)
    throw new BadRequestException('同一字段不能重复聚合');
  for (const item of aggregations) {
    column(item.field);
    if (!fields.includes(item.field))
      throw new BadRequestException('聚合字段需要包含在选择字段中');
  }
  const calculatedAggregates = new Set(
    fields.filter((field) => expressionOf(field).aggregate),
  );
  for (const item of aggregations)
    if (expressionOf(item.field).aggregate)
      throw new BadRequestException('聚合计算字段不能再次套用聚合函数');
  const grouped = agg.size > 0 || calculatedAggregates.size > 0;
  const group =
    request.groupBy ??
    (grouped
      ? fields.filter(
          (field) => !agg.has(field) && !calculatedAggregates.has(field),
        )
      : []);
  group.forEach(column);
  for (const name of group)
    if (expressionOf(name).aggregate)
      throw new BadRequestException('聚合计算字段不能用作分组键');
  for (const field of fields)
    if (
      (grouped || group.length) &&
      !agg.has(field) &&
      !calculatedAggregates.has(field) &&
      !group.includes(field)
    )
      throw new BadRequestException(`非聚合字段「${field}」需要分组`);
  const outputs = fields.map((field) => {
    const aggregate = agg.get(field),
      metadata = base.fields.get(field),
      alias =
        request.selectFieldsAlias?.[field] ||
        request.fieldAliasMap?.[field] ||
        aggregate?.alias ||
        metadata?.fieldAlias ||
        field;
    const resolved = expressionOf(field);
    let expression = aggregate
      ? aggregate.function === 'COUNT_DISTINCT'
        ? `COUNT(DISTINCT ${resolved.sql})`
        : `${aggregate.function}(${resolved.sql})`
      : resolved.sql;
    const original = column(field),
      type =
        aggregate &&
        ['SUM', 'AVG', 'COUNT', 'COUNT_DISTINCT'].includes(aggregate.function)
          ? aggregate.function.startsWith('COUNT')
            ? 'INTEGER'
            : 'DECIMAL'
          : original.type;
    if (
      /^json$/i.test(type) &&
      ['mysql', 'gbase'].includes(source.adapter.type)
    )
      expression = `CAST(${expression} AS CHAR)`;
    if (
      /^jsonb?$/i.test(type) &&
      ['postgresql', 'kingbase'].includes(source.adapter.type)
    )
      expression = `CAST(${expression} AS TEXT)`;
    return {
      field,
      alias,
      expression,
      aggregate:
        aggregate?.function || (resolved.aggregate ? 'EXPRESSION' : undefined),
      column: { ...original, type },
    };
  });
  if (new Set(outputs.map((output) => output.alias)).size !== outputs.length)
    throw new BadRequestException('查询字段别名不能重复');
  const params = [...base.params];
  const bind = (value: unknown) => {
    if (
      value !== null &&
      !['string', 'number', 'boolean'].includes(typeof value)
    )
      throw new BadRequestException('筛选值需要标量');
    params.push(value);
    return source.adapter.createPlaceholder(params.length);
  };
  const rowFilters = (request.filters || []).filter(
      (filter) => !expressionOf(filter.field).aggregate,
    ),
    aggregateFilters = (request.filters || []).filter(
      (filter) => expressionOf(filter.field).aggregate,
    );
  if (
    rowFilters.length &&
    aggregateFilters.length &&
    request.filters?.some((filter) => filter.logic === 'OR')
  )
    throw new BadRequestException('行筛选与聚合计算筛选不能通过 OR 混合');
  const compileFilters = (filters: NonNullable<ModelQuery['filters']>) =>
    filters.map((filter, index) => {
      column(filter.field);
      const name = expressionOf(filter.field).sql,
        operator = filter.operator.toUpperCase().replace(/[\s_-]/g, '');
      const operators: Record<string, string> = {
        EQ: '=',
        '=': '=',
        NE: '<>',
        '!=': '<>',
        '<>': '<>',
        GT: '>',
        '>': '>',
        GTE: '>=',
        GE: '>=',
        '>=': '>=',
        LT: '<',
        '<': '<',
        LTE: '<=',
        LE: '<=',
        '<=': '<=',
      };
      let expression: string;
      if (['ISNULL', 'EMPTY'].includes(operator))
        expression = `${name} IS NULL`;
      else if (['ISNOTNULL', 'NOTEMPTY'].includes(operator))
        expression = `${name} IS NOT NULL`;
      else if (['IN', 'NOTIN'].includes(operator)) {
        if (!Array.isArray(filter.value))
          throw new BadRequestException('IN 筛选需要数组');
        expression = filter.value.length
          ? `${name} ${operator === 'NOTIN' ? 'NOT IN' : 'IN'} (${filter.value.map(bind).join(', ')})`
          : operator === 'NOTIN'
            ? '1 = 1'
            : '1 = 0';
      } else if (['BETWEEN', 'NOTBETWEEN'].includes(operator)) {
        if (!Array.isArray(filter.value) || filter.value.length !== 2)
          throw new BadRequestException('区间筛选需要两个边界');
        expression = `${name} ${operator === 'NOTBETWEEN' ? 'NOT ' : ''}BETWEEN ${bind(filter.value[0])} AND ${bind(filter.value[1])}`;
      } else if (
        [
          'LIKE',
          'NOTLIKE',
          'CONTAINS',
          'NOTCONTAINS',
          'STARTSWITH',
          'ENDSWITH',
        ].includes(operator)
      ) {
        if (typeof filter.value !== 'string')
          throw new BadRequestException('匹配筛选需要文本');
        const raw = filter.value.replace(/[!%_]/g, (value) => '!' + value);
        const pattern = ['LIKE', 'NOTLIKE'].includes(operator)
          ? filter.value
          : operator === 'STARTSWITH'
            ? raw + '%'
            : operator === 'ENDSWITH'
              ? '%' + raw
              : '%' + raw + '%';
        expression = `${name} ${operator.startsWith('NOT') ? 'NOT LIKE' : 'LIKE'} ${bind(pattern)} ESCAPE '!'`;
      } else if (operators[operator])
        expression =
          filter.value === null && ['=', '<>'].includes(operators[operator])
            ? `${name} IS ${operators[operator] === '<>' ? 'NOT ' : ''}NULL`
            : `${name} ${operators[operator]} ${bind(filter.value)}`;
      else
        throw new BadRequestException(`不支持筛选条件「${filter.operator}」`);
      return `${index ? (filter.logic || 'AND') + ' ' : ''}(${expression})`;
    });
  const conditions = compileFilters(rowFilters),
    havingConditions = compileFilters(aggregateFilters);
  const from = `FROM (${base.sql}\n) ${quote('__model_rows')}`,
    where = conditions.length ? ' WHERE ' + conditions.join(' ') : '',
    grouping = group.length
      ? ' GROUP BY ' + group.map(sourceExpression).join(', ')
      : '';
  let sql = `SELECT ${outputs.map((output) => `${output.expression} AS ${quote(output.alias)}`).join(', ')} ${from}${where}${grouping}${havingConditions.length ? ' HAVING ' + havingConditions.join(' ') : ''}`;
  const countSql = `SELECT COUNT(*) AS ${quote('__total')} FROM (${sql}\n) ${quote('__model_count')}`;
  const defaultOrders: NonNullable<ModelQuery['orderBy']> =
    definition.modelType === 'API' && !request.orderBy?.length
      ? base.columns.flatMap(({ name }, index) => {
          const metadata = base.fields.get(name),
            direction = String(metadata?.sortDirection || '').toUpperCase();
          if (direction !== 'ASC' && direction !== 'DESC') return [];
          if ((grouped || group.length) && !fields.includes(name)) return [];
          return [{ field: name, direction, priority: metadata?.sortOrder ?? index }];
        })
      : [];
  const orders = [...(request.orderBy?.length ? request.orderBy : defaultOrders)].sort(
    (a, b) => (a.priority || 0) - (b.priority || 0),
  );
  if (orders.length)
    sql +=
      ' ORDER BY ' +
      orders
        .map((order) => {
          const output =
            outputs.find((item) => item.field === order.field) ||
            (!known.has(order.field)
              ? outputs.find((item) => item.alias === order.field)
              : undefined);
          if (output) return `${quote(output.alias)} ${order.direction}`;
          column(order.field);
          if (grouped || group.length)
            throw new BadRequestException('聚合排序字段需要出现在结果中');
          return `${sourceExpression(order.field)} ${order.direction}`;
        })
        .join(', ');
  else {
    const primary =
      !grouped && !group.length
        ? base.columns
            .filter((item) => ['PRI', 'UNI'].includes(item.key))
            .map((item) => item.name)
        : group;
    if (primary.length)
      sql +=
        ' ORDER BY ' +
        primary
          .map((name) => {
            const output = outputs.find((item) => item.field === name);
            return (output ? quote(output.alias) : sourceExpression(name)) + ' ASC';
          })
          .join(', ');
  }
  const pagination = request.pagination || { page: 1, pageSize: 100 },
    limit = pagination.limit ?? pagination.pageSize,
    offset = pagination.offset ?? (pagination.page - 1) * pagination.pageSize,
    countTotal = pagination.countTotal !== false;
  const size = limit + (countTotal ? 0 : 1);
  // adapter 以页号表达分页，offset 先化为一页，避免四舍五入改变显式偏移。
  if (
    ['mysql', 'gbase', 'postgresql', 'kingbase', 'oscar', 'xugu'].includes(
      source.adapter.type,
    )
  )
    sql += ` LIMIT ${size} OFFSET ${offset}`;
  else if (source.adapter.type === 'mssql')
    sql += `${/ ORDER BY /i.test(sql) ? '' : ' ORDER BY (SELECT NULL)'} OFFSET ${offset} ROWS FETCH NEXT ${size} ROWS ONLY`;
  else
    sql = `SELECT * FROM (SELECT ${quote('__model_page')}.*, ROWNUM ${quote('__model_rownum')} FROM (${sql}) ${quote('__model_page')} WHERE ROWNUM <= ${offset + size}) WHERE ${quote('__model_rownum')} > ${offset}`;
  return {
    sql,
    countSql,
    params,
    outputs,
    pagination,
    countTotal,
    limit,
    offset,
  };
}
