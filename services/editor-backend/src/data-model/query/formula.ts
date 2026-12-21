import { BadRequestException } from '@nestjs/common';
import { Parser } from 'node-sql-parser';
import type { ModelField } from '../types';
import { record } from '../types';
import { quotedIdentifierScope } from './quoted-identifiers';

export interface ModelExpression {
  sql: string;
  aggregate: boolean;
}
export interface GraphColumn {
  table: string;
  name: string;
  helper: string;
}
const parser = new Parser();
export function graphFormulas(
  fields: ModelField[],
  columns: GraphColumn[],
  dialect: string,
  fact: string,
) {
  const definitions = new Map(fields.map((field) => [field.fieldName, field]));
  const quoted = quotedIdentifierScope(dialect, [
    fact,
    ...fields.flatMap((field) => [
      field.fieldName,
      String(field.calculationExpression ?? ''),
      String(field.calculationFormula ?? ''),
    ]),
    ...columns.flatMap((column) => [column.table, column.name, column.helper]),
  ]);
  const completed = new Map<string, { ast: any; aggregate: boolean }>(),
    resolving = new Set<string>();
  const columnExpression = (column: GraphColumn) => ({
    type: 'column_ref',
    table: '__model_rows',
    column: column.helper,
  });
  const physical = (name: string, table?: string) =>
    columns.find(
      (column) => column.name === name && column.table === (table || fact),
    );
  function expression(name: string): { ast: any; aggregate: boolean } {
    const existing = completed.get(name);
    if (existing) return existing;
    if (resolving.has(name))
      throw new BadRequestException(`计算字段「${name}」存在循环引用`);
    const field = definitions.get(name);
    if (!field)
      throw new BadRequestException(`计算表达式引用了未知字段「${name}」`);
    resolving.add(name);
    let ast: any,
      aggregate = false;
    if (!field.isCalculated && field.fieldType !== 'CALCULATED') {
      const table = field.sourceTable || fact,
        key = (field.sourceField || field.fieldName).replace(table + '.', '');
      const original = physical(key, table);
      if (!original)
        throw new BadRequestException(`字段「${name}」不在实际来源中`);
      ast = columnExpression(original);
    } else {
      const text = String(
        field.calculationExpression ?? field.calculationFormula ?? '',
      ).trim();
      if (!text) throw new BadRequestException(`计算字段「${name}」没有表达式`);
      try {
        const parsed: any = parser.astify('SELECT ' + quoted.protect(text), {
          database: dialect,
        });
        if (
          Array.isArray(parsed) ||
          parsed.type !== 'select' ||
          parsed.columns?.length !== 1 ||
          parsed.from?.length ||
          parsed.with?.length
        )
          throw Error('Expected one expression');
        ast = parsed.columns[0].expr;
      } catch (error) {
        throw new BadRequestException(`计算字段「${name}」表达式无效`, {
          cause: error,
        });
      }
      function rewrite(
        value: unknown,
        nested = false,
        locals = new Set<string>(),
      ): unknown {
        if (Array.isArray(value))
          return value.map((item) => rewrite(item, nested, locals));
        if (!value || typeof value !== 'object') return value;
        const node = record(value);
        if (node.type === 'select') {
          const names = new Set(locals);
          for (const from of node.from || []) {
            const local = from.as || from.table;
            if (local)
              names.add(
                quoted.resolve(
                  typeof local === 'string'
                    ? local
                    : String(local.value || local),
                ),
              );
          }
          for (const item of node.with || [])
            names.add(quoted.resolve(String(item.name?.value || item.name)));
          return Object.fromEntries(
            Object.entries(node).map(([key, child]) => [
              key,
              rewrite(child, true, names),
            ]),
          );
        }
        if (node.type === 'aggr_func' && !node.over && !nested)
          aggregate = true;
        if (node.type === 'column_ref') {
          const rawKey =
            typeof node.column === 'string'
              ? node.column
              : String(node.column?.expr?.value || node.column?.value || '');
          const key = quoted.resolve(
            dialect === 'MySQL' ? rawKey.replace(/``/g, '`') : rawKey,
          );
          if (key === '*') return node;
          const rawTable =
            typeof node.table === 'string'
              ? node.table
              : typeof node.table?.value === 'string'
                ? node.table.value
                : undefined;
          const table =
            rawTable === undefined
              ? undefined
              : quoted.resolve(
                  dialect === 'MySQL' ? rawTable.replace(/``/g, '`') : rawTable,
                );
          if (nested && (!table || locals.has(table))) return node;
          const declared = definitions.get(key);
          if (
            declared &&
            (!table || table === (declared.sourceTable || fact)) &&
            key !== name
          ) {
            const resolved = expression(key);
            if (!nested && resolved.aggregate) aggregate = true;
            return structuredClone(resolved.ast);
          }
          const original = physical(key, table);
          if (!original) {
            if (nested) return node;
            throw new BadRequestException(
              `计算表达式引用了未知字段「${table ? table + '.' : ''}${key}」`,
            );
          }
          return columnExpression(original);
        }
        return Object.fromEntries(
          Object.entries(node).map(([key, child]) => [
            key,
            rewrite(child, nested, locals),
          ]),
        );
      }
      ast = rewrite(ast);
    }
    resolving.delete(name);
    const result = { ast, aggregate };
    completed.set(name, result);
    return result;
  }
  return (name: string): ModelExpression => {
    const result = expression(name);
    return {
      sql: quoted.restore(parser.exprToSQL(result.ast, { database: dialect })),
      aggregate: result.aggregate,
    };
  };
}
