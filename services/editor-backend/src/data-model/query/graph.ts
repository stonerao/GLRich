import { BadRequestException } from '@nestjs/common';
import { analysisIdentifier } from '../../data-access/analysis/columns';
import { splitQualifiedName, type TableColumnInfo } from '../../data-access/adapters/database-adapter.interface';
import type { ModelSourceConnection } from '../source';
import {
  modelGraph,
  record,
  type ModelDefinition,
  type ModelField,
} from '../types';
import { compileModelSql } from '../sql';
import {
  graphFormulas,
  type GraphColumn,
  type ModelExpression,
} from './formula';
import type { ModelBase } from './base';

export async function graphBase(
  definition: ModelDefinition,
  allFields: ModelField[],
  fields: ModelField[],
  parameters: Record<string, unknown>,
  source: ModelSourceConnection,
): Promise<ModelBase> {
  const { table: fact, relations } = modelGraph(definition);
  if (!fact) throw new BadRequestException('模型尚未选择事实表');
  if (!Array.isArray(relations))
    throw new BadRequestException('维度关联需要数组');
  const quote = (name: string) => analysisIdentifier(source.adapter.type, name),
    schema = new Map<string, TableColumnInfo[]>();
  const quoteTable = (name: string) => {
    const type = source.adapter.type;
    const defaultSchema = ['postgresql', 'kingbase', 'oscar', 'xugu'].includes(type)
      ? 'public'
      : type === 'mssql' ? 'dbo' : '';
    if (source.scope !== 'database' || !defaultSchema)
      return source.adapter.quoteIdentifier(name);
    const parts = splitQualifiedName(name, defaultSchema);
    return `${quote(parts.schema)}.${quote(parts.table)}`;
  };
  schema.set(fact, await source.columns(fact));
  for (const input of relations) {
    const relation = record(input),
      table = String(relation.dimensionTable || '');
    if (!table || schema.has(table))
      throw new BadRequestException('表关联需要唯一的维度表');
    schema.set(table, await source.columns(table));
  }
  const chosen = fields.length
    ? fields
    : schema
        .get(fact)!
        .map(
          (column) =>
            ({
              fieldName: column.name,
              sourceField: column.name,
              sourceTable: fact,
              fieldType: 'DIMENSION',
              dataType: column.type,
            }) as ModelField,
        );
  const occupied = new Set([
    ...allFields.map((field) => field.fieldName),
    ...[...schema.values()].flatMap((columns) =>
      columns.map((column) => column.name),
    ),
  ]);
  const columns: (GraphColumn & { info: TableColumnInfo })[] = [];
  let index = 0;
  for (const [table, list] of schema)
    for (const info of list) {
      while (occupied.has('__model_value_' + index)) index++;
      const helper = '__model_value_' + index++;
      occupied.add(helper);
      columns.push({ table, name: info.name, helper, info });
    }
  if (!columns.length) throw new BadRequestException('来源没有可识别字段');
  const factColumns = columns.filter((column) => column.table === fact),
    present = new Set([fact]);
  let projected = [...factColumns],
    sql = `SELECT ${factColumns.map((column) => `${quote('f')}.${quote(column.name)} AS ${quote(column.helper)}`).join(', ')} FROM ${quoteTable(fact)} ${quote('f')}`;
  for (const input of relations) {
    const relation = record(input),
      table = String(relation.dimensionTable),
      left = String(relation.factTable || relation.sourceTable || fact),
      kind = String(relation.joinType || 'LEFT').toUpperCase();
    if (
      !present.has(left) ||
      !['LEFT', 'RIGHT', 'INNER', 'FULL'].includes(kind)
    )
      throw new BadRequestException('关联类型或来源表无效');
    const leftName = String(relation.factTableField || '').replace(
        left + '.',
        '',
      ),
      rightName = String(relation.dimensionTableField || '').replace(
        table + '.',
        '',
      );
    const leftColumn = projected.find(
        (column) => column.table === left && column.name === leftName,
      ),
      rightColumns = columns.filter((column) => column.table === table);
    if (
      !leftColumn ||
      !rightColumns.some((column) => column.name === rightName)
    )
      throw new BadRequestException('关联字段不在实际来源中');
    const projection = [
      ...projected.map(
        (column) =>
          `${quote('l')}.${quote(column.helper)} AS ${quote(column.helper)}`,
      ),
      ...rightColumns.map(
        (column) =>
          `${quote('r')}.${quote(column.name)} AS ${quote(column.helper)}`,
      ),
    ].join(', ');
    const join = (type: string) =>
      `SELECT ${projection} FROM (${sql}\n) ${quote('l')} ${type} JOIN ${quoteTable(table)} ${quote('r')} ON ${quote('l')}.${quote(leftColumn.helper)} = ${quote('r')}.${quote(rightName)}`;
    sql =
      kind === 'FULL' && ['mysql', 'gbase'].includes(source.adapter.type)
        ? join('LEFT') +
          ' UNION ALL ' +
          join('RIGHT') +
          ` WHERE ${quote('l')}.${quote(leftColumn.helper)} IS NULL`
        : join(kind);
    projected = [...projected, ...rightColumns];
    present.add(table);
  }
  const dialect = ['postgresql', 'kingbase', 'dm', 'oscar', 'xugu'].includes(
    source.adapter.type,
  )
    ? 'Postgresql'
    : source.adapter.type === 'mssql'
      ? 'TransactSQL'
      : 'MySQL';
  const formula = graphFormulas(
      allFields.length ? allFields : chosen,
      columns,
      dialect,
      fact,
    ),
    formulas = new Map<string, ModelExpression>();
  for (const field of chosen)
    formulas.set(field.fieldName, formula(field.fieldName));
  const rowFields = chosen.filter(
    (field) => !formulas.get(field.fieldName)!.aggregate,
  );
  const project = rowFields.map(
    (field) =>
      `${formulas.get(field.fieldName)!.sql} AS ${quote(field.fieldName)}`,
  );
  const compiled = compileModelSql(
    `SELECT ${quote('__model_rows')}.*${project.length ? ', ' + project.join(', ') : ''} FROM (${sql}\n) ${quote('__model_rows')}`,
    parameters,
    source.adapter,
  );
  sql = source.prepare(compiled.sql);
  if (!source.connection.describeQuery)
    throw new BadRequestException('当前连接没有查询字段元数据');
  const all = await source.connection.describeQuery(
    `SELECT * FROM (${sql}\n) ${quote('__model_shape')} WHERE 1 = 0`,
    compiled.params,
  );
  const outputColumns: TableColumnInfo[] = [];
  for (const field of chosen) {
    const expression = formulas.get(field.fieldName)!;
    const raw = expression.aggregate
      ? (
          await source.connection.describeQuery(
            source.prepare(
              `SELECT ${expression.sql} AS ${quote(field.fieldName)} FROM (${sql}\n) ${quote('__model_rows')} WHERE 1 = 0`,
            ),
            compiled.params,
          )
        )[0]
      : all.find((column) => column.name === field.fieldName);
    if (!raw)
      throw new BadRequestException(
        `模型字段「${field.fieldName}」无法读取元数据`,
      );
    const original =
      !field.isCalculated && field.fieldType !== 'CALCULATED'
        ? columns.find(
            (column) =>
              column.table === (field.sourceTable || fact) &&
              column.name ===
                (field.sourceField || field.fieldName).replace(
                  (field.sourceTable || fact) + '.',
                  '',
                ),
          )
        : undefined;
    outputColumns.push({
      ...raw,
      ...(original ? original.info : {}),
      name: field.fieldName,
      type: field.dataType || original?.info.type || raw.type,
      comment: field.fieldAlias || original?.info.comment || raw.comment,
    });
    if (!expression.aggregate)
      formulas.set(field.fieldName, {
        sql: quote(field.fieldName),
        aggregate: false,
      });
  }
  return {
    sql,
    params: compiled.params,
    columns: outputColumns,
    fields: new Map(chosen.map((field) => [field.fieldName, field])),
    expressions: formulas,
  };
}
