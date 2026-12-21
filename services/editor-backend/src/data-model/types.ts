import { BadRequestException } from '@nestjs/common';
import { z } from 'zod';

export const aggregates = [
  'SUM',
  'AVG',
  'COUNT',
  'COUNT_DISTINCT',
  'MAX',
  'MIN',
] as const;
export const modelTypes = [
  { code: 'DETAIL', description: '明细模型' },
  { code: 'AGGREGATION', description: '统计模型' },
  { code: 'SQL', description: 'SQL 模型' },
  { code: 'API', description: 'API 模型' },
];
export const fieldTypes = [
  { code: 'DIMENSION', description: '维度' },
  { code: 'MEASURE', description: '度量' },
  { code: 'CALCULATED', description: '计算字段' },
];
export const aggregationTypes = [
  { code: 'NONE', description: '不聚合' },
  ...aggregates.map((code) => ({
    code,
    description: {
      SUM: '求和',
      AVG: '平均值',
      COUNT: '计数',
      COUNT_DISTINCT: '去重计数',
      MAX: '最大值',
      MIN: '最小值',
    }[code],
  })),
];
const name = z.string().trim().min(1).max(255);
const id = z.string().trim().min(1).max(100);
export const modelFieldSchema = z
  .object({
    fieldName: name,
    fieldAlias: z.string().max(255).optional(),
    fieldType: z.string().default('DIMENSION'),
    dataType: z.string().optional(),
    sourceTable: z.string().optional(),
    sourceField: z.string().optional(),
    calculationExpression: z.string().optional(),
    aggregationType: z.enum([...aggregates, 'NONE']).optional(),
    isCalculated: z.union([z.number(), z.boolean()]).optional(),
    formatPattern: z.string().optional(),
    visible: z.union([z.number(), z.boolean()]).optional(),
    sortOrder: z.number().optional(),
  })
  .passthrough();
export const modelDefinitionSchema = z
  .object({
    id: id.optional(),
    modelName: z.string().trim().min(1).max(100),
    modelCode: z.string().trim().max(100).optional(),
    modelType: z.enum(['DETAIL', 'AGGREGATION', 'SQL', 'API']),
    datasourceId: id,
    datasourceType: z.string().optional(),
    sourceType: z.string().optional(),
    databaseName: z.string().optional(),
    groupId: z.string().max(100).nullable().optional(),
    description: z.string().optional(),
    modelConfig: z
      .union([z.string(), z.record(z.string(), z.unknown())])
      .optional(),
    sqlContent: z.string().optional(),
    sqlStatement: z.string().optional(),
    sqlParameters: z
      .union([z.string(), z.array(z.record(z.string(), z.unknown()))])
      .optional(),
    factTable: z.string().optional(),
    dimensionTables: z
      .union([z.string(), z.array(z.record(z.string(), z.unknown()))])
      .optional(),
    tableRelations: z.array(z.record(z.string(), z.unknown())).optional(),
    fields: z.array(modelFieldSchema).optional(),
    shareType: z.enum(['PRIVATE', 'PUBLIC', 'CUSTOM']).default('PRIVATE'),
    sharedUserIds: z.array(id).optional(),
    status: z.union([z.literal(0), z.literal(1)]).default(1),
    version: z.number().int().positive().optional(),
    enableCache: z.union([z.literal(0), z.literal(1)]).default(0),
    cacheDuration: z.number().int().min(0).max(86400).default(300),
  })
  .passthrough();
export const groupDefinitionSchema = z
  .object({
    id: id.optional(),
    groupName: z.string().trim().min(1).max(100),
    datasourceId: id,
    description: z.string().optional(),
    sortOrder: z.number().int().default(0),
  })
  .passthrough();
export const modelQuerySchema = z.object({
  selectFields: z.array(name).max(1000).optional(),
  filters: z
    .array(
      z.object({
        field: name,
        operator: z.string(),
        value: z.unknown().optional(),
        dataType: z.string().optional(),
        logic: z.enum(['AND', 'OR']).optional(),
      }),
    )
    .optional(),
  orderBy: z
    .array(
      z.object({
        field: name,
        direction: z.enum(['ASC', 'DESC']),
        priority: z.number().optional(),
      }),
    )
    .optional(),
  pagination: z
    .object({
      page: z.number().int().min(1).default(1),
      pageSize: z.number().int().min(1).max(10000).default(100),
      countTotal: z.boolean().optional(),
      offset: z.number().int().min(0).optional(),
      limit: z.number().int().min(1).max(10000).optional(),
    })
    .optional(),
  parameters: z.record(z.string(), z.unknown()).optional(),
  fieldAliasMap: z.record(z.string(), z.string()).optional(),
  selectFieldsAlias: z.record(z.string(), z.string()).optional(),
  groupBy: z.array(name).optional(),
  aggregations: z
    .array(
      z.object({
        field: name,
        function: z.enum(aggregates),
        alias: z.string().optional(),
      }),
    )
    .optional(),
  useCache: z.boolean().optional(),
});
export type ModelDefinition = z.infer<typeof modelDefinitionSchema>;
export type ModelField = z.infer<typeof modelFieldSchema>;
export type ModelQuery = z.infer<typeof modelQuerySchema>;
export type GroupDefinition = z.infer<typeof groupDefinitionSchema>;
export function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success)
    throw new BadRequestException(
      result.error.issues
        .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
        .join('；'),
    );
  return result.data;
}
export function record(value: unknown): Record<string, any> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, any>)
    : {};
}
export function jsonValue(value: unknown, label: string): unknown {
  if (typeof value !== 'string') return value;
  if (!value.trim()) return undefined;
  try {
    return JSON.parse(value);
  } catch {
    throw new BadRequestException(`${label} 不是有效 JSON`);
  }
}
export function modelConfig(definition: ModelDefinition) {
  return record(jsonValue(definition.modelConfig, '模型配置'));
}
export function modelGraph(definition: ModelDefinition) {
  const config = modelConfig(definition);
  return {
    table: String(definition.factTable || config.factTable || '').trim(),
    relations: jsonValue(definition.dimensionTables, '维度关联') ?? definition.tableRelations ?? config.tableRelations ?? config.dimensionTables ?? [],
  };
}
export function modelFields(definition: ModelDefinition): ModelField[] {
  const value = definition.fields ?? modelConfig(definition).fields;
  return value === undefined ? [] : parse(z.array(modelFieldSchema), value);
}
export function normalizeModelDefinition(
  input: unknown,
  previous?: ModelDefinition,
): ModelDefinition {
  const raw = record(input), merged = { ...previous, ...raw };
  // 分类归属由目录接口保存，模型编辑表单可能携带较早的分类值。
  delete merged.categoryId;
  if (Object.hasOwn(raw, 'sqlStatement')) merged.sqlContent = raw.sqlStatement;
  else if (Object.hasOwn(raw, 'sqlContent')) merged.sqlStatement = raw.sqlContent;
  const definition = parse(modelDefinitionSchema, merged);
  const fields = modelFields(definition);
  jsonValue(definition.modelConfig, '模型配置');
  jsonValue(definition.sqlParameters, 'SQL 参数');
  jsonValue(definition.dimensionTables, '维度关联');
  if (new Set(fields.map((field) => field.fieldName)).size !== fields.length)
    throw new BadRequestException('模型字段名不能重复');
  return definition;
}
