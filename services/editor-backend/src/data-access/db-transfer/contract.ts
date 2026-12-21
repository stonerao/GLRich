import { BadRequestException } from '@nestjs/common';
import { z } from 'zod';
import {
  groupDefinitionSchema, modelConfig, modelDefinitionSchema, normalizeModelDefinition, parse,
  type ModelDefinition,
} from '../../data-model/types';
import { DB_TYPES } from '../db-types';

export const archiveVersion = 'glrich-db-sources/v1';
const text = (length: number) => z.string().trim().min(1).max(length);
export const codeKey = (code: string) => code.toLowerCase();

const connection = z.object({
  dbCode: text(100),
  dbName: text(100),
  dbType: z.enum(DB_TYPES),
  host: text(255),
  port: z.number().int().min(1).max(65535),
  username: z.string().min(1).max(100),
  database: z.string().min(1).max(100),
  remark: z.string().nullish(),
  status: z.union([z.literal(0), z.literal(1)]),
});
export const portableGroup = groupDefinitionSchema
  .pick({ groupName: true, description: true, sortOrder: true }).strip();
const portableModel = modelDefinitionSchema.omit({
  id: true, datasourceId: true, datasourceType: true, sourceType: true, groupId: true,
  shareType: true, sharedUserIds: true, version: true,
}).extend({
  modelCode: text(100),
  modelType: z.enum(['DETAIL', 'AGGREGATION', 'SQL']),
  groupName: text(100).optional(),
}).strip();
export const portableSource = z.object({
  sourceRef: text(100),
  connection,
  groups: z.array(portableGroup),
  models: z.array(portableModel),
});
export const exportRequest = z.object({
  ids: z.array(text(36)).min(1),
  includeModels: z.boolean().default(true),
});
export const previewRequest = z.object({
  package: z.object({ schemaVersion: z.literal(archiveVersion), sources: z.array(portableSource).min(1) }),
  strategy: z.enum(['SKIP', 'RENAME', 'OVERWRITE']),
});
export const applyRequest = previewRequest.extend({
  fingerprint: z.string().regex(/^[\da-f]{64}$/u),
  credentials: z.array(z.object({ sourceRef: text(100), password: z.string().min(1).max(255) })),
});
export type PackageRequest = z.infer<typeof previewRequest>;
export type PortableSource = z.infer<typeof portableSource>;
export type PortableModel = z.infer<typeof portableModel>;

function unique(values: string[], label: string) {
  if (new Set(values.map(codeKey)).size !== values.length)
    throw new BadRequestException(`${label}包含重复编码或名称`);
}

export function portableModelConfig(definition: ModelDefinition) {
  const { factTable, fields, tableRelations, dimensionTables, reactLayout, sqlContent, sqlStatement } = modelConfig(definition);
  return { factTable, fields, tableRelations, dimensionTables, reactLayout, sqlContent, sqlStatement };
}

export function normalizePackage(input: PackageRequest) {
  unique(input.package.sources.map(source => source.sourceRef), '来源配置');
  for (const source of input.package.sources) {
    unique(source.groups.map(group => group.groupName), '模型分组');
    unique(source.models.map(model => model.modelCode), '来源中的模型');
    const groups = new Set(source.groups.map(group => group.groupName));
    for (const model of source.models) {
      if (model.groupName && !groups.has(model.groupName))
        throw new BadRequestException(`模型「${model.modelName}」引用的分组缺失`);
      const definition = normalizeModelDefinition({ ...model, datasourceId: 'transfer-validation' });
      model.modelConfig = portableModelConfig(definition);
    }
  }
  return input;
}

export function exportPortableModel(input: ModelDefinition, groupName?: string) {
  return parse(portableModel, { ...input, modelConfig: portableModelConfig(input), groupName });
}
