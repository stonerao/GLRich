import { BadRequestException } from '@nestjs/common';
import type { TableColumnInfo } from '../../data-access/adapters/database-adapter.interface';
import { analysisIdentifier } from '../../data-access/analysis/columns';
import type { ModelSourceConnection } from '../source';
import { compileModelSql } from '../sql';
import {
  modelConfig,
  modelFields,
  type ModelDefinition,
  type ModelField,
} from '../types';
import { graphBase } from './graph';
import { apiGraphDefinition } from '../http';
import type { ModelExpression } from './formula';

export interface ModelBase {
  sql: string;
  params: unknown[];
  columns: TableColumnInfo[];
  fields: Map<string, ModelField>;
  expressions?: Map<string, ModelExpression>;
}
export async function modelBase(
  definition: ModelDefinition,
  parameters: Record<string, unknown>,
  source: ModelSourceConnection,
): Promise<ModelBase> {
  const config = modelConfig(definition),
    allFields = modelFields(definition),
    fields = allFields
      .filter((field) => field.visible !== 0 && field.visible !== false)
      .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0));
  if (allFields.length && !fields.length)
    throw new BadRequestException('模型没有可见字段');
  if (definition.modelType === 'API') {
    const normalized = apiGraphDefinition(definition);
    const normalizedFields = modelFields(normalized);
    return graphBase(
      normalized,
      normalizedFields,
      normalizedFields
        .filter((field) => field.visible !== 0 && field.visible !== false)
        .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0)),
      parameters,
      source,
    );
  }
  if (definition.modelType !== 'SQL')
    return graphBase(definition, allFields, fields, parameters, source);
  const quote = (name: string) => analysisIdentifier(source.adapter.type, name);
  const text = String(
    definition.sqlContent ||
      definition.sqlStatement ||
      config.sqlContent ||
      config.sqlStatement ||
      '',
  );
  if (!text.trim()) throw new BadRequestException('模型尚未配置 SQL');
  const compiled = compileModelSql(text, parameters, source.adapter),
    sql = source.prepare(compiled.sql);
  if (!source.connection.describeQuery)
    throw new BadRequestException('当前数据库连接尚未提供查询字段元数据');
  let columns = await source.connection.describeQuery(
    `SELECT * FROM (${sql}\n) ${quote('__model_shape')} WHERE 1 = 0`,
    compiled.params,
  );
  if (new Set(columns.map((column) => column.name)).size !== columns.length)
    throw new BadRequestException('模型输出字段重复，请设置唯一字段名');
  const fieldMap = new Map(fields.map((field) => [field.fieldName, field]));
  if (definition.modelType === 'SQL' && fields.length) {
    const available = new Map(columns.map((column) => [column.name, column]));
    columns = fields.map((field) => {
      const actual = available.get(field.sourceField || field.fieldName);
      if (!actual)
        throw new BadRequestException(
          `SQL 结果中没有字段「${field.fieldName}」`,
        );
      return { ...actual, name: field.fieldName };
    });
    const projection = fields
      .map(
        (field) =>
          `${quote(field.sourceField || field.fieldName)} AS ${quote(field.fieldName)}`,
      )
      .join(', ');
    return {
      sql: `SELECT ${projection} FROM (${sql}\n) ${quote('__model_declared')}`,
      params: compiled.params,
      columns: columns.map((column) =>
        decorate(column, fieldMap.get(column.name)),
      ),
      fields: fieldMap,
    };
  }
  columns = columns.map((column) =>
    decorate(column, fieldMap.get(column.name)),
  );
  return { sql, params: compiled.params, columns, fields: fieldMap };
}
function decorate(
  column: TableColumnInfo,
  field?: ModelField,
): TableColumnInfo {
  return {
    ...column,
    ...(field
      ? {
          type: field.dataType || column.type,
          comment: field.fieldAlias || column.comment,
        }
      : {}),
  };
}
