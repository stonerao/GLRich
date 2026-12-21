/**
 * Harness 契约 schema 入口（自包含单文件）。
 *
 * 为什么是单文件：本包是 ESM（`type: module`），NodeNext 下内部导入必须带
 * `.js` 扩展名；而 Jest 通过 ts-jest 以 CJS 运行测试时，无法解析指向源码的
 * `./x.js`（磁盘上是 `x.ts`）。全局剥离 `.js` 的 moduleNameMapper 会误伤
 * zod 自身的内部 require，所以这里直接消除内部相对导入，从根上避免问题。
 *
 * 内容分两段：
 *   一、Wire / Domain 双纪律与 JSON Schema 转换（原 wire.ts）
 *   二、消息契约（原 message.ts）
 */
import { z } from 'zod';

export const codeEditBlocks = {
  blueprintAction: {
    title: '蓝图自定义代码',
    format: '一个接收事件上下文的函数表达式，可使用 async。',
    parameters: 'event、mouseEvent、data、meta、getEventValue、currentComponentId、currentComponent、getComponent、runtimeApi、chartEditStore、componentsMap、executeW3DCommand、listW3DComponents、getW3DSceneInfo。',
    result: '按事件执行动作，需要异步操作时可返回 Promise。',
    example: 'async ({ currentComponent }) => {\n  currentComponent?.api?.setVisibility?.(false);\n}',
  },
  baseEvent: {
    title: '基础事件',
    format: '只填写函数体，外层异步事件函数由编辑器提供。',
    parameters: 'mouseEvent、components、chartEditStore、sourceComponentId。',
    result: '执行当前事件的逻辑，可使用 await。',
    example: 'if (!sourceComponentId) return;\nconsole.log(sourceComponentId);',
  },
  lifecycleEvent: {
    title: '高级生命周期',
    format: '只填写函数体，外层生命周期函数由编辑器提供。',
    parameters: 'e、components、node_modules，以及运行时已声明的 echarts。',
    result: '执行当前生命周期阶段允许的逻辑。',
    example: 'if (!e) return;\nconsole.log(e);',
  },
  dataFilter: {
    title: '二维数据处理脚本',
    format: '只填写同步函数体，通过 return 返回组件所需的数据。',
    parameters: 'data 是整理后的数据，res 是完整响应。',
    result: '返回处理后的数据，保留组件需要的数据结构。',
    example: 'if (!Array.isArray(data)) return data;\nreturn data.filter(item => item != null);',
  },
} as const;

export const codeEditScopeSchema = z.enum(['selection', 'insert', 'document']);
export const codeEditRequestSchema = z.strictObject({
  block: z.enum(['blueprintAction', 'baseEvent', 'lifecycleEvent', 'dataFilter']),
  prompt: z.string().trim().min(1).max(2000),
  source: z.string().max(16000),
  scope: codeEditScopeSchema,
  start: z.number().int().nonnegative(),
  end: z.number().int().nonnegative(),
  event: z.string().max(100).optional(),
  previousReplacement: z.string().max(16000).optional(),
  references: z.strictObject({ component: z.string().min(1).max(150).optional(), scene: z.string().min(1).max(150).optional() }).optional(),
}).refine(({ source, scope, start, end }) => end <= source.length && start <= end && (
  scope === 'document' ? start === 0 && end === source.length : scope === 'selection' ? start < end : start === end
), '编辑范围无效');

export const codeEditResultSchema = z.discriminatedUnion('status', [
  z.strictObject({ status: z.literal('edit'), replacement: z.string().max(16000), explanation: z.string().trim().min(1).max(500) }),
  z.strictObject({ status: z.literal('clarify'), question: z.string().trim().min(1).max(500) }),
]);

export type CodeEditRequest = z.infer<typeof codeEditRequestSchema>;
export type CodeEditResult = z.infer<typeof codeEditResultSchema>;

export const cliProjectIdSchema = z.string().uuid().transform((value) => value.toLowerCase());
export const cliDataModelIdSchema = z.string().trim().min(1).max(100);
const cliDataFieldSchema = z.string().trim().min(1).max(255);
const cliDataScalar = z.union([z.string().max(4096), z.number(), z.boolean(), z.null()]);
const cliDataParameters = z.record(z.string().min(1).max(128), cliDataScalar).optional();
const cliRevisionHash = z.string().regex(/^[0-9a-f]{64}$/);
const cliDataModelVersion = z.number().int().positive();
export const cliDataSourceKindSchema = z.enum(['db', 'file', 'access', 'httpSource']);
export const cliManagedDataSourceKindSchema = z.enum(['db', 'file', 'httpSource']);
const cliDataSourceMetadata = {
  name: z.string().trim().min(1).max(100),
  remark: z.string().max(4096).optional(),
};
export const cliDataSourceCreateSchema = z.strictObject({
  kind: z.literal('httpSource'), operationId: cliProjectIdSchema, definition: z.strictObject(cliDataSourceMetadata),
});
export const cliDbProfileIdSchema = z.string().regex(/^[a-z][a-z0-9_-]{0,63}$/);
const cliDbProfileSelection = { profileId: cliDbProfileIdSchema, profileRevision: cliRevisionHash };
export const cliDbSourceCreateSchema = z.strictObject({
  ...cliDataSourceMetadata, ...cliDbProfileSelection, operationId: cliProjectIdSchema,
});
export const cliDbSourceConnectionPlanSchema = z.strictObject({
  action: z.literal('db-source.configure'), projectId: cliProjectIdSchema, sourceId: cliProjectIdSchema,
  expectedRevision: cliRevisionHash, ...cliDbProfileSelection,
});
const cliFileSourceUploadFields = {
  sha256: cliRevisionHash,
  fileName: z.string().min(1).max(255).regex(/^[^/\\\p{Cc}]+$/u),
  hasHeader: z.enum(['true', 'false']).default('true'),
  encoding: z.enum(['utf-8', 'utf-16le', 'utf-16be', 'gb18030']).default('utf-8'),
  delimiter: z.enum([',', ';', 'tab', '|']).optional(),
};
export const cliFileSourceImportSchema = z.strictObject({
  ...cliDataSourceMetadata, ...cliFileSourceUploadFields, operationId: cliProjectIdSchema,
});
const cliFileSourceUpdateFields = {
  ...cliFileSourceUploadFields,
  expectedVersion: z.string().regex(/^[1-9][0-9]{0,9}$/).transform(Number),
  mode: z.enum(['append', 'replace']),
  mapping: z.string().max(1024 * 1024).optional(),
  backup: z.literal('true').optional(),
};
export const cliFileSourceUpdateSchema = z.discriminatedUnion('intent', [
  z.strictObject({ ...cliFileSourceUpdateFields, intent: z.literal('plan') }),
  z.strictObject({ ...cliFileSourceUpdateFields, intent: z.literal('apply'), operationId: cliProjectIdSchema, planHash: cliRevisionHash,
    approvalId: cliProjectIdSchema.optional() }),
]);
const cliFileColumnTypeSchema = z.discriminatedUnion('dataType', [
  z.strictObject({ dataType: z.enum(['INT', 'BIGINT', 'TEXT', 'DATE', 'DATETIME']) }),
  z.strictObject({ dataType: z.literal('VARCHAR'), maxLength: z.number().int().min(1).max(1000) }),
  z.strictObject({ dataType: z.literal('DECIMAL'), precision: z.number().int().min(2).max(65), scale: z.number().int().min(0).max(30) }),
]);
const cliFileFieldName = z.string().min(1).max(64);
export const cliFileSourceMappingSchema = z.strictObject({
  sheets: z.array(z.strictObject({
    tableName: z.string().min(1).max(64).regex(/^[a-zA-Z0-9_]+$/),
    sheetIndex: z.number().int().min(0).max(31),
    columns: z.array(z.strictObject({ field: cliFileFieldName, columnIndex: z.number().int().min(0).max(255), type: cliFileColumnTypeSchema.optional() })).min(1).max(256),
    dropFields: z.array(cliFileFieldName).min(1).max(255).optional(),
  })).min(1).max(32),
});
export const cliDataSourceUpdateSchema = z.strictObject({
  kind: cliManagedDataSourceKindSchema, operationId: cliProjectIdSchema, expectedRevision: cliRevisionHash,
  changes: z.strictObject({ ...cliDataSourceMetadata, name: cliDataSourceMetadata.name.optional() })
    .refine((value) => Object.keys(value).length > 0, '请提供待更新的来源资料').meta({ minProperties: 1 }),
});
export const cliModelSourceKindSchema = z.enum(['db', 'file']);
const cliModelGraphSchema = z.strictObject({
  type: z.enum(['DETAIL', 'AGGREGATION']).default('DETAIL'),
  sourceId: cliDataModelIdSchema,
  sourceKind: cliModelSourceKindSchema,
  table: cliDataFieldSchema,
  joins: z.array(z.strictObject({
    table: cliDataFieldSchema, column: cliDataFieldSchema, factColumn: cliDataFieldSchema,
    type: z.enum(['INNER', 'LEFT']).default('LEFT'),
  })).max(8).default([]),
  fields: z.array(z.strictObject({
    column: cliDataFieldSchema,
    table: cliDataFieldSchema.optional(),
    name: cliDataFieldSchema.optional(),
    label: z.string().trim().max(255).optional(),
    role: z.enum(['DIMENSION', 'MEASURE']).optional(),
    aggregation: z.enum(['SUM', 'AVG', 'COUNT', 'COUNT_DISTINCT', 'MAX', 'MIN']).optional(),
  })).min(1).max(50),
});
const cliDataModelMetadata = {
  name: z.string().trim().min(1).max(100),
  description: z.string().trim().max(1000).optional(),
  enabled: z.boolean().optional(),
};
export const cliDataModelCreateSchema = z.strictObject({
  operationId: cliProjectIdSchema,
  definition: z.strictObject({ ...cliDataModelMetadata, graph: cliModelGraphSchema }),
});
export const cliDataModelUpdateSchema = z.strictObject({
  operationId: cliProjectIdSchema, expectedVersion: cliDataModelVersion,
  changes: z.strictObject({ ...cliDataModelMetadata, name: cliDataModelMetadata.name.optional() })
    .refine((value) => Object.keys(value).length > 0, '请提供待更新的模型资料').meta({ minProperties: 1 }),
});
export const cliDataModelGraphPlanSchema = z.strictObject({
  action: z.literal('data-model.update-graph'), projectId: cliProjectIdSchema, modelId: cliDataModelIdSchema,
  expectedVersion: cliDataModelVersion,
  changes: z.strictObject({
    ...cliDataModelMetadata, name: cliDataModelMetadata.name.optional(), graph: cliModelGraphSchema,
  }),
});
export const cliModelQueryParameterNameSchema = z.string().max(64).regex(/^(?!(?:__proto__|constructor|prototype)$)[A-Za-z_][A-Za-z0-9_]*$/);
export const cliModelQueryParametersSchema = z.array(z.strictObject({
  name: cliModelQueryParameterNameSchema,
  type: z.enum(['STRING', 'NUMBER', 'INTEGER', 'BOOLEAN', 'DATE', 'DATETIME', 'JSON']).default('STRING'),
  required: z.boolean().default(false),
  defaultValue: cliDataScalar.optional(),
})).max(24).default([]);
const cliQueryFieldOptions = {
  name: cliDataFieldSchema.optional(),
  label: z.string().trim().max(255).optional(),
  role: z.enum(['DIMENSION', 'MEASURE']).optional(),
  visible: z.boolean().optional(),
};
export const cliModelResponsePathSchema = z.string().max(255)
  .regex(/^[\p{L}\p{N}_-]+(?:\.[\p{L}\p{N}_-]+)*$/u);
const cliModelQueryDefinition = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.literal('SQL'), sourceId: cliDataModelIdSchema, sourceKind: cliModelSourceKindSchema,
    statement: z.string().trim().min(1).max(64 * 1024), parameters: cliModelQueryParametersSchema,
    fields: z.array(z.strictObject({ column: cliDataFieldSchema, ...cliQueryFieldOptions })).min(1).max(50),
  }),
  z.strictObject({
    type: z.literal('API'), endpointId: cliDbProfileIdSchema, endpointRevision: cliRevisionHash,
    parameters: cliModelQueryParametersSchema,
    fields: z.array(z.strictObject({ path: cliModelResponsePathSchema, ...cliQueryFieldOptions })).min(1).max(50),
  }),
]);
export const cliDataModelQueryCreateSchema = z.strictObject({
  operationId: cliProjectIdSchema, definition: z.strictObject({ ...cliDataModelMetadata, query: cliModelQueryDefinition }),
});
export const cliDataModelQueryPlanSchema = z.strictObject({
  action: z.literal('data-model.configure-query'), projectId: cliProjectIdSchema, modelId: cliDataModelIdSchema,
  expectedVersion: cliDataModelVersion,
  changes: z.strictObject({ ...cliDataModelMetadata, name: cliDataModelMetadata.name.optional(), query: cliModelQueryDefinition }),
});
const cliDataAccessTable = z.strictObject({
  sourceKind: cliModelSourceKindSchema,
  sourceId: cliProjectIdSchema,
  name: cliDataFieldSchema,
  fields: z.array(z.strictObject({ column: cliDataFieldSchema, alias: cliDataFieldSchema.optional() })).min(1).max(50),
  parameters: z.array(z.strictObject({ column: cliDataFieldSchema, required: z.boolean().default(false) })).max(12).default([]),
});
const cliDataAccessSettings = {
  name: z.string().trim().min(1).max(100),
  remark: z.string().trim().max(1000).optional(),
  resultType: z.enum(['list', 'object']).optional(),
};
export const cliDataAccessCreateSchema = z.strictObject({
  operationId: cliProjectIdSchema,
  definition: z.strictObject({ ...cliDataAccessSettings, table: cliDataAccessTable }),
});
export const cliDataAccessUpdatePlanSchema = z.strictObject({
  action: z.literal('data-access.update'), projectId: cliProjectIdSchema, accessId: cliProjectIdSchema,
  expectedRevision: cliRevisionHash,
  changes: z.strictObject({
    ...cliDataAccessSettings, name: cliDataAccessSettings.name.optional(),
    enabled: z.boolean().optional(), table: cliDataAccessTable.optional(),
  }).refine(value => Object.keys(value).length > 0, '请提供待更新的接入配置').meta({ minProperties: 1 }),
});
const cliDataAccessQueryDefinition = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.literal('SQL'), sourceId: cliProjectIdSchema, statement: z.string().trim().min(1).max(16 * 1024),
    parameters: cliModelQueryParametersSchema,
    fields: z.array(z.strictObject({ column: cliDataFieldSchema, alias: cliDataFieldSchema.optional() })).min(1).max(50),
  }),
  z.strictObject({
    type: z.literal('HTTP'), endpointId: cliDbProfileIdSchema, endpointRevision: cliRevisionHash,
    parameters: cliModelQueryParametersSchema,
    fields: z.array(z.strictObject({ path: cliModelResponsePathSchema, alias: cliDataFieldSchema.optional() })).min(1).max(50),
  }),
]);
export const cliDataAccessQueryCreateSchema = z.strictObject({
  operationId: cliProjectIdSchema, definition: z.strictObject({ ...cliDataAccessSettings, query: cliDataAccessQueryDefinition }),
});
export const cliDataAccessQueryPlanSchema = z.strictObject({
  action: z.literal('data-access.configure-query'), projectId: cliProjectIdSchema, accessId: cliProjectIdSchema,
  expectedRevision: cliRevisionHash,
  changes: z.strictObject({ ...cliDataAccessSettings, name: cliDataAccessSettings.name.optional(),
    enabled: z.boolean().optional(), query: cliDataAccessQueryDefinition }),
});
export const cliDataAccessExecuteSchema = z.strictObject({
  expectedRevision: cliRevisionHash, parameters: cliDataParameters,
});
export const cliDataQuerySchema = z.strictObject({
  expectedVersion: cliDataModelVersion,
  selectFields: z.array(cliDataFieldSchema).min(1).max(50),
  filters: z.array(z.strictObject({
    field: cliDataFieldSchema,
    operator: z.enum(['EQ', 'NE', 'GT', 'GTE', 'LT', 'LTE', 'CONTAINS', 'IN', 'NOT_IN', 'BETWEEN', 'IS_NULL', 'IS_NOT_NULL']),
    value: z.union([cliDataScalar, z.array(cliDataScalar).max(100)]).optional(),
    logic: z.enum(['AND', 'OR']).optional(),
  })).max(20).optional(),
  orderBy: z.array(z.strictObject({ field: cliDataFieldSchema, direction: z.enum(['ASC', 'DESC']) })).max(8).optional(),
  parameters: cliDataParameters,
  page: z.number().int().min(1).max(10000).default(1),
  limit: z.number().int().min(1).max(100).default(20),
});
export const cliAssetIdSchema = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
export const cliAssetKindSchema = z.enum(['model', 'resource']);
export const cliAssetScopeSchema = z.enum(['project', 'public', 'all']);
export const cliAssetRenameSchema = z.strictObject({
  operationId: cliProjectIdSchema,
  kind: cliAssetKindSchema,
  name: z.string().trim().min(1).max(120),
  expectedName: z.string().max(255).optional(),
});
export const cliAssetDeletePlanSchema = z.strictObject({
  action: z.literal('asset.delete'),
  projectId: cliProjectIdSchema,
  assetId: cliAssetIdSchema,
  kind: cliAssetKindSchema,
});
const cliModelReferenceSchema = z.strictObject({
  id: cliAssetIdSchema,
  version: z.string().regex(/^(?:[A-Za-z0-9_-]{1,64}|legacy-[a-f0-9]{64})$/),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  scope: z.literal('public').optional(),
});
export type CliModelReference = z.infer<typeof cliModelReferenceSchema>;
export const cliResourceReferenceSchema = z.strictObject({
  kind: z.literal('resource'), resourceId: cliAssetIdSchema,
  version: cliModelReferenceSchema.shape.version, sha256: cliModelReferenceSchema.shape.sha256, role: z.literal('file'),
});
export type CliResourceReference = z.infer<typeof cliResourceReferenceSchema>;
export const cliModelUploadSchema = z.strictObject({
  operationId: cliProjectIdSchema,
  name: z.string().trim().min(1).max(100),
});
export const cliResourceTypeSchema = z.enum(['image', 'video', 'texture', 'hdr', 'geojson', 'splat', 'font']);
export const cliResourceUploadSchema = z.strictObject({
  operationId: cliProjectIdSchema,
  name: z.string().trim().min(1).max(120),
  type: cliResourceTypeSchema,
});
const cliLayerNameSchema = z.string().trim().min(1).max(12);
const cliLayerRefSchema = z.string().regex(/^[A-Za-z][A-Za-z0-9_-]{0,39}$/);
const cliLayerTargetSchema = z.union([
  z.strictObject({ id: z.string().min(1).max(128) }),
  z.strictObject({ name: z.string().min(1).max(128) }),
  z.strictObject({ ref: cliLayerRefSchema }),
]);
export const cliLayerRenameSchema = z.strictObject({
  op: z.literal('page.component.rename'),
  target: cliLayerTargetSchema,
  name: cliLayerNameSchema,
});
export const cliLayerPatchSchema = z.strictObject({
  hidden: z.boolean().optional(),
  opacity: z.number().min(0).max(1).optional(),
  text: z.string().max(6000).optional(),
  layer: z.number().int().nonnegative().optional(),
});
export const cliLayerUpdateSchema = z.strictObject({
  op: z.literal('page.component.update'),
  target: cliLayerTargetSchema,
  patch: cliLayerPatchSchema,
});
export const cliLayerSetLockedSchema = z.strictObject({
  op: z.literal('page.component.set-locked'),
  target: cliLayerTargetSchema,
  locked: z.boolean(),
});
export const cliLayerAddSchema = z.strictObject({
  op: z.literal('page.component.add'),
  componentType: z.string().min(1).max(80),
  name: cliLayerNameSchema.optional(),
  ref: cliLayerRefSchema.optional(),
  position: z.strictObject({ x: z.number(), y: z.number() }).optional(),
});
const cliLayerTargets = z.array(cliLayerTargetSchema).min(1).max(50);
export const cliLayerCopySchema = z.strictObject({
  op: z.literal('page.component.copy'), targets: cliLayerTargets, ref: cliLayerRefSchema.optional(),
  offset: z.strictObject({ x: z.number(), y: z.number() }).optional(),
  targetLayer: z.number().int().min(0).max(10000).optional(),
}).refine(operation => !operation.ref || operation.targets.length === 1, '批内引用需要唯一的复制目标');
export const cliLayerRemoveSchema = z.strictObject({ op: z.literal('page.component.remove'), targets: cliLayerTargets });
export const cliLayerOrderSchema = z.strictObject({
  op: z.literal('page.component.reorder'), targets: cliLayerTargets, order: z.enum(['front', 'back', 'forward', 'backward']),
});
export const cliLayerGroupSchema = z.strictObject({
  op: z.literal('page.component.group'), targets: cliLayerTargets.min(2),
  name: cliLayerNameSchema.optional(), ref: cliLayerRefSchema.optional(), container: z.boolean().default(false),
});
export const cliLayerUngroupSchema = z.strictObject({ op: z.literal('page.component.ungroup'), targets: cliLayerTargets });
export const cliLayerReparentSchema = z.strictObject({
  op: z.literal('page.component.reparent'), targets: cliLayerTargets, parent: cliLayerTargetSchema.nullable(),
});
export const cliLayerPlaceSchema = z.strictObject({
  op: z.literal('page.component.place'), targets: cliLayerTargets, anchor: cliLayerTargetSchema, position: z.enum(['before', 'after']),
});
export const cliLayerResolutionSchema = z.string().min(1).max(128);
const cliResolutionTarget = z.union([cliLayerResolutionSchema, z.strictObject({ ref: cliLayerRefSchema })]);
const cliGeometryResolution = { resolution: cliResolutionTarget.optional() };
export const cliLayerRectSchema = z.strictObject({
  op: z.literal('page.component.set-rect'), target: cliLayerTargetSchema,
  rect: z.strictObject({
    x: z.number().optional(), y: z.number().optional(), w: z.number().min(1).optional(), h: z.number().min(1).optional(),
  }).refine(rect => Object.keys(rect).length > 0, { message: '请指定至少一个位置或尺寸字段' }),
  ...cliGeometryResolution,
});
export const cliLayerMoveSchema = z.strictObject({
  op: z.literal('page.component.move'), targets: cliLayerTargets, dx: z.number(), dy: z.number(), ...cliGeometryResolution,
});
export const cliLayerAlignSchema = z.strictObject({
  op: z.literal('page.component.align'), targets: cliLayerTargets,
  alignment: z.enum(['left', 'center', 'right', 'top', 'middle', 'bottom']), to: z.enum(['selection', 'canvas']),
  ...cliGeometryResolution,
});
export const cliLayerDistributeSchema = z.strictObject({
  op: z.literal('page.component.distribute'), targets: cliLayerTargets.min(3), axis: z.enum(['x', 'y']), ...cliGeometryResolution,
});
export const cliPageStructureSchema = z.discriminatedUnion('op', [
  cliLayerCopySchema, cliLayerRemoveSchema,
  cliLayerOrderSchema, cliLayerGroupSchema, cliLayerUngroupSchema, cliLayerReparentSchema, cliLayerPlaceSchema,
  cliLayerRectSchema, cliLayerMoveSchema, cliLayerAlignSchema, cliLayerDistributeSchema,
]);
export type CliPageStructureOperation = z.infer<typeof cliPageStructureSchema>;
const cliVariableNameSchema = z.string().trim().regex(/^[a-zA-Z_][a-zA-Z0-9_]{0,49}$/);
const cliVariableTargetSchema = z.union([
  z.strictObject({ id: z.string().min(1).max(128) }),
  z.strictObject({ name: cliVariableNameSchema }),
  z.strictObject({ ref: cliLayerRefSchema }),
]);
const cliVariableFields = z.strictObject({
  name: cliVariableNameSchema,
  type: z.enum(['number', 'boolean', 'string', 'array', 'object', 'vector2', 'vector3']),
  value: z.json().optional(),
  defaultValue: z.json().optional(),
  group: z.string().trim().max(120).optional(),
  description: z.string().max(1000).optional(),
});
const variableDraftDetails = cliVariableFields.pick({ type: true, group: true, description: true }).extend({ name: z.string().max(120) });
const variableDraftClarification = z.strictObject({ status: z.literal('clarify'), question: z.string().trim().min(1).max(500) });
export const variableDraftPromptLimit = 18000;
const variableDraftValueReference = z.discriminatedUnion('source', [
  z.strictObject({ source: z.literal('prompt'), text: z.string().min(1).max(variableDraftPromptLimit) }),
  z.strictObject({ source: z.literal('data'), block: z.string().min(1), path: z.array(z.union([z.string(), z.number().int().nonnegative()])).optional() }),
]);
export const variableDraftRequestSchema = z.strictObject({
  prompt: z.string().trim().min(1).max(variableDraftPromptLimit),
  sample: z.string().max(16000).optional(),
}).refine(({ prompt, sample }) => prompt.length + (sample?.length ?? 0) <= variableDraftPromptLimit);
export const variableDraftModelSchema = z.discriminatedUnion('status', [
  variableDraftClarification,
  z.strictObject({ status: z.literal('draft'), variables: z.array(variableDraftDetails.extend({
    valueRef: variableDraftValueReference.optional(), defaultValueRef: variableDraftValueReference.optional(),
  })).min(1) }),
]);
const variableDraftSchema = variableDraftDetails.extend({ value: z.json(), defaultValue: z.json().optional() });
export const variableDraftResultSchema = z.discriminatedUnion('status', [
  variableDraftClarification,
  z.strictObject({ status: z.literal('draft'), variables: z.array(variableDraftSchema).min(1) }),
]);
export type VariableDraftRequest = z.infer<typeof variableDraftRequestSchema>;
export type VariableDraftResult = z.infer<typeof variableDraftResultSchema>;
export type VariableDraft = z.infer<typeof variableDraftSchema>;

const dataDraftName = z.string().trim().min(1).max(255);
export const DATA_DRAFT_MAX_TEXT_LENGTH = 60000;
export const DATA_DRAFT_MAX_IMAGES = 3;
export const DATA_DRAFT_MAX_IMAGE_BYTES = 4 * 1024 * 1024;
export const dataDraftImageTypes = ['image/png', 'image/jpeg', 'image/webp'] as const;
const dataDraftInput = z.string().trim().max(DATA_DRAFT_MAX_TEXT_LENGTH);
const dataDraftDocument = dataDraftInput.min(1);
const dataDraftField = z.object({ name: dataDraftName, alias: dataDraftName.optional() });
const dataDraftColumn = z.object({ name: dataDraftName, type: dataDraftName.optional() });
const dataDraftOperators = ['=', '!=', '>', '>=', '<', '<='] as const;
const dataDraftLabel = { label: dataDraftName };
const dataDraftStep = { ...dataDraftLabel, input: dataDraftName };
const dataDraftSourceSchema = z.discriminatedUnion('type', [
  z.object({ ...dataDraftLabel, type: z.literal('existing'), ref: dataDraftName }),
  z.object({ ...dataDraftLabel, type: z.literal('http'), document: dataDraftDocument }),
  z.object({ ...dataDraftLabel, type: z.literal('table'), source: dataDraftName, table: dataDraftName }),
  z.object({ ...dataDraftLabel, type: z.literal('webhook'), responsePath: z.string().max(255).optional(),
    primaryKey: dataDraftName.optional(), fields: dataDraftColumn.array().max(100).optional() }),
]);
const dataDraftStepSchema = z.discriminatedUnion('type', [
  z.object({ ...dataDraftLabel, type: z.literal('join'), left: dataDraftName, right: dataDraftName,
    joinType: z.enum(['inner', 'left', 'right', 'full']), conditions: z.object({
      leftField: dataDraftName, rightField: dataDraftName, operator: z.enum(dataDraftOperators),
    }).array().min(1).max(20) }),
  z.object({ ...dataDraftLabel, type: z.literal('union'), inputs: dataDraftName.array().min(2).max(16), alignFields: z.boolean().optional() }),
  z.object({ ...dataDraftStep, type: z.literal('filter'), conditions: z.object({ field: dataDraftName,
    operator: z.enum([...dataDraftOperators, 'contains', 'in', 'not-empty']), value: z.json().optional(), valueParam: dataDraftName.optional(),
  }).array().min(1).max(20) }),
  z.object({ ...dataDraftStep, type: z.literal('map'), fields: z.object({
    source: dataDraftName, target: dataDraftName, defaultValue: z.json().optional(),
  }).array().min(1).max(100) }),
  z.object({ ...dataDraftStep, type: z.literal('sortLimit'), sortBy: dataDraftName.optional(), order: z.enum(['asc', 'desc']).optional(),
    limit: z.number().int().min(1).max(50000).optional(), offset: z.number().int().nonnegative().optional() }),
  z.object({ ...dataDraftStep, type: z.literal('aggregate'), groupFields: dataDraftName.array().max(100), metrics: z.object({
    source: dataDraftName, target: dataDraftName, func: z.enum(['sum', 'count', 'avg', 'min', 'max']),
  }).array().max(100) }),
]);
const dataDraftParameter = z.object({ name: z.string().regex(/^[A-Za-z_]\w*$/).max(100), type: z.enum(['STRING', 'NUMBER', 'BOOLEAN', 'DATE', 'DATETIME']),
  required: z.boolean().optional(), description: z.string().max(500).optional(), defaultValue: z.union([z.string(), z.number(), z.boolean(), z.null()]).optional() });
export const dataDraftRequestSchema = z.object({
  mode: z.enum(['http', 'table', 'sql', 'graph', 'pipeline']), input: dataDraftInput,
  imageDataUrls: z.string().max('data:image/jpeg;base64,'.length + Math.ceil(DATA_DRAFT_MAX_IMAGE_BYTES / 3) * 4)
    .regex(/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/).array().max(DATA_DRAFT_MAX_IMAGES).optional(),
  context: z.object({ dialect: dataDraftName.optional(), tables: z.object({ name: dataDraftName, fields: dataDraftColumn.array().max(100) }).array().max(12).optional(),
    sources: z.object({ name: dataDraftName, type: dataDraftName, fields: dataDraftName.array().max(100) }).array().max(16).optional(),
    connections: z.object({ name: dataDraftName, type: z.enum(['db', 'file']), tables: dataDraftName.array().max(150) }).array().max(20).optional(),
    parameters: dataDraftName.array().max(100).optional(), aggregate: z.boolean().optional(),
  }).optional(),
}).refine(request => Boolean(request.input || request.imageDataUrls?.length), { path: ['input'], message: '请填写需求或粘贴图片' });
export const dataDraftResultSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('question'), question: z.string().trim().min(1).max(1000) }),
  z.object({ kind: z.literal('http'), document: dataDraftDocument }),
  z.object({ kind: z.literal('table'), name: dataDraftName.optional(), table: dataDraftName, fields: dataDraftField.array().max(100).optional() }),
  z.object({ kind: z.literal('sql'), name: dataDraftName.optional(), sql: z.string().trim().min(1).max(12000), parameters: dataDraftParameter.array().max(50).optional() }),
  z.object({ kind: z.literal('graph'), name: dataDraftName.optional(), table: dataDraftName,
    fields: dataDraftField.extend({ table: dataDraftName.optional(), aggregation: z.enum(['NONE', 'SUM', 'AVG', 'COUNT', 'COUNT_DISTINCT', 'MIN', 'MAX']).optional() }).array().max(100).optional(),
    relations: z.object({ from: dataDraftName, to: dataDraftName, left: dataDraftName, right: dataDraftName, join: z.enum(['LEFT', 'INNER', 'RIGHT']) }).array().max(11).optional(),
  }),
  z.object({ kind: z.literal('pipeline'), name: dataDraftName.optional(), sources: dataDraftSourceSchema.array().min(1).max(16),
    steps: dataDraftStepSchema.array().max(16).optional(), output: dataDraftName, parameters: dataDraftParameter.array().max(50).optional() }),
]);
export type DataDraftRequest = z.infer<typeof dataDraftRequestSchema>;
export type DataDraftResult = z.infer<typeof dataDraftResultSchema>;

export const cliVariableAddSchema = cliVariableFields.extend({
  op: z.literal('page.variable.add'), ref: cliLayerRefSchema.optional(),
});
export const cliVariableUpdateSchema = z.strictObject({
  op: z.literal('page.variable.update'), target: cliVariableTargetSchema,
  patch: cliVariableFields.partial().refine(patch => Object.keys(patch).length > 0, '请指定要修改的变量字段'),
});
export const cliVariableResetSchema = z.strictObject({ op: z.literal('page.variable.reset'), target: cliVariableTargetSchema });
export const cliVariableRemoveSchema = z.strictObject({ op: z.literal('page.variable.remove'), target: cliVariableTargetSchema });
export const cliVariableBindSchema = z.strictObject({
  op: z.literal('page.variable.bind'),
  target: z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('canvas'), field: z.enum(['displayLayer', 'background', 'opacity']) }),
    z.strictObject({ kind: z.literal('component'), component: cliLayerTargetSchema, field: z.enum(['dataset', 'value']) }),
  ]),
  variable: cliVariableTargetSchema.nullable(),
});
export const cliPageVariableSchema = z.discriminatedUnion('op', [
  cliVariableAddSchema, cliVariableUpdateSchema, cliVariableResetSchema, cliVariableRemoveSchema, cliVariableBindSchema,
]);
export type CliPageVariableOperation = z.infer<typeof cliPageVariableSchema>;
export const cliEventComponentIdSchema = z.string().min(1).max(128);
const cliEventFlowIdSchema = z.string().min(1).max(128);
const cliEventValueField = z.enum(['value', 'pageSize', 'active']);
export type CliEventValueField = z.infer<typeof cliEventValueField>;
const cliEventStaticActions = z.discriminatedUnion('action', [
  z.strictObject({ action: z.enum(['show', 'hide', 'toggle']), targets: cliLayerTargets }),
  z.strictObject({
    action: z.literal('play-animation'), targets: cliLayerTargets,
    preset: z.enum(['fadeIn', 'slideIn', 'scaleIn', 'rotateIn', 'bounceIn', 'wobble', 'flash']),
    durationMs: z.number().int().min(0).max(10000).default(500), delayMs: z.number().int().min(0).max(10000).default(0),
    easing: z.enum(['linear', 'ease-in', 'ease-out', 'ease-in-out', 'bounce', 'elastic']).default('ease-in-out'),
    direction: z.enum(['normal', 'reverse', 'alternate']).default('normal'), iterations: z.number().int().min(1).max(10).default(1),
    properties: z.array(z.enum(['opacity', 'transform', 'color', 'size'])).min(1).max(4).optional(),
  }),
  z.strictObject({ action: z.literal('refresh-data'), target: cliLayerTargetSchema }),
  z.strictObject({ action: z.literal('set-component-text'), targets: cliLayerTargets, text: z.string().max(6000) }),
  z.strictObject({ action: z.literal('set-variable'), variable: cliVariableTargetSchema, value: z.json() }),
  z.strictObject({ action: z.literal('set-display-layer'), layer: z.number().int().min(0).max(10000) }),
  z.strictObject({ action: z.literal('show-message'), message: z.string().min(1).max(500), tone: z.enum(['info', 'success', 'warning', 'error']).optional() }),
  z.strictObject({ action: z.literal('navigate-page'), pageUid: cliProjectIdSchema }),
  z.strictObject({ action: z.literal('delay'), milliseconds: z.number().int().min(1).max(30000) }),
]);
const cliEventLeafAction = z.union([
  cliEventStaticActions,
  z.strictObject({
    action: z.literal('set-variable'), variable: cliVariableTargetSchema,
    source: z.discriminatedUnion('kind', [
      z.strictObject({ kind: z.literal('page-variable'), variable: cliVariableTargetSchema }),
      z.strictObject({ kind: z.literal('event-field'), field: cliEventValueField }),
    ]),
  }),
  z.strictObject({ action: z.literal('set-display-layer'), variable: cliVariableTargetSchema }),
  z.strictObject({ action: z.literal('set-component-text'), targets: cliLayerTargets, variable: cliVariableTargetSchema }),
]);
const cliEventScalar = z.union([z.string().max(2000), z.number(), z.boolean(), z.null()]);
const cliEventPredicate = z.strictObject({
  variable: cliVariableTargetSchema, operator: z.enum(['eq', 'ne', 'gt', 'gte', 'lt', 'lte', 'contains']), value: cliEventScalar,
});
export type CliEventAction = z.infer<typeof cliEventLeafAction>
  | { action: 'if'; when: z.infer<typeof cliEventPredicate>; then: CliEventAction[]; else?: CliEventAction[] }
  | { action: 'switch'; variable: z.infer<typeof cliVariableTargetSchema>;
      cases: { value: z.infer<typeof cliEventScalar>; actions: CliEventAction[] }[]; default?: CliEventAction[] };

function cliEventActionAtDepth(depth: number): z.ZodType<CliEventAction> {
  if (depth === 0) return cliEventLeafAction;
  const steps = z.array(cliEventActionAtDepth(depth - 1)).min(1).max(20);
  return z.union([
    cliEventLeafAction,
    z.strictObject({ action: z.literal('if'), when: cliEventPredicate, then: steps, else: steps.optional() }),
    z.strictObject({
      action: z.literal('switch'), variable: cliVariableTargetSchema,
      cases: z.array(z.strictObject({ value: cliEventScalar, actions: steps })).min(1).max(8), default: steps.optional(),
    }),
  ]) as z.ZodType<CliEventAction>;
}
const cliEventActions = z.array(cliEventActionAtDepth(3)).min(1).max(20);
export const cliEventUpsertSchema = z.strictObject({
  op: z.literal('page.event.upsert'), target: cliLayerTargetSchema, trigger: z.string().min(1).max(128),
  flowId: cliEventFlowIdSchema.optional(), enabled: z.boolean().optional(), actions: cliEventActions,
});
export const cliEventSetEnabledSchema = z.strictObject({
  op: z.literal('page.event.set-enabled'), target: cliLayerTargetSchema, flowId: cliEventFlowIdSchema, enabled: z.boolean(),
});
export const cliEventRemoveSchema = z.strictObject({
  op: z.literal('page.event.remove'), target: cliLayerTargetSchema, flowId: cliEventFlowIdSchema,
});
export const cliPageEventSchema = z.discriminatedUnion('op', [cliEventUpsertSchema, cliEventSetEnabledSchema, cliEventRemoveSchema]);
export type CliPageEventOperation = z.infer<typeof cliPageEventSchema>;
const cliVisualChannels = z.record(z.string().min(1).max(40), z.union([cliDataFieldSchema, z.array(cliDataFieldSchema).min(1).max(50)]));
const cliDataAccessReference = z.strictObject({ id: cliProjectIdSchema, revision: cliRevisionHash });
export const cliDataBindingSchema = z.strictObject({
  op: z.literal('page.component.bind-model'),
  target: cliLayerTargetSchema,
  dataModel: z.strictObject({ id: cliDataModelIdSchema, version: cliDataModelVersion }),
  channels: cliVisualChannels,
  parameters: cliDataParameters,
});
export type CliDataBinding = z.infer<typeof cliDataBindingSchema>;
export const cliPageDataAccessSchema = z.strictObject({
  op: z.literal('page.component.bind-data-access'), target: cliLayerTargetSchema,
  dataAccess: cliDataAccessReference, channels: cliVisualChannels, parameters: cliDataParameters,
});
export type CliPageDataAccess = z.infer<typeof cliPageDataAccessSchema>;
export const cliPageDataUnbindSchema = z.strictObject({
  op: z.literal('page.component.unbind-data'), target: cliLayerTargetSchema,
  binding: z.enum(['model', 'data-access']),
});
export type CliPageDataUnbind = z.infer<typeof cliPageDataUnbindSchema>;
const cliComparisonText = z.string().trim().max(250).optional();
export const cliComparisonSettingsSchema = z.discriminatedUnion('mode', [
  z.strictObject({ mode: z.literal('legacy') }),
  z.strictObject({
    mode: z.literal('period'), dataMode: z.literal('pending').optional(),
    heading: cliComparisonText, unit: cliComparisonText,
    aggregate: z.enum(['sum', 'average', 'min', 'max']).optional(),
    themePreset: z.enum(['bi-light', 'industrial-dark', 'command-dark', 'alumina']).optional(),
    density: z.enum(['compact', 'standard', 'comfortable']).optional(),
    showTarget: z.boolean().optional(), showYear: z.boolean().optional(), showPrevious: z.boolean().optional(),
    showSparkline: z.boolean().optional(), positiveMeaning: z.enum(['neutral', 'higher', 'lower']).optional(),
    showZoom: z.boolean().optional(), showBrush: z.boolean().optional(),
    timeZone: z.enum(['Asia/Shanghai', 'UTC', 'Asia/Tokyo', 'Europe/London', 'America/New_York']).optional(),
    filterScope: cliComparisonText, interactionScope: cliComparisonText, timeScope: cliComparisonText,
    timeFilter: z.enum(['none', 'range', 'cursor']).optional(),
    selectionMode: z.enum(['entities', 'records']).optional(), staleAfterSeconds: z.number().nonnegative().optional(),
  }),
]);
export const cliPageComparisonSchema = z.strictObject({
  op: z.literal('page.component.configure-comparison'), target: cliLayerTargetSchema, settings: cliComparisonSettingsSchema,
});
export type CliPageComparisonOperation = z.infer<typeof cliPageComparisonSchema>;
const cliAnalysisField = cliDataFieldSchema.nullable().optional();
const cliTableAnalysisColumn = z.strictObject({
  field: cliDataFieldSchema, title: cliComparisonText, unit: cliComparisonText, visible: z.boolean().optional(),
});
const cliTableAnalysisPresentation = {
  heading: cliComparisonText,
  themePreset: z.enum(['bi-light', 'industrial-dark', 'command-dark', 'alumina']).optional(),
  density: z.enum(['compact', 'standard', 'comfortable']).optional(),
  filterScope: cliComparisonText,
  timeZone: z.enum(['Asia/Shanghai', 'UTC', 'Asia/Tokyo', 'Europe/London', 'America/New_York']).optional(),
};
const cliAnalysisFilterFields = z.strictObject({
  entity: cliAnalysisField, label: cliAnalysisField, category: cliAnalysisField, status: cliAnalysisField,
  time: cliAnalysisField, start: cliAnalysisField, end: cliAnalysisField, record: cliAnalysisField,
}).optional();
const cliTableAnalysisSource = {
  dataMode: z.literal('pending').optional(), rowKey: cliAnalysisField,
  fields: z.strictObject({ entity: cliAnalysisField, time: cliAnalysisField, start: cliAnalysisField, end: cliAnalysisField }).optional(),
  filterFields: cliAnalysisFilterFields,
  intervalRows: z.boolean().optional(), qualityFields: z.array(cliDataFieldSchema).max(50).optional(),
  interactionScope: cliComparisonText, timeScope: cliComparisonText, timeFilter: z.enum(['none', 'range', 'cursor']).optional(),
  staleAfterSeconds: z.number().nonnegative().optional(),
};
export const cliTableAnalysisSettingsSchema = z.discriminatedUnion('mode', [
  z.strictObject({ mode: z.literal('legacy') }),
  z.strictObject({ mode: z.literal('records'), ...cliTableAnalysisPresentation, ...cliTableAnalysisSource,
    selectionMode: z.enum(['entities', 'records']).optional(), pageSize: z.int().min(1).max(200).optional(),
    recordColumns: z.array(cliTableAnalysisColumn).min(1).max(50).optional(),
  }),
  z.strictObject({ mode: z.literal('detail'), ...cliTableAnalysisPresentation, ...cliTableAnalysisSource,
    detailIdentity: z.enum(['entity', 'record']).optional(), detailLabelField: cliAnalysisField,
    detailFields: z.array(cliTableAnalysisColumn).min(1).max(50).optional(),
    resourceFields: z.array(z.strictObject({ title: z.string().min(1).max(250), nameField: cliDataFieldSchema, urlField: cliDataFieldSchema })).max(30).optional(),
  }),
  z.strictObject({ mode: z.literal('quality'), ...cliTableAnalysisPresentation,
    source: z.enum(['live', 'sample']).optional(), qualityStaleSeconds: z.number().nonnegative().optional(),
  }),
]);
export const cliPageTableAnalysisSchema = z.strictObject({
  op: z.literal('page.component.configure-table-analysis'), target: cliLayerTargetSchema, settings: cliTableAnalysisSettingsSchema,
});
export type CliPageTableAnalysisOperation = z.infer<typeof cliPageTableAnalysisSchema>;
export const cliPageTableQuerySchema = z.strictObject({
  op: z.literal('page.component.configure-table-query'), target: cliLayerTargetSchema,
  dataAccess: cliDataAccessReference.nullable(), parameters: cliDataParameters,
}).refine(operation => operation.dataAccess !== null || operation.parameters === undefined, '恢复原来源时不传查询参数');
export type CliPageTableQueryOperation = z.infer<typeof cliPageTableQuerySchema>;
export const biChartKindSchema = z.enum(['PivotTable', 'Sunburst', 'ContributionTree', 'Histogram', 'BoxPlot', 'CalendarHeatmap', 'Pareto']);
export type BIChartKind = z.infer<typeof biChartKindSchema>;
const cliChartQueryPresentation = {
  ...cliTableAnalysisPresentation,
  unit: cliComparisonText,
  filterFields: cliAnalysisFilterFields,
  entityField: cliDataFieldSchema.optional(),
  interactionScope: cliComparisonText,
  timeScope: cliComparisonText,
  timeField: cliDataFieldSchema.optional(),
  timeFilter: cliTableAnalysisSource.timeFilter,
  records: z.strictObject({
    rowKey: cliDataFieldSchema, fields: z.array(cliDataFieldSchema).min(1).max(32),
    pageSize: z.int().min(1).max(200).optional(),
  }).optional(),
};
const cliChartQueryAggregate = {
  aggregate: z.enum(['sum', 'average', 'min', 'max', 'count']),
  metric: cliDataFieldSchema.optional(),
};
const cliChartQueryDimensions = z.array(cliDataFieldSchema).min(1).max(8);
export const cliChartQuerySettingsSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('PivotTable'), ...cliChartQueryPresentation, ...cliChartQueryAggregate,
    dimensions: cliChartQueryDimensions, column: cliDataFieldSchema.optional() }),
  z.strictObject({ kind: z.literal('Sunburst'), ...cliChartQueryPresentation, ...cliChartQueryAggregate, dimensions: cliChartQueryDimensions }),
  z.strictObject({ kind: z.literal('ContributionTree'), ...cliChartQueryPresentation, ...cliChartQueryAggregate, dimensions: cliChartQueryDimensions }),
  z.strictObject({ kind: z.literal('Histogram'), ...cliChartQueryPresentation, metric: cliDataFieldSchema, binCount: z.int().min(1).max(100) }),
  z.strictObject({ kind: z.literal('BoxPlot'), ...cliChartQueryPresentation, metric: cliDataFieldSchema, category: cliDataFieldSchema.optional() }),
  z.strictObject({ kind: z.literal('CalendarHeatmap'), ...cliChartQueryPresentation, ...cliChartQueryAggregate,
    timeField: cliDataFieldSchema, year: z.int().min(1).max(9999).optional() }),
  z.strictObject({ kind: z.literal('Pareto'), ...cliChartQueryPresentation, metric: cliDataFieldSchema.optional(),
    aggregate: z.enum(['sum', 'count']), category: cliDataFieldSchema, threshold: z.literal([80, 90, 95]).optional() }),
]);
export const cliPageChartQuerySchema = z.strictObject({
  op: z.literal('page.component.configure-chart-query'), target: cliLayerTargetSchema,
  dataAccess: cliDataAccessReference.nullable(), parameters: cliDataParameters,
  settings: cliChartQuerySettingsSchema.optional(),
}).refine(operation => operation.dataAccess ? operation.settings !== undefined : operation.settings === undefined && operation.parameters === undefined,
  '启用查询时传分析设置，恢复原来源时只传空数据接入');
export type CliPageChartQueryOperation = z.infer<typeof cliPageChartQuerySchema>;
export const cliLibraryKindSchema = z.enum(['combination', 'custom-component']);
const cliLibraryStateHash = z.string().regex(/^[a-f0-9]{64}$/);
const cliLibraryEntryFields = {
  name: z.string().trim().min(1).max(120),
  description: z.string().max(500).optional(),
};
const cliCombinationDocument = z.record(z.string(), z.unknown());
const cliCustomSourceFields = {
  template: z.string().max(8192).optional(),
  script: z.string().max(12288).optional(),
  style: z.string().max(6144).optional(),
  manifest: z.record(z.string(), z.unknown()).optional(),
};
export const cliLibraryCreateSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('combination'), operationId: cliProjectIdSchema, ...cliLibraryEntryFields, definition: cliCombinationDocument.optional() }),
  z.strictObject({ kind: z.literal('custom-component'), operationId: cliProjectIdSchema, ...cliLibraryEntryFields, ...cliCustomSourceFields }),
]);
const cliLibraryUpdateFields = { operationId: cliProjectIdSchema, expectedStateHash: cliLibraryStateHash };
export const cliLibraryUpdateSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('combination'), ...cliLibraryUpdateFields, name: cliLibraryEntryFields.name.optional(), description: cliLibraryEntryFields.description, definition: cliCombinationDocument.optional() }),
  z.strictObject({ kind: z.literal('custom-component'), ...cliLibraryUpdateFields, name: cliLibraryEntryFields.name.optional(), description: cliLibraryEntryFields.description, ...cliCustomSourceFields }),
]).refine(({ kind, operationId, expectedStateHash, ...patch }) => Object.keys(patch).length > 0, {
  message: '请指定要更新的组件内容',
});
export const cliLibraryPublishPlanSchema = z.strictObject({
  action: z.literal('library.publish'),
  libraryKind: cliLibraryKindSchema,
  componentId: cliProjectIdSchema,
  expectedStateHash: cliLibraryStateHash,
});
export const cliCombinationIdSchema = z.union([
  cliProjectIdSchema,
  z.string().regex(/^builtin:[A-Za-z][A-Za-z0-9_-]{0,79}$/),
]);
export const cliCombinationSourceSchema = z.enum(['published', 'builtin', 'all']);
const cliLibraryTargetVersion = z.strictObject({
  id: cliProjectIdSchema,
  version: z.number().int().positive().max(2147483647),
});
const cliLibraryInsertFields = {
  name: cliLayerNameSchema.optional(),
  ref: cliLayerRefSchema.optional(),
  position: z.strictObject({ x: z.number(), y: z.number() }).optional(),
};
export const cliCombinationInsertSchema = z.strictObject({
  op: z.literal('page.combination.insert'), ...cliLibraryInsertFields,
  targetVersion: cliLibraryTargetVersion.extend({ id: cliCombinationIdSchema }),
});
export const cliCustomComponentInsertSchema = z.strictObject({
  op: z.literal('page.custom-component.insert'), ...cliLibraryInsertFields,
  targetVersion: cliLibraryTargetVersion,
});
export type CliLibraryInsert = z.infer<typeof cliCombinationInsertSchema> | z.infer<typeof cliCustomComponentInsertSchema>;
const cliBlockConfigKey = z.string().trim().min(1).max(180);
export const cliPageBlockUpdateSchema = z.strictObject({
  op: z.literal('page.block.update'),
  target: cliLayerTargetSchema,
  parameters: z.array(z.strictObject({ key: cliBlockConfigKey, value: z.string().trim().max(120) })).min(1).max(32).optional(),
  channels: z.array(z.strictObject({ key: cliBlockConfigKey, scope: z.string().trim().min(1).max(120) })).min(1).max(32).optional(),
}).refine(({ parameters, channels }) => Boolean(parameters || channels), '请指定区块参数或通道');
export type CliPageBlockOperation = z.infer<typeof cliPageBlockUpdateSchema>;
export const cliPageMediaSchema = z.strictObject({
  op: z.literal('page.media.bind'),
  binding: z.discriminatedUnion('slot', [
    z.strictObject({ slot: z.literal('background'), resource: cliResourceReferenceSchema.nullable() }),
    z.strictObject({
      slot: z.enum(['image', 'video', 'poster', 'font', 'paragraph-background', 'button-background', 'button-active-background']),
      target: cliLayerTargetSchema, resource: cliResourceReferenceSchema.nullable(),
    }),
    z.strictObject({ slot: z.literal('carousel'), target: cliLayerTargetSchema, resources: z.array(cliResourceReferenceSchema).max(30) }),
    z.strictObject({ slot: z.literal('water-diagrams'), target: cliLayerTargetSchema, resources: z.array(cliResourceReferenceSchema).length(4) }),
    z.strictObject({ slot: z.literal('station-monitor-icons'), target: cliLayerTargetSchema, resources: z.array(cliResourceReferenceSchema).length(6) }),
  ]),
});
export type CliPageMediaOperation = z.infer<typeof cliPageMediaSchema>;
const cliHttpStreamUrl = z.string().trim().max(2048)
  .regex(/^https?:\/\/[^/?#@\\\s]+(?:[/?#][^\\\s]*)?$/i)
  .pipe(z.url({ protocol: /^https?$/, normalize: true })).pipe(z.string().max(2048));
const cliFlvStreamUrl = z.string().trim().max(2048)
  .regex(/^(?:https?|wss?):\/\/[^/?#@\\\s]+(?:[/?#][^\\\s]*)?$/i)
  .pipe(z.url({ protocol: /^(?:https?|wss?)$/, normalize: true })).pipe(z.string().max(2048));
export const cliPageMediaStreamSchema = z.strictObject({
  op: z.literal('page.media.set-stream'), target: cliLayerTargetSchema,
  source: z.discriminatedUnion('protocol', [
    z.strictObject({ protocol: z.literal('hls'), url: cliHttpStreamUrl }),
    z.strictObject({ protocol: z.literal('flv'), url: cliFlvStreamUrl }),
  ]).nullable(),
});
export type CliPageMediaStreamOperation = z.infer<typeof cliPageMediaStreamSchema>;
export const cliPageCanvasScaleSchema = z.enum(['fit', 'cover', 'scrollY', 'scrollX', 'full', 'none']);
const cliResolutionName = z.string().trim().min(1).max(64);
const cliResolutionSize = z.number().int().min(1).max(16384);
export const cliResolutionAddSchema = z.strictObject({
  op: z.literal('page.resolution.add'), name: cliResolutionName, width: cliResolutionSize, height: cliResolutionSize,
  previewScaleType: cliPageCanvasScaleSchema.optional(), ref: cliLayerRefSchema.optional(),
});
export const cliResolutionUpdateSchema = z.strictObject({
  op: z.literal('page.resolution.update'), resolution: cliResolutionTarget,
  patch: z.strictObject({
    name: cliResolutionName.optional(), width: cliResolutionSize.optional(), height: cliResolutionSize.optional(),
    previewScaleType: cliPageCanvasScaleSchema.nullable().optional(),
  }).refine(patch => Object.keys(patch).length > 0, '须指定至少一项分辨率档案设置'),
});
export const cliResolutionRemoveSchema = z.strictObject({ op: z.literal('page.resolution.remove'), resolution: cliResolutionTarget });
export const cliResolutionClearSchema = z.strictObject({ op: z.literal('page.resolution.clear-overrides'), resolution: cliResolutionTarget });
export const cliResolutionEnableSchema = z.strictObject({ op: z.literal('page.resolution.set-enabled'), enabled: z.boolean() });
const cliPageResolutionSchema = z.discriminatedUnion('op', [
  cliResolutionAddSchema, cliResolutionUpdateSchema, cliResolutionRemoveSchema, cliResolutionClearSchema, cliResolutionEnableSchema,
]);
export type CliPageResolutionOperation = z.infer<typeof cliPageResolutionSchema>;
export const cliResponsiveAxisModeSchema = z.enum(['scale', 'start', 'center', 'end', 'stretch']);
const cliResponsiveMinimum = z.number().nonnegative().nullable().optional();
const cliResponsiveMaximum = z.number().positive().nullable().optional();
export const cliComponentResponsiveSchema = z.strictObject({
  op: z.literal('page.component.configure-responsive'), target: cliLayerTargetSchema,
  patch: z.strictObject({
    enabled: z.boolean().optional(), xMode: cliResponsiveAxisModeSchema.optional(), yMode: cliResponsiveAxisModeSchema.optional(),
    keepAspectRatio: z.boolean().optional(), minWidth: cliResponsiveMinimum, maxWidth: cliResponsiveMaximum,
    minHeight: cliResponsiveMinimum, maxHeight: cliResponsiveMaximum,
  }).refine(patch => Object.keys(patch).length > 0, '须指定至少一项响应式约束'),
});
export const cliComponentResolutionOverrideSchema = z.strictObject({
  op: z.literal('page.component.set-resolution-override'), target: cliLayerTargetSchema, resolution: cliResolutionTarget,
  patch: z.strictObject({
    x: z.number().nullable().optional(), y: z.number().nullable().optional(),
    w: z.number().positive().nullable().optional(), h: z.number().positive().nullable().optional(),
    hidden: z.boolean().nullable().optional(),
  }).refine(patch => Object.keys(patch).length > 0, '须指定至少一项组件档案覆写').nullable(),
});
export type CliComponentResponsiveOperation = z.infer<typeof cliComponentResponsiveSchema> | z.infer<typeof cliComponentResolutionOverrideSchema>;
export const cliPageCanvasColorSchema = z.string().trim().max(80)
  .regex(/^(?:#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})|transparent)$/i);
const cliPageCanvasPatch = z.strictObject({
  name: z.string().max(128).optional(),
  layoutMode: z.enum(['free', 'flow']).optional(),
  previewScaleType: cliPageCanvasScaleSchema.optional(),
  displayLayer: z.number().int().nonnegative().optional(),
  backgroundColor: cliPageCanvasColorSchema.nullable().optional(),
  backgroundMode: z.enum(['color', 'image']).optional(),
  filterShow: z.boolean().optional(),
  opacity: z.number().min(0).max(1).optional(),
  saturate: z.number().nonnegative().optional(),
  contrast: z.number().nonnegative().optional(),
  hueRotate: z.number().optional(),
  brightness: z.number().nonnegative().optional(),
}).refine(patch => Object.keys(patch).length > 0, '须指定至少一项画布设置');
export const cliPageCanvasUpdateSchema = z.strictObject({
  op: z.literal('page.canvas.update'), patch: cliPageCanvasPatch,
});
export type CliPageCanvasOperation = z.infer<typeof cliPageCanvasUpdateSchema>;
const cliChartDisplayFields = {
  renderer: z.enum(['inherit', 'canvas', 'svg']).optional(),
  title: z.strictObject({ show: z.boolean().optional(), text: z.string().max(200).optional() }).optional(),
  tooltip: z.strictObject({ show: z.boolean().optional() }).optional(),
  legend: z.strictObject({ show: z.boolean().optional(), orient: z.enum(['horizontal', 'vertical']).optional() }).optional(),
};
const cliChartAxisDisplaySchema = z.strictObject({
  show: z.boolean().optional(), name: z.string().max(100).optional(),
  labels: z.boolean().optional(), gridLines: z.boolean().optional(),
});
export const cliCartesianDisplaySchema = z.strictObject({
  componentType: z.enum(['LineCommon', 'BarCommon']), ...cliChartDisplayFields,
  xAxis: cliChartAxisDisplaySchema.optional(), yAxis: cliChartAxisDisplaySchema.optional(),
  showValueLabels: z.boolean().optional(),
});
export const cliPieDisplaySchema = z.strictObject({
  componentType: z.literal('PieCommon'), ...cliChartDisplayFields,
  shape: z.enum(['regular', 'ring', 'rose']).optional(),
});
export const cliTableDisplaySchema = z.strictObject({
  componentType: z.literal('TablesBasic'), alignment: z.enum(['left', 'center', 'right']).optional(),
  pageSize: z.number().int().min(1).max(1000).optional(), openingPage: z.number().int().min(1).max(10000).optional(),
  search: z.boolean().optional(), striped: z.boolean().optional(),
  rowLines: z.boolean().optional(), columnLines: z.boolean().optional(),
  fontSize: z.number().int().min(12).max(100).optional(),
});
const cliTextColor = cliPageCanvasColorSchema.optional();
const cliTextEndColor = cliPageCanvasColorSchema.nullable().optional();
const cliTextFontSize = z.number().min(1).optional();
const cliTextFontOptions = {
  fontSize: cliTextFontSize, fontColor: cliTextColor,
  fontWeight: z.enum(['normal', 'bold', 'lighter', 'bolder']).optional(),
};
const cliTextFontFamily = z.string().trim().max(120).optional();
const cliTextFrameOptions = {
  backgroundColor: cliTextColor, borderColor: cliTextColor, borderWidth: z.number().nonnegative().optional(),
};
export const cliTextAffixSchema = z.strictObject({
  text: z.string().max(250).optional(), color: cliTextColor, colorEnd: cliTextEndColor, colorAngle: z.number().optional(),
  size: cliTextFontSize, gap: z.number().optional(), bold: z.boolean().optional(), italic: z.boolean().optional(),
  offsetY: z.number().optional(),
}).refine(fields => Object.keys(fields).length > 0, '须指定至少一项前缀或后缀设置');
export const cliTextLinkSchema = z.string().trim().max(2048)
  .regex(/^https?:\/\/[^/?#@\\\s]+(?:[/?#][^\\\s]*)?$/i, '请输入完整的 HTTP 或 HTTPS 地址，地址不得包含用户名或密码')
  .pipe(z.url({ protocol: /^https?$/, normalize: true }))
  .pipe(z.string().max(2048));
export const cliTextCommonDisplaySchema = z.strictObject({
  componentType: z.literal('TextCommon'), ...cliTextFontOptions, ...cliTextFrameOptions,
  fontFamily: cliTextFontFamily, fontColorEnd: cliTextEndColor, fontColorAngle: z.number().optional(),
  fontStyle: z.enum(['normal', 'italic']).optional(), textAlign: z.enum(['left', 'center', 'right']).optional(),
  letterSpacing: z.number().optional(), writingMode: z.enum(['horizontal-tb', 'vertical-rl']).optional(),
  paddingX: z.number().nonnegative().optional(), paddingY: z.number().nonnegative().optional(),
  borderRadius: z.number().nonnegative().optional(), prefix: cliTextAffixSchema.optional(), suffix: cliTextAffixSchema.optional(),
  link: cliTextLinkSchema.nullable().optional(),
}).refine(settings => Object.keys(settings).length > 1, '须指定至少一项普通文本显示设置');
export const cliTextParagraphDisplaySchema = z.strictObject({
  componentType: z.literal('TextParagraph'), ...cliTextFontOptions, ...cliTextFrameOptions,
  fontFamily: cliTextFontFamily, visible: z.boolean().optional(), lineHeight: z.number().min(1).optional(),
  textAlign: z.enum(['left', 'center', 'right', 'justify']).optional(),
  verticalAlign: z.enum(['flex-start', 'center', 'flex-end']).optional(),
  showEllipsis: z.boolean().optional(), showScrollbar: z.boolean().optional(),
  animationType: z.enum(['none', 'scrollUp', 'scrollDown', 'marquee']).optional(),
  animationSpeed: z.number().min(1).optional(), animationDelay: z.number().nonnegative().optional(),
}).refine(settings => Object.keys(settings).length > 1, '须指定至少一项段落显示设置');
export const cliTextGradientFieldsSchema = z.strictObject({ from: cliTextColor, to: cliTextColor, deg: z.number().optional() })
  .refine(fields => Object.keys(fields).length > 0, '须指定至少一项颜色或角度设置');
export const cliTextGradientDisplaySchema = z.strictObject({
  componentType: z.literal('TextGradient'), fontSize: cliTextFontSize, gradient: cliTextGradientFieldsSchema.optional(),
}).refine(settings => Object.keys(settings).length > 1, '须指定至少一项渐变文本显示设置');
export const cliTextBarrageDisplaySchema = z.strictObject({
  componentType: z.literal('TextBarrage'), ...cliTextFontOptions, letterSpacing: z.number().optional(),
  animationSpeed: z.number().min(1).optional(), animationTime: z.number().nonnegative().optional(),
  showShadow: z.boolean().optional(), hShadow: z.number().optional(), vShadow: z.number().optional(),
  blurShadow: z.number().nonnegative().optional(), colorShadow: cliTextColor,
}).refine(settings => Object.keys(settings).length > 1, '须指定至少一项弹幕显示设置');
const cliMediaFit = z.enum(['contain', 'cover', 'fill', 'none', 'scale-down']).optional();
const cliMediaTimer = z.number().int().max(2147483647);
const cliMediaCornerRadius = z.number().nonnegative().optional();
const cliImageMotionDuration = z.number().min(0.01).optional();
export const cliImageAnimationSchema = z.strictObject({
  type: z.enum(['none', 'blink', 'bounce', 'rotate']).optional(),
  blink: z.strictObject({ speed: cliMediaTimer.min(1).optional() })
    .refine(patch => Object.keys(patch).length > 0, '须指定闪烁周期').optional(),
  bounce: z.strictObject({
    direction: z.enum(['horizontal', 'vertical']).optional(),
    startPosition: z.number().optional(), endPosition: z.number().optional(),
    duration: cliImageMotionDuration, loop: z.boolean().optional(),
  }).refine(patch => Object.keys(patch).length > 0, '须指定跳动参数').optional(),
  rotate: z.strictObject({
    direction: z.enum(['clockwise', 'counterclockwise']).optional(),
    tiltAngle: z.number().optional(), duration: cliImageMotionDuration, loop: z.boolean().optional(),
  }).refine(patch => Object.keys(patch).length > 0, '须指定旋转参数').optional(),
}).refine(patch => Object.keys(patch).length > 0, '须指定图片动效类型或参数');
export const cliImageDisplaySchema = z.strictObject({
  componentType: z.literal('Image'), fit: cliMediaFit, borderRadius: cliMediaCornerRadius,
  eventPenetrate: z.boolean().optional(), animation: cliImageAnimationSchema.optional(),
}).refine(settings => Object.keys(settings).length > 1, '须指定至少一项图片显示设置');
export const cliImageCarouselDisplaySchema = z.strictObject({
  componentType: z.literal('ImageCarousel'), fit: cliMediaFit,
  autoplay: z.boolean().optional(), interval: cliMediaTimer.min(0).optional(), slidesPerView: z.number().int().min(1).optional(),
  direction: z.enum(['horizontal', 'vertical']).optional(),
  draggable: z.boolean().optional(), centeredSlides: z.boolean().optional(),
  effect: z.enum(['slide', 'fade', 'card', 'custom']).optional(),
  showDots: z.boolean().optional(), dotType: z.enum(['dot', 'line']).optional(),
  dotPlacement: z.enum(['top', 'bottom', 'left', 'right']).optional(), showArrow: z.boolean().optional(),
}).refine(settings => Object.keys(settings).length > 1, '须指定至少一项轮播设置');
const cliVideoPlaybackFields = {
  fit: cliMediaFit, borderRadius: cliMediaCornerRadius,
  autoplay: z.boolean().optional(), muted: z.boolean().optional(), loop: z.boolean().optional(), controls: z.boolean().optional(),
  autoReconnect: z.boolean().optional(), reconnectInterval: cliMediaTimer.min(500).optional(),
  reconnectMaxCount: z.number().int().min(-1).optional(), connectTimeout: cliMediaTimer.min(1000).optional(),
};
export const cliVideoDisplaySchema = z.strictObject({
  componentType: z.literal('Video'), ...cliVideoPlaybackFields, videoType: z.enum(['file', 'hls']).optional(),
}).refine(settings => Object.keys(settings).length > 1, '须指定至少一项视频显示设置');
export const cliFlvDisplaySchema = z.strictObject({
  componentType: z.literal('FlvPlayer'), ...cliVideoPlaybackFields,
  live: z.boolean().optional(), editorAutoPlay: z.boolean().optional(),
}).refine(settings => Object.keys(settings).length > 1, '须指定至少一项 FLV 显示设置');
export const cliButtonDisplaySchema = z.strictObject({
  componentType: z.literal('InputsButton'),
  label: z.string().max(250).optional(), type: z.enum(['primary', 'secondary', 'text']).optional(),
  subrouteMenu: z.array(z.strictObject({ pageUid: cliProjectIdSchema, label: z.string().trim().min(1).max(80).optional() })).max(20).optional(),
  shape: z.enum(['rectangle', 'rounded', 'round']).optional(), disabled: z.boolean().optional(),
  fontSize: z.number().min(10).max(72).nullable().optional(), fontWeight: z.enum(['400', '700']).optional(),
  fontStyle: z.enum(['normal', 'italic']).optional(), textAlign: z.enum(['left', 'center', 'right']).optional(),
  textColor: cliTextColor, textColorEnd: cliTextEndColor, textColorAngle: z.number().min(0).max(360).optional(),
  bgColor: cliTextColor, borderColor: cliTextColor,
  hoverTextColor: cliTextColor, hoverTextColorEnd: cliTextEndColor, hoverTextColorAngle: z.number().min(0).max(360).optional(),
  hoverBgColor: cliTextColor, hoverBorderColor: cliTextColor,
}).refine(settings => Object.keys(settings).length > 1, '须指定至少一项按钮设置');
export const cliInputDisplaySchema = z.strictObject({
  componentType: z.literal('InputsInput'), defaultValue: z.string().max(4000),
});
export const cliPaginationDisplaySchema = z.strictObject({
  componentType: z.literal('InputsPagination'),
  openingPage: z.int().positive().optional(), pageCount: z.int().nonnegative().optional(), pageSize: z.int().positive().optional(),
}).refine(settings => Object.keys(settings).length > 1, '须指定至少一项分页器设置');
const cliChoiceLabelSchema = z.string().min(1).max(250);
const cliChoiceValueSchema = z.union([z.string().min(1).max(512), z.number(), z.boolean()]);
export const cliChoiceOptionsSchema = z.array(z.strictObject({ label: cliChoiceLabelSchema, value: cliChoiceValueSchema })).max(100);
const cliChoiceSelectionSchema = z.array(cliChoiceValueSchema).max(100);
const cliChoiceFontSize = z.number().min(10).max(72).nullable().optional();
export const cliTabDisplaySchema = z.strictObject({
  componentType: z.literal('InputsTab'), options: cliChoiceOptionsSchema.optional(),
  selectedLabel: cliChoiceLabelSchema.nullable().optional(), tabType: z.enum(['bar', 'segment']).optional(),
}).refine(settings => Object.keys(settings).length > 1, '须指定至少一项标签页设置');
export const cliRadioDisplaySchema = z.strictObject({
  componentType: z.literal('InputsRadioGroup'), options: cliChoiceOptionsSchema.optional(), selection: cliChoiceSelectionSchema.optional(),
  selectMode: z.enum(['radio', 'checkbox']).optional(), mandatory: z.boolean().optional(),
  direction: z.enum(['horizontal', 'vertical']).optional(), shapeType: z.enum(['circle', 'square']).optional(),
  fontSize: cliChoiceFontSize, fontWeight: z.enum(['normal', 'bold', '600', '800']).optional(),
  iconSize: z.number().min(16).max(48).nullable().optional(), borderWidth: z.number().min(0).max(20).nullable().optional(),
  backgroundColor: cliTextColor, borderColor: cliTextColor, themeColor: cliTextColor,
  activeColor: cliTextColor, buttonBorderColor: cliTextColor, optionTextColor: cliTextColor,
}).refine(settings => Object.keys(settings).length > 1, '须指定至少一项选择组设置');
export const cliSelectDisplaySchema = z.strictObject({
  componentType: z.literal('InputsSelect'), options: cliChoiceOptionsSchema.optional(), selection: cliChoiceSelectionSchema.optional(),
  multiple: z.boolean().optional(), showAll: z.boolean().optional(), allLabel: cliChoiceLabelSchema.optional(),
  filterable: z.boolean().optional(), required: z.boolean().optional(),
  style: z.enum(['default', 'simple', 'rounded', 'borderless']).optional(),
  fontSize: cliChoiceFontSize, fontWeight: z.enum(['400', '500', '600', '700']).optional(),
  textAlign: z.enum(['left', 'center', 'right']).optional(), textColor: cliTextColor, bgColor: cliTextColor,
  borderColor: cliTextColor, borderWidth: z.number().min(0).max(10).nullable().optional(),
}).refine(settings => Object.keys(settings).length > 1, '须指定至少一项下拉框设置');
const cliMetricPosition = z.enum(['top', 'right', 'bottom', 'left']).optional();
const cliMetricText = z.string().max(250).optional();
const cliMetricFontSize = z.number().min(1).optional();
export const cliIndicatorDisplaySchema = z.strictObject({
  componentType: z.literal('IndicatorCard'), name: cliMetricText, unit: cliMetricText,
  showComparison: z.boolean().optional(), comparisonPosition: cliMetricPosition,
  comparisonFormat: z.enum(['absolute', 'percent', 'absolute,percent']).optional(),
  showTrend: z.boolean().optional(), trendPosition: cliMetricPosition,
  trendUpColor: cliTextColor, trendDownColor: cliTextColor, trendNoneColor: cliTextColor,
  titleColor: cliTextColor, valueColor: cliTextColor, backgroundColor: cliTextColor, borderColor: cliTextColor,
  comparisonFollowTrend: z.boolean().optional(), comparisonColor: cliTextColor,
  titleFontSize: z.number().min(12).max(48).optional(), valueFontSize: z.number().min(12).max(72).optional(),
  comparisonFontSize: z.number().min(12).max(48).optional(), trendFontSize: z.number().min(12).max(48).optional(),
  titleFontWeight: z.enum(['normal', 'bold', '100', '200', '300', '400', '500', '600', '700', '800', '900']).optional(),
  valueFontWeight: z.enum(['normal', 'bold', '100', '200', '300', '400', '500', '600', '700', '800', '900']).optional(),
  padding: z.number().min(0).max(100).optional(), spacing: z.number().min(0).max(50).optional(),
  textAlign: z.enum(['left', 'center', 'right']).optional(), verticalAlign: z.enum(['top', 'center', 'bottom']).optional(),
  showBorder: z.boolean().optional(), borderWidth: z.number().min(0).max(10).optional(), borderRadius: z.number().min(0).max(20).optional(),
}).refine(settings => Object.keys(settings).length > 1, '须指定至少一项指标卡显示设置');
export const cliProcessDisplaySchema = z.strictObject({
  componentType: z.literal('Process'), unit: cliMetricText, type: z.enum(['line', 'circle', 'dashboard']).optional(),
  color: cliTextColor, railColor: cliTextColor, offsetDegree: z.number().optional(), processing: z.boolean().optional(),
  indicatorPlacement: z.enum(['inside', 'outside']).optional(), indicatorTextColor: cliTextColor, indicatorTextSize: cliMetricFontSize,
}).refine(settings => Object.keys(settings).length > 1, '须指定至少一项进度条显示设置');
export const cliDialDisplaySchema = z.strictObject({
  componentType: z.literal('Dial'), dialShape: z.enum(['full', 'half', 'threeQuarter']).optional(),
  min: z.number().optional(), max: z.number().optional(), splitNumber: z.int().positive().optional(),
  startAngle: z.number().optional(), endAngle: z.number().optional(), clockwise: z.boolean().optional(),
  progress: z.strictObject({ show: z.boolean().optional(), width: z.number().nonnegative().optional(), roundCap: z.boolean().optional() })
    .refine(fields => Object.keys(fields).length > 0, '须指定进度样式').optional(),
  axisLabel: z.strictObject({ show: z.boolean().optional(), color: cliTextColor, fontSize: cliMetricFontSize })
    .refine(fields => Object.keys(fields).length > 0, '须指定刻度值样式').optional(),
  detail: z.strictObject({ show: z.boolean().optional(), formatter: cliMetricText, color: cliTextColor, fontSize: cliMetricFontSize, valueAnimation: z.boolean().optional() })
    .refine(fields => Object.keys(fields).length > 0, '须指定数值样式').optional(),
  pointer: z.strictObject({ show: z.boolean().optional(), width: z.number().nonnegative().optional() })
    .refine(fields => Object.keys(fields).length > 0, '须指定指针样式').optional(),
}).refine(settings => Object.keys(settings).length > 1, '须指定至少一项仪表盘显示设置');
const cliMetricLabelPosition = z.union([z.enum(['left', 'right', 'top', 'bottom', 'center', 'middle']),
  z.string().regex(/^-?\d+(?:\.\d+)?%$/).max(16), z.number()]).optional();
export const cliPieCircleDisplaySchema = z.strictObject({
  componentType: z.literal('PieCircle'), precision: z.int().min(0).max(4).optional(),
  circleShape: z.strictObject({ style: z.enum(['solid', 'segmented']).optional(), segmentCount: z.int().min(1).max(720).optional(),
    segmentGap: z.number().min(0).max(30).optional(), angleRange: z.number().min(1).max(360).optional(),
    startAngle: z.number().min(0).max(360).optional(),
  }).refine(fields => Object.keys(fields).length > 0, '须指定圆环形态设置').optional(),
  centerLabel: z.strictObject({ show: z.boolean().optional(), left: cliMetricLabelPosition, top: cliMetricLabelPosition,
    textStyle: z.strictObject({ color: cliTextColor, fontSize: z.number().nonnegative().optional() })
      .refine(fields => Object.keys(fields).length > 0, '须指定中心文字样式').optional(),
  }).refine(fields => Object.keys(fields).length > 0, '须指定中心标签设置').optional(),
}).refine(settings => Object.keys(settings).length > 1, '须指定至少一项圆形进度显示设置');
export const cliWaterPoloDisplaySchema = z.strictObject({
  componentType: z.literal('WaterPolo'), maxValue: z.number().min(1).nullable().optional(),
  displayType: z.enum(['percent', 'value']).optional(), valueAnimation: z.boolean().optional(), shakeAnimation: z.boolean().optional(),
  shape: z.enum(['circle', 'rect', 'roundRect', 'triangle', 'diamond', 'pin', 'arrow']).optional(),
  label: z.strictObject({ show: z.boolean().optional(), position: z.enum(['inside', 'top', 'bottom']).optional(),
    color: cliTextColor, insideColor: cliTextColor, fontSize: z.number().min(12).max(100).nullable().optional(),
    fontWeight: z.enum(['normal', 'bold', 'bolder', 'lighter']).optional(),
  }).refine(fields => Object.keys(fields).length > 0, '须指定水球标签设置').optional(),
  waveAnimation: z.boolean().optional(), waveCount: z.int().min(1).max(20).optional(), amplitude: z.number().nonnegative().optional(),
}).refine(settings => Object.keys(settings).length > 1, '须指定至少一项水球显示设置');
export const cliSvgMapDisplaySchema = z.strictObject({
  componentType: z.literal('SvgMap3D'), backgroundColor: cliTextColor,
  surfaceImagery: z.enum(['style', 'earth', 'earth-gold', 'earth-ice', 'earth-jade']).optional(),
  outlineColor: cliTextColor, borderColor: cliTextColor, sideColor: cliTextColor, topColor: cliTextColor,
  outlineWidth: z.number().min(0).max(8).optional(), sideHeight: z.number().min(0).max(20).optional(),
  cameraFov: z.number().min(1).max(120).optional(),
  showLabels: z.boolean().optional(), labelColor: cliTextColor, labelSize: z.number().min(.4).max(10).optional(),
  showBase: z.boolean().optional(),
  drillDown: z.enum(['none', 'singleClick', 'doubleClick']).optional(),
});
export const cliEntityTreeDisplaySchema = z.strictObject({
  componentType: z.literal('EntityTree'), heading: cliLayerNameSchema.optional(), compact: z.boolean().optional(),
  sampleNodes: z.array(z.strictObject({
    entity: z.string().trim().min(1).max(100), parent: z.string().trim().min(1).max(100).nullable(),
    name: cliLayerNameSchema,
  })).min(1).max(300).optional(),
});
export const cliStationOverviewDisplaySchema = z.strictObject({
  componentType: z.literal('StationOverviewPanel'),
  panel: z.enum(['focus', 'score', 'risk', 'trend', 'messages', 'devices', 'overview',
    'systemOverview', 'equipmentLedger', 'pendingMessages', 'sceneDevices']),
});
const cliStationBimModels = z.array(z.strictObject({
    floor: z.enum(['b1f', '1f', '1mf', '2f', '2mf']),
    layer: z.enum(['structure', 'fas', 'pipe', 'elec', 'tank', 'zones']),
    url: z.string().max(512).regex(/^\/models\/[\w-]+\/versions\/[\w-]+\/[\w.%~-]+\.glb$/i),
  })).max(40);
export const cliWaterSystemDisplaySchema = z.strictObject({
  componentType: z.literal('WaterSystemMonitor'),
  streamUrl: cliFlvStreamUrl.nullable().optional(), bimModels: cliStationBimModels.optional(),
}).refine(settings => settings.streamUrl !== undefined || settings.bimModels !== undefined, '请指定消防水系统的资源');
export const cliStationDomainDisplaySchema = z.strictObject({
  componentType: z.literal('StationDomainMonitor'), domain: z.enum(['evac', 'elec', 'video', 'alarm']).optional(),
  bimModels: cliStationBimModels.optional(),
  cameraSources: z.array(z.strictObject({ id: z.string().trim().min(1).max(96), primary: cliFlvStreamUrl, infrared: cliFlvStreamUrl.optional() })).max(100).optional(),
}).refine(settings => Object.keys(settings).length > 1, '请指定站区监测页面的设置');
export const cliStationDisposalDisplaySchema = z.strictObject({
  componentType: z.literal('StationDisposalCenter'), view: z.enum(['alarm', 'work']).optional(),
  bimModels: cliStationBimModels.optional(),
}).refine(settings => settings.view !== undefined || settings.bimModels !== undefined, '请指定告警处置页面的设置');
export const cliStationEmergencyDisplaySchema = z.strictObject({
  componentType: z.literal('StationEmergencyCenter'), view: z.enum(['board', 'plan']).optional(),
  bimModels: cliStationBimModels.optional(), outdoorModels: cliStationBimModels.optional(),
}).refine(settings => settings.view !== undefined || settings.bimModels !== undefined || settings.outdoorModels !== undefined, '请指定应急指挥页面的设置');
export const cliStationOperationsDisplaySchema = z.strictObject({
  componentType: z.literal('StationOperations'), view: z.enum(['work', 'maintain', 'patrol', 'special']),
});
export const cliW3DEditorDisplaySchema = z.strictObject({
  componentType: z.literal('W3DEditor'), showToolbar: z.boolean().optional(),
  subroutePageUids: z.array(cliProjectIdSchema).max(200).optional(),
}).refine(settings => settings.showToolbar !== undefined || settings.subroutePageUids !== undefined, '请指定要修改的三维显示选项');
export const cliPageDisplaySchema = z.strictObject({
  op: z.literal('page.component.configure-display'), target: cliLayerTargetSchema,
  settings: z.discriminatedUnion('componentType', [
    cliCartesianDisplaySchema, cliPieDisplaySchema, cliTableDisplaySchema,
    cliTextCommonDisplaySchema, cliTextParagraphDisplaySchema, cliTextGradientDisplaySchema, cliTextBarrageDisplaySchema,
    cliImageDisplaySchema, cliImageCarouselDisplaySchema, cliVideoDisplaySchema, cliFlvDisplaySchema,
    cliButtonDisplaySchema, cliInputDisplaySchema, cliPaginationDisplaySchema,
    cliTabDisplaySchema, cliRadioDisplaySchema, cliSelectDisplaySchema,
    cliIndicatorDisplaySchema, cliProcessDisplaySchema, cliDialDisplaySchema, cliPieCircleDisplaySchema, cliWaterPoloDisplaySchema,
    cliSvgMapDisplaySchema, cliEntityTreeDisplaySchema, cliStationOverviewDisplaySchema, cliWaterSystemDisplaySchema,
    cliStationDomainDisplaySchema, cliStationDisposalDisplaySchema, cliStationEmergencyDisplaySchema, cliStationOperationsDisplaySchema, cliW3DEditorDisplaySchema,
  ]),
});
export type CliPageDisplayOperation = z.infer<typeof cliPageDisplaySchema>;
const cliStaticDataField = z.string().trim().min(1).max(120);
const cliStaticDataCell = z.union([z.string().max(1000), z.number(), z.boolean(), z.null()]);
const cliStaticDataCategory = z.union([z.string().min(1).max(1000), z.number()]);
export const cliStaticPageDataSchema = z.discriminatedUnion('componentType', [
  z.strictObject({
    componentType: z.enum(['BarCommon', 'LineCommon']), columns: z.array(cliStaticDataField).min(2).max(32),
    rows: z.array(z.tuple([cliStaticDataCategory], z.number().nullable())).max(1000),
  }),
  z.strictObject({
    componentType: z.literal('PieCommon'), columns: z.tuple([cliStaticDataField, cliStaticDataField]),
    rows: z.array(z.tuple([cliStaticDataCategory, z.number().nonnegative().nullable()])).max(1000),
  }),
  z.strictObject({
    componentType: z.literal('TablesBasic'),
    columns: z.array(z.strictObject({ key: cliStaticDataField, title: cliStaticDataField })).min(1).max(32),
    rows: z.array(z.array(cliStaticDataCell).max(32)).max(1000),
  }),
  z.strictObject({ componentType: z.literal('Dial'), value: z.number().nullable() }),
  z.strictObject({ componentType: z.enum(['Process', 'PieCircle']), value: z.number().min(0).max(100).nullable() }),
  z.strictObject({ componentType: z.literal('WaterPolo'), ratio: z.number().min(0).max(1).nullable() }),
  z.strictObject({
    componentType: z.literal('IndicatorCard'), title: cliStaticDataField, unit: z.string().max(40).optional(),
    value: z.number().nullable(), previousValue: z.number().nullable().optional(),
  }),
]);
export const cliPageStaticDataSchema = z.strictObject({
  op: z.literal('page.component.set-static-data'), target: cliLayerTargetSchema, data: cliStaticPageDataSchema,
});
export type CliPageStaticDataOperation = z.infer<typeof cliPageStaticDataSchema>;
const cliContainerFlexSchema = z.strictObject({
  direction: z.enum(['row', 'column', 'row-reverse', 'column-reverse']).optional(),
  gap: z.number().nonnegative().optional(),
  justifyContent: z.enum(['flex-start', 'center', 'flex-end', 'space-between', 'space-around', 'space-evenly']).optional(),
  alignItems: z.enum(['flex-start', 'center', 'flex-end', 'stretch']).optional(),
  wrap: z.boolean().optional(),
});
const cliContainerGridSchema = z.strictObject({
  columns: z.number().int().min(1).max(256).optional(),
  rows: z.number().int().min(1).max(256).optional(),
  gap: z.number().nonnegative().optional(),
});
export const cliPageContainerLayoutSchema = z.strictObject({
  op: z.literal('page.container.configure-layout'), target: cliLayerTargetSchema,
  patch: z.strictObject({
    layout: z.enum(['free', 'flow', 'flex', 'grid']).optional(),
    layoutEngine: z.enum(['css', 'legacy']).optional(),
    padding: z.number().nonnegative().optional(),
    overflow: z.enum(['hidden', 'visible', 'auto']).optional(),
    flexItemAutoWidth: z.boolean().optional(),
    flexConfig: cliContainerFlexSchema.refine(value => Object.keys(value).length > 0, '须指定弹性布局设置').optional(),
    gridConfig: cliContainerGridSchema.refine(value => Object.keys(value).length > 0, '须指定网格设置').optional(),
  }).refine(value => Object.keys(value).length > 0, '须指定至少一项容器布局设置'),
});
export type CliPageContainerLayoutOperation = z.infer<typeof cliPageContainerLayoutSchema>;
const cliComponentBlendMode = z.enum([
  'normal', 'multiply', 'overlay', 'screen', 'darken', 'lighten', 'color-dodge', 'color-burn', 'hard-light', 'soft-light',
  'difference', 'exclusion', 'hue', 'saturation', 'color', 'luminosity',
]);
const cliComponentMountAnimation = z.enum([
  'bounce', 'flash', 'pulse', 'rubberBand', 'headShake', 'swing', 'tada', 'wobble', 'jello',
  'fadeIn', 'fadeInLeft', 'fadeInRight', 'fadeInUp', 'fadeInDown', 'fadeInLeftBig', 'fadeInRightBig', 'fadeInUpBig', 'fadeInDownBig',
  'rotateIn', 'rotateInDownLeft', 'rotateInDownRight', 'rotateInUpLeft', 'rotateInUpRight',
  'bounceIn', 'bounceInLeft', 'bounceInRight', 'bounceInUp', 'bounceInDown',
  'lightSpeedInRight', 'lightSpeedInLeft', 'lightSpeedOutRight', 'lightSpeedOutLeft', 'flip', 'flipInX', 'flipInY', 'rollIn',
  'zoomIn', 'zoomInLeft', 'zoomInRight', 'zoomInUp', 'zoomInDown', 'slideInLeft', 'slideInRight', 'slideInUp', 'slideInDown',
]);
const cliComponentFilterRatio = z.number().min(0).max(2).optional();
export const cliPageAppearanceSchema = z.strictObject({
  op: z.literal('page.component.configure-appearance'), target: cliLayerTargetSchema,
  patch: z.strictObject({
    opacity: cliLayerPatchSchema.shape.opacity,
    rotateZ: z.number().optional(), rotateX: z.number().optional(), rotateY: z.number().optional(),
    skewX: z.number().optional(), skewY: z.number().optional(),
    blendMode: cliComponentBlendMode.optional(),
    filterShow: z.boolean().optional(), hueRotate: z.number().min(0).max(360).optional(),
    saturate: cliComponentFilterRatio, contrast: cliComponentFilterRatio, brightness: cliComponentFilterRatio,
    animation: cliComponentMountAnimation.nullable().optional(),
  }).refine(value => Object.keys(value).length > 0, '须指定至少一项组件外观设置'),
});
export type CliPageAppearanceOperation = z.infer<typeof cliPageAppearanceSchema>;
export const cliPageOperationSchema = z.discriminatedUnion('op', [
  cliLayerRenameSchema, cliLayerUpdateSchema, cliLayerSetLockedSchema, cliLayerAddSchema, cliDataBindingSchema, cliPageDataAccessSchema, cliPageComparisonSchema, cliPageTableAnalysisSchema, cliPageTableQuerySchema, cliPageChartQuerySchema,
  cliPageDataUnbindSchema, cliPageStaticDataSchema,
  cliPageCanvasUpdateSchema, cliPageContainerLayoutSchema, cliPageAppearanceSchema,
  ...cliPageResolutionSchema.options,
  cliComponentResponsiveSchema, cliComponentResolutionOverrideSchema,
  cliCombinationInsertSchema, cliCustomComponentInsertSchema, cliPageBlockUpdateSchema, cliPageMediaSchema, cliPageMediaStreamSchema, cliPageDisplaySchema,
  ...cliPageStructureSchema.options,
  ...cliPageVariableSchema.options,
  ...cliPageEventSchema.options,
]);
export type CliPageOperation = z.infer<typeof cliPageOperationSchema>;
export type CliLayerPatch = z.infer<typeof cliLayerPatchSchema>;

export const cliSceneIdSchema = z.string().min(1).max(128);
const cliSceneTargetSchema = z.union([
  z.strictObject({ id: cliSceneIdSchema }),
  z.strictObject({ name: cliSceneIdSchema }),
]);
const cliSceneVectorSchema = z.tuple([z.number(), z.number(), z.number()]);
const cliSceneAxesSchema = z.strictObject({ x: z.number().optional(), y: z.number().optional(), z: z.number().optional() })
  .refine(value => Object.keys(value).length > 0, '请指定至少一个轴');
const cliSceneVectorPatch = cliSceneVectorSchema.or(cliSceneAxesSchema);
const cliSceneTransformFields = {
  position: cliSceneVectorPatch.optional(),
  rotation: cliSceneVectorPatch.optional(),
  scale: cliSceneVectorPatch.or(z.number()).optional(),
};
export const cliMeshTypeSchema = z.enum([
  'Box', 'Plane', 'Circle', 'Sphere', 'Cylinder', 'Cone', 'Torus', 'Ring', 'TorusKnot', 'Capsule',
  'Dodecahedron', 'Icosahedron', 'Octahedron', 'Tetrahedron',
]);
const meshSize = z.number().min(0.01).max(200);
const meshRadius = z.number().min(0.01).max(100);
const meshSegments = z.number().int().min(1).max(128);
const meshRadialSegments = z.number().int().min(3).max(128);
const meshAngularSegments = z.number().int().min(3).max(256);
const cliMeshGeometrySchema = z.strictObject({
  type: cliMeshTypeSchema.optional(),
  width: meshSize.optional(), height: meshSize.optional(), depth: meshSize.optional(), length: meshSize.optional(),
  radius: meshRadius.optional(), innerRadius: meshRadius.optional(), outerRadius: meshRadius.optional(),
  radiusTop: z.number().min(0).max(100).optional(), radiusBottom: z.number().min(0).max(100).optional(),
  tube: z.number().min(0.01).max(20).optional(),
  widthSegments: meshSegments.optional(), heightSegments: meshSegments.optional(), depthSegments: meshSegments.optional(),
  radialSegments: meshRadialSegments.optional(), thetaSegments: meshAngularSegments.optional(), phiSegments: meshSegments.optional(),
  tubularSegments: meshAngularSegments.optional(), capSegments: z.number().int().min(1).max(64).optional(),
  arc: z.number().min(0.01).max(2 * Math.PI).optional(),
  p: z.number().int().min(1).max(16).optional(), q: z.number().int().min(1).max(16).optional(),
  detail: z.number().int().min(0).max(5).optional(), openEnded: z.boolean().optional(),
}).refine(value => Object.keys(value).length > 0, '请指定几何体类型或参数');
const meshColor = z.string().regex(/^#[a-fA-F0-9]{6}$/);
const meshRatio = z.number().min(0).max(1);
export const cliMeshMaterialSchema = z.strictObject({
  color: meshColor.optional(), emissive: meshColor.optional(), emissiveIntensity: z.number().min(0).max(2).optional(),
  opacity: meshRatio.optional(), transparent: z.boolean().optional(), wireframe: z.boolean().optional(),
  metalness: meshRatio.optional(), roughness: meshRatio.optional(), side: z.union([z.literal(0), z.literal(1), z.literal(2)]).optional(),
}).refine(value => Object.keys(value).length > 0, '请指定材质属性');
const cliMeshConfigFields = {
  geometry: cliMeshGeometrySchema.optional(),
  material: cliMeshMaterialSchema.optional(),
  castShadow: z.boolean().optional(),
  receiveShadow: z.boolean().optional(),
};
const cliSceneNameSchema = z.string().trim().min(1).max(128);
const cliModelPositiveInteger = z.int().positive();
const cliModelOrganizationTag = z.string().trim().max(128);
const cliModelLodRatio = z.number().min(0.001).max(1);
const cliModelGovernanceSchema = z.strictObject({
  enabled: z.boolean().optional(),
  organization: z.strictObject({ zone: cliModelOrganizationTag, floor: cliModelOrganizationTag, chunk: cliModelOrganizationTag }).partial().optional(),
  distanceCulling: z.strictObject({ enabled: z.boolean(), maxVisibleDistance: cliModelPositiveInteger }).partial().optional(),
  lod: z.strictObject({
    enabled: z.boolean(), midDistance: cliModelPositiveInteger, farDistance: cliModelPositiveInteger,
    mediumMeshRatio: cliModelLodRatio, lowMeshRatio: cliModelLodRatio, preserveInteractiveMeshes: z.boolean(),
  }).partial().optional(),
  streaming: z.strictObject({ enabled: z.boolean() }).optional(),
  thresholds: z.strictObject({ trianglesWarning: z.int().nonnegative(), meshesWarning: z.int().nonnegative() }).partial().optional(),
});
export const cliModelSettingsSchema = z.strictObject({
  sizeMode: z.enum(['scale', 'fit']).optional(), targetSize: z.number().positive().optional(),
  castShadow: z.boolean().optional(), receiveShadow: z.boolean().optional(),
  animations: z.boolean().optional(), autoPlayAnimation: z.boolean().optional(),
  colliderOnly: z.boolean().optional(), performanceMode: z.boolean().optional(),
  materialMode: z.enum(['original', 'baked-basic']).optional(),
  largeScene: cliModelGovernanceSchema.optional(),
}).refine(settings => Object.keys(settings).length > 0, '须指定至少一项模型配置');
export type CliModelSettings = z.infer<typeof cliModelSettingsSchema>;
const cliStationFacilitiesSchema = z.strictObject({
  preset: z.enum(['none', 'yiwuStation']),
  ticketGates: z.boolean(), departureBoards: z.boolean(), serviceDesks: z.boolean(), rotateTimetable: z.boolean(),
}).partial().optional();
const cliScenePatchSchema = z.strictObject({
  name: cliSceneNameSchema.optional(),
  visible: z.boolean().optional(),
  previewVisible: z.boolean().optional(),
  ...cliSceneTransformFields,
  ...cliMeshConfigFields,
  modelSettings: cliModelSettingsSchema.optional(),
  stationFacilities: cliStationFacilitiesSchema,
  stationAppearance: z.strictObject({
    bakedLighting: z.boolean(), reflectionStrength: z.number().min(0).max(2), ambientOcclusion: z.boolean(),
    renderQuality: z.enum(['performance', 'balanced', 'high']),
  }).partial().optional(),
});
const cliSceneAddFields = {
  op: z.literal('scene.component.add'),
  componentType: z.enum(['Mesh', 'FireDrill', 'InstancedModel']),
  name: cliSceneNameSchema.optional(),
  ref: cliLayerRefSchema.optional(),
  ...cliSceneTransformFields,
  ...cliMeshConfigFields,
  stationFacilities: cliStationFacilitiesSchema,
};
const cliSceneUpdateFields = {
  op: z.literal('scene.component.update'),
  target: cliLayerTargetSchema,
  patch: cliScenePatchSchema,
};
const cliSceneModelAddFields = {
  op: z.literal('scene.model.add'),
  model: cliModelReferenceSchema,
  modelSettings: cliModelSettingsSchema.optional(),
  name: cliSceneNameSchema.optional(),
  ref: cliLayerRefSchema.optional(),
};
const cliSceneModelBindFields = {
  op: z.literal('scene.model.bind'),
  model: cliModelReferenceSchema,
  target: cliLayerTargetSchema,
};
const cliSceneDataAccessFields = {
  op: z.literal('scene.component.bind-data-access'),
  target: cliLayerTargetSchema,
  dataAccess: cliDataAccessReference,
  property: z.string().min(1).max(80),
  field: cliDataFieldSchema,
  parameters: cliDataParameters,
  runOnLoad: z.boolean().default(false),
};
export const cliSceneAddSchema = z.strictObject(cliSceneAddFields);
export const cliSceneUpdateSchema = z.strictObject(cliSceneUpdateFields);
export const cliSceneSetLockedSchema = z.strictObject({
  op: z.literal('scene.component.set-locked'),
  target: cliLayerTargetSchema,
  locked: z.boolean(),
});
export const cliSceneDataUnbindSchema = z.strictObject({
  op: z.literal('scene.component.unbind-data-access'), target: cliLayerTargetSchema,
  bindingId: z.string().min(1).max(128),
});
export const cliSceneCopySchema = z.strictObject({
  op: z.literal('scene.component.duplicate'),
  target: cliLayerTargetSchema,
  name: cliSceneNameSchema.optional(),
  ref: cliLayerRefSchema.optional(),
});
export const cliSceneRemoveSchema = z.strictObject({
  op: z.literal('scene.component.remove'),
  target: cliLayerTargetSchema,
});
export const cliSceneModelAddSchema = z.strictObject(cliSceneModelAddFields);
export const cliSceneModelBindSchema = z.strictObject(cliSceneModelBindFields);
export const cliSceneDataAccessSchema = z.strictObject(cliSceneDataAccessFields);
export type CliSceneDataAccess = z.infer<typeof cliSceneDataAccessSchema>;
export const cliSceneVariableAddSchema = cliVariableAddSchema.extend({ op: z.literal('scene.variable.add') });
export const cliSceneVariableUpdateSchema = cliVariableUpdateSchema.extend({ op: z.literal('scene.variable.update') });
export const cliSceneVariableResetSchema = cliVariableResetSchema.extend({ op: z.literal('scene.variable.reset') });
export const cliSceneVariableRemoveSchema = cliVariableRemoveSchema.extend({ op: z.literal('scene.variable.remove') });
const cliSceneVariableSource = z.strictObject({ scope: z.enum(['scene', 'page']), target: cliVariableTargetSchema });
export const cliSceneVariableBindSchema = z.strictObject({
  op: z.literal('scene.component.bind-variable'),
  target: cliLayerTargetSchema,
  property: z.enum(['position', 'rotation', 'scale', 'visible', 'previewVisible', 'locked']),
  variable: cliSceneVariableSource.nullable(),
});
const cliSceneVariableSchemas = [
  cliSceneVariableAddSchema, cliSceneVariableUpdateSchema, cliSceneVariableResetSchema,
  cliSceneVariableRemoveSchema, cliSceneVariableBindSchema,
] as const;
export type CliSceneVariableOperation = z.infer<(typeof cliSceneVariableSchemas)[number]>;
const cliEmbeddedVariables = cliSceneVariableSchemas.map(schema => schema.extend({ scene: cliSceneTargetSchema }));
export const cliSceneEventTriggerSchema = z.enum(['onClick', 'onDoubleClick', 'onHover', 'onHoverOut', 'onLoaded', 'onMounted', 'onUnmount', 'onSubrouteChange']);
const cliSceneEventPredicate = z.strictObject({
  variable: cliSceneVariableSource,
  operator: z.enum(['eq', 'ne', 'gt', 'gte', 'lt', 'lte', 'contains']),
  value: cliEventScalar,
});
const cliSceneEventEffect = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('set-variable'), variable: cliSceneVariableSource, value: z.json() }),
  z.strictObject({ action: z.literal('set-variable-from-route'), variable: cliSceneVariableSource,
    field: z.enum(['pageUid', 'pageCode', 'pageName', 'previousPageUid', 'previousPageCode']) }),
  z.strictObject({ action: z.literal('set-visible'), target: cliLayerTargetSchema, visible: z.boolean() }),
  z.strictObject({ action: z.literal('play-model-animation'), target: cliLayerTargetSchema, clip: z.number().int().nonnegative(), loop: z.boolean().optional() }),
]);
function cliSceneEventActions(depth: number): z.ZodType<CliSceneEventAction[]> {
  if (depth === 0) return z.array(cliSceneEventEffect).min(1).max(20);
  return z.array(z.discriminatedUnion('action', [
    ...cliSceneEventEffect.options,
    z.strictObject({ action: z.literal('when'), condition: cliSceneEventPredicate, actions: cliSceneEventActions(depth - 1) }),
  ])).min(1).max(20);
}
export type CliSceneEventAction = z.infer<typeof cliSceneEventEffect> |
  { action: 'when'; condition: z.infer<typeof cliSceneEventPredicate>; actions: CliSceneEventAction[] };
const cliSceneEventTargetFilter = z.strictObject({
  meshNames: z.array(z.string().trim().min(1).max(512)).max(50).optional(),
  nodePaths: z.array(z.string().trim().min(1).max(1024)).max(50).optional(),
  includeChildren: z.boolean().default(true),
}).refine(filter => Boolean(filter.meshNames?.length || filter.nodePaths?.length), '请选择至少一个模型命中目标');
export const cliSceneEventUpsertSchema = z.strictObject({
  op: z.literal('scene.event.upsert'), target: cliLayerTargetSchema, eventId: cliEventFlowIdSchema.optional(),
  trigger: cliSceneEventTriggerSchema, enabled: z.boolean().optional(),
  targetFilter: cliSceneEventTargetFilter.optional(), actions: cliSceneEventActions(3),
});
export const cliSceneEventSetEnabledSchema = z.strictObject({
  op: z.literal('scene.event.set-enabled'), target: cliLayerTargetSchema, eventId: cliEventFlowIdSchema, enabled: z.boolean(),
});
export const cliSceneEventRemoveSchema = z.strictObject({
  op: z.literal('scene.event.remove'), target: cliLayerTargetSchema, eventId: cliEventFlowIdSchema,
});
const cliSceneEventSchemas = [cliSceneEventUpsertSchema, cliSceneEventSetEnabledSchema, cliSceneEventRemoveSchema] as const;
export type CliSceneEventOperation = z.infer<(typeof cliSceneEventSchemas)[number]>;
const cliEmbeddedEvents = cliSceneEventSchemas.map(schema => schema.extend({ scene: cliSceneTargetSchema }));
const cliCameraProjectionSchema = z.enum(['perspective', 'orthographic']);
const cliCameraPoseFields = {
  projection: cliCameraProjectionSchema,
  position: cliSceneVectorSchema,
  lookAt: cliSceneVectorSchema,
  zoom: z.number().positive(),
  fov: z.number().gt(0).lt(180),
  orthographicSize: z.number().positive(),
};
const cliCameraPosePatch = z.strictObject(cliCameraPoseFields).partial()
  .refine(patch => Object.keys(patch).length > 0, '请指定要修改的视角参数');
const cliCameraViewName = z.string().trim().min(1).max(120);
const cliCameraViewId = z.string().min(1).max(180);
const cliCameraViewTarget = z.union([
  z.strictObject({ id: cliCameraViewId }),
  z.strictObject({ name: cliCameraViewName }),
  z.strictObject({ ref: cliLayerRefSchema }),
]);
export const cliSceneCameraUpdateSchema = z.strictObject({
  op: z.literal('scene.camera.update'),
  patch: z.strictObject({ ...cliCameraPoseFields, near: z.number().positive(), far: z.number().positive() })
    .partial().refine(patch => Object.keys(patch).length > 0, '请指定要修改的相机参数'),
});
export const cliSceneCameraViewAddSchema = z.strictObject({
  op: z.literal('scene.camera.view.add'), name: cliCameraViewName, camera: cliCameraPosePatch.optional(), ref: cliLayerRefSchema.optional(),
});
export const cliSceneCameraViewUpdateSchema = z.strictObject({
  op: z.literal('scene.camera.view.update'), target: cliCameraViewTarget,
  patch: z.strictObject({ name: cliCameraViewName.optional(), camera: cliCameraPosePatch.optional() })
    .refine(patch => Object.keys(patch).length > 0, '请指定视角名称或参数'),
});
export const cliSceneCameraViewApplySchema = z.strictObject({ op: z.literal('scene.camera.view.apply'), target: cliCameraViewTarget });
export const cliSceneCameraViewRemoveSchema = z.strictObject({ op: z.literal('scene.camera.view.remove'), target: cliCameraViewTarget });
const cliSceneCameraSchemas = [
  cliSceneCameraUpdateSchema, cliSceneCameraViewAddSchema, cliSceneCameraViewUpdateSchema,
  cliSceneCameraViewApplySchema, cliSceneCameraViewRemoveSchema,
] as const;
export type CliSceneCameraOperation = z.infer<(typeof cliSceneCameraSchemas)[number]>;
const cliEmbeddedCameras = cliSceneCameraSchemas.map(schema => schema.extend({ scene: cliSceneTargetSchema }));
const cliSceneTourRouteSchema = z.discriminatedUnion('source', [
  z.strictObject({ source: z.literal('scene') }),
  z.strictObject({ source: z.literal('views'), views: z.array(cliCameraViewTarget).min(2) }),
]);
export type CliSceneTourRoute = z.infer<typeof cliSceneTourRouteSchema>;
export const cliSceneTourOptionsSchema = z.strictObject({
  enabled: z.boolean().optional(),
  autoStart: z.boolean().optional(),
  loop: z.number().int().min(0).max(5).optional(),
  duration: z.number().int().min(0).max(600000).optional(),
  easing: z.enum(['linear', 'easeInQuad', 'easeOutQuad', 'easeInOutQuad', 'easeInCubic', 'easeOutCubic', 'easeInOutCubic']).optional(),
  startIndex: z.number().int().min(0).max(999).optional(),
  useViewType: z.boolean().optional(),
  syncNearFar: z.boolean().optional(),
});
export type CliSceneTourOptions = z.infer<typeof cliSceneTourOptionsSchema>;
export const cliSceneTourAddSchema = z.strictObject({
  op: z.literal('scene.tour.add'), name: cliSceneNameSchema.optional(), ref: cliLayerRefSchema.optional(),
  route: cliSceneTourRouteSchema, options: cliSceneTourOptionsSchema.optional(),
});
export const cliSceneTourUpdateSchema = z.strictObject({
  op: z.literal('scene.tour.update'), target: cliLayerTargetSchema,
  patch: cliSceneTourOptionsSchema.extend({ route: cliSceneTourRouteSchema.optional() })
    .refine(patch => Object.keys(patch).length > 0, '请指定要修改的路线或播放设置'),
});
const cliSceneTourSchemas = [cliSceneTourAddSchema, cliSceneTourUpdateSchema] as const;
const cliSceneLabelFields = {
  text: z.string().trim().min(1).max(480),
  position: cliSceneVectorSchema,
  renderMode: z.enum(['sprite', 'plane']).optional(),
  textColor: meshColor.optional(),
};
const cliSceneLabelInput = z.strictObject(cliSceneLabelFields);
export const cliSceneLabelAddSchema = z.strictObject({
  op: z.literal('scene.label.add'), name: cliSceneNameSchema.optional(), ref: cliLayerRefSchema.optional(),
  labels: z.array(cliSceneLabelInput).min(1).max(30),
});
export const cliSceneLabelAppendSchema = z.strictObject({
  op: z.literal('scene.label.append'), target: cliLayerTargetSchema,
  labels: z.array(cliSceneLabelInput).min(1).max(30),
});
export const cliSceneLabelUpdateSchema = z.strictObject({
  op: z.literal('scene.label.update'), target: cliLayerTargetSchema,
  labelId: z.string().min(1).max(128),
  patch: cliSceneLabelInput.partial().refine(value => Object.keys(value).length > 0, '请指定标签属性'),
});
const cliSceneLabelSchemas = [cliSceneLabelAddSchema, cliSceneLabelAppendSchema, cliSceneLabelUpdateSchema] as const;
const cliEmbeddedLabels = [
  cliSceneLabelAddSchema.extend({ scene: cliSceneTargetSchema }),
  cliSceneLabelAppendSchema.extend({ scene: cliSceneTargetSchema }),
  cliSceneLabelUpdateSchema.extend({ scene: cliSceneTargetSchema }),
] as const;
const cliEmbeddedTours = cliSceneTourSchemas.map(schema => schema.extend({ scene: cliSceneTargetSchema }));
export type CliSceneBackgroundResource = CliResourceReference;
const cliSceneBackground = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('color'), color: meshColor.optional() }),
  z.strictObject({ type: z.literal('gradient'), gradientTop: meshColor.optional(), gradientBottom: meshColor.optional() }),
  z.strictObject({ type: z.literal('transparent') }),
  z.strictObject({ type: z.enum(['image', 'hdr']), resource: cliResourceReferenceSchema }),
]);
const cliSceneLight = { enabled: z.boolean(), color: meshColor, intensity: z.number().nonnegative() };
const cliSceneSettingsPatch = z.strictObject({
  background: cliSceneBackground,
  renderer: z.strictObject({
    antialias: z.boolean(), alpha: z.boolean(), shadowEnabled: z.boolean(), outputColorSpace: z.enum(['srgb', 'linear']),
  }).partial(),
  controls: z.strictObject({
    enableDamping: z.boolean(), enableZoom: z.boolean(), enableRotate: z.boolean(), enablePan: z.boolean(),
    autoRotate: z.boolean(), screenSpacePanning: z.boolean(), dampingFactor: z.number().min(0).max(0.2),
    panSpeed: z.number().nonnegative(), zoomSpeed: z.number().nonnegative(), rotateSpeed: z.number().nonnegative(),
    minPolarAngle: z.number().min(0).max(Math.PI), maxPolarAngle: z.number().min(0).max(Math.PI),
    autoRotateSpeed: z.number().min(0).max(10), minDistance: z.number().nonnegative(), maxDistance: z.number().nonnegative(),
  }).partial(),
  helpers: z.strictObject({
    grid: z.strictObject({
      enabled: z.boolean(), hideInPreview: z.boolean(), size: z.number().min(50).max(500),
      divisions: z.number().int().min(1).max(200), color: meshColor,
    }).partial().optional(),
    axes: z.strictObject({ enabled: z.boolean(), size: z.number().min(1).max(50) }).partial().optional(),
  }),
  lighting: z.strictObject({
    ambient: z.strictObject(cliSceneLight).partial().optional(),
    directional: z.strictObject({
      ...cliSceneLight, position: cliSceneVectorSchema, castShadow: z.boolean(),
    }).partial().optional(),
  }),
  loading: z.strictObject({
    enabled: z.boolean(), effect: z.enum(['spinner', 'dots', 'pulse']),
    readinessTimeoutMs: z.number().int().min(1).max(2147483647),
  }).partial(),
  performance: z.strictObject({ maxFPS: z.number().int().min(1).max(240) }),
}).partial().refine(patch => Object.keys(patch).length > 0, '请指定要修改的场景设置');
export const cliSceneSettingsUpdateSchema = z.strictObject({
  op: z.literal('scene.settings.update'),
  patch: cliSceneSettingsPatch,
});
export type CliSceneSettingsPatch = z.infer<typeof cliSceneSettingsPatch>;
const cliEmbeddedSceneSettings = cliSceneSettingsUpdateSchema.extend({ scene: cliSceneTargetSchema });
const cliEmbeddedSceneAddSchema = z.strictObject({ ...cliSceneAddFields, scene: cliSceneTargetSchema });
const cliEmbeddedSceneUpdateSchema = z.strictObject({ ...cliSceneUpdateFields, scene: cliSceneTargetSchema });
const cliEmbeddedSceneSetLockedSchema = cliSceneSetLockedSchema.extend({ scene: cliSceneTargetSchema });
const cliEmbeddedSceneCopySchema = cliSceneCopySchema.extend({ scene: cliSceneTargetSchema });
const cliEmbeddedSceneRemoveSchema = cliSceneRemoveSchema.extend({ scene: cliSceneTargetSchema });
const cliEmbeddedModelAddSchema = z.strictObject({ ...cliSceneModelAddFields, scene: cliSceneTargetSchema });
const cliEmbeddedModelBindSchema = z.strictObject({ ...cliSceneModelBindFields, scene: cliSceneTargetSchema });
const cliEmbeddedDataAccessSchema = z.strictObject({ ...cliSceneDataAccessFields, scene: cliSceneTargetSchema });
const cliEmbeddedSceneDataUnbindSchema = cliSceneDataUnbindSchema.extend({ scene: cliSceneTargetSchema });
const cliSceneOperationSchema = z.discriminatedUnion('op', [
  cliSceneAddSchema, cliSceneUpdateSchema, cliSceneSetLockedSchema, cliSceneCopySchema, cliSceneRemoveSchema,
  cliSceneModelAddSchema, cliSceneModelBindSchema, cliSceneDataAccessSchema,
  cliSceneDataUnbindSchema,
  ...cliSceneVariableSchemas, ...cliSceneEventSchemas, ...cliSceneCameraSchemas, ...cliSceneTourSchemas, ...cliSceneLabelSchemas, cliSceneSettingsUpdateSchema,
]);
export type CliSceneOperation = z.infer<typeof cliSceneOperationSchema>;
export type CliScenePatch = z.infer<typeof cliScenePatchSchema>;
export type CliPageDraftOperation = CliPageOperation |
  z.infer<typeof cliEmbeddedSceneAddSchema> | z.infer<typeof cliEmbeddedSceneUpdateSchema> |
  z.infer<typeof cliEmbeddedSceneSetLockedSchema> |
  z.infer<typeof cliEmbeddedSceneCopySchema> | z.infer<typeof cliEmbeddedSceneRemoveSchema> |
  z.infer<typeof cliEmbeddedModelAddSchema> | z.infer<typeof cliEmbeddedModelBindSchema> |
  z.infer<typeof cliEmbeddedDataAccessSchema> | z.infer<typeof cliEmbeddedSceneDataUnbindSchema> | z.infer<(typeof cliEmbeddedVariables)[number]> |
  z.infer<(typeof cliEmbeddedEvents)[number]> | z.infer<(typeof cliEmbeddedCameras)[number]> |
  z.infer<typeof cliEmbeddedSceneSettings> | z.infer<(typeof cliEmbeddedTours)[number]> | z.infer<(typeof cliEmbeddedLabels)[number]>;

// 目标和对应的操作一起校验，内嵌场景必须显式选择页面中的三维图层。
export const cliPageDraftSchema = z.strictObject({
  target: z.strictObject({ kind: z.literal('page'), projectId: cliProjectIdSchema, pageUid: cliProjectIdSchema }),
  expectedRevision: z.number().int().min(1).optional(),
  operations: z.array(z.discriminatedUnion('op', [
    ...cliPageOperationSchema.options,
    cliEmbeddedSceneAddSchema, cliEmbeddedSceneUpdateSchema, cliEmbeddedSceneCopySchema, cliEmbeddedSceneRemoveSchema,
    cliEmbeddedSceneSetLockedSchema,
    cliEmbeddedModelAddSchema, cliEmbeddedModelBindSchema,
    cliEmbeddedDataAccessSchema, cliEmbeddedSceneDataUnbindSchema,
    ...cliEmbeddedVariables, ...cliEmbeddedEvents, ...cliEmbeddedCameras, ...cliEmbeddedTours, ...cliEmbeddedLabels, cliEmbeddedSceneSettings,
  ])).min(1).max(50),
});
export const cliSceneDraftSchema = z.strictObject({
  target: z.strictObject({ kind: z.literal('scene'), projectId: cliProjectIdSchema }),
  expectedRevision: z.number().int().min(1).optional(),
  operations: z.array(cliSceneOperationSchema).min(1).max(50),
});
export const cliDraftPlanSchema = cliPageDraftSchema.or(cliSceneDraftSchema);
export const cliDraftCommitSchema = z.strictObject({
  planId: cliProjectIdSchema,
  operationId: cliProjectIdSchema,
});
const runtimePageUid = z.string().min(1).max(64);
const runtimePageTargetSchema = z.strictObject({ releaseId: cliProjectIdSchema, pageUid: runtimePageUid });
const runtimeSceneId = z.string().min(1).max(128);
const runtimeStandaloneTargetSchema = z.strictObject({ releaseId: cliProjectIdSchema, sceneId: z.literal('standalone') });
const runtimeEmbeddedTargetSchema = runtimePageTargetSchema.extend({ sceneId: runtimeSceneId });
const runtimeSceneTargetSchema = z.union([runtimeStandaloneTargetSchema, runtimeEmbeddedTargetSchema]);
export const cliRuntimeTargetSchema = z.union([runtimePageTargetSchema, runtimeSceneTargetSchema]);
export type CliRuntimeTarget = z.infer<typeof cliRuntimeTargetSchema>;
const runtimeConsent = { allowCapture: z.boolean().optional(), allowVisibilityRead: z.boolean().optional() };
const runtimeSceneConsent = { ...runtimeConsent, allowModelTargets: z.boolean().optional(),
  allowCameraFocus: z.boolean().optional(), allowCameraRead: z.boolean().optional(), allowCameraTours: z.boolean().optional(),
  allowModelAnimations: z.boolean().optional(), allowPageVariables: z.literal(false).optional(), allowPageControls: z.literal(false).optional(),
  allowAnalysisControls: z.literal(false).optional() };
export const cliRuntimeRegisterSchema = z.union([
  runtimePageTargetSchema.extend({ ...runtimeConsent, allowModelTargets: z.literal(false).optional(), allowLayerControl: z.boolean().optional(),
    allowCameraFocus: z.literal(false).optional(), allowCameraRead: z.literal(false).optional(), allowCameraTours: z.literal(false).optional(),
    allowModelAnimations: z.literal(false).optional(), allowPageVariables: z.boolean().optional(), allowPageControls: z.boolean().optional(),
    allowAnalysisControls: z.boolean().optional() }),
  runtimeStandaloneTargetSchema.extend({ ...runtimeSceneConsent, allowLayerControl: z.boolean().optional() }),
  runtimeEmbeddedTargetSchema.extend({ ...runtimeSceneConsent, allowLayerControl: z.boolean().optional() }),
]);
export const cliRuntimeCameraSchema = z.strictObject({
  ...cliCameraPoseFields,
  projection: cliCameraPoseFields.projection.optional(),
  zoom: cliCameraPoseFields.zoom.optional(),
  fov: cliCameraPoseFields.fov.optional(),
  orthographicSize: cliCameraPoseFields.orthographicSize.optional(),
});
export type CliRuntimeCamera = z.infer<typeof cliRuntimeCameraSchema>;
const runtimeInvocation = {
  operationId: cliProjectIdSchema,
  sessionId: cliProjectIdSchema,
};
const runtimeViewId = cliCameraViewId;
const runtimeLayerQuery = {
  sessionId: cliProjectIdSchema,
  match: z.string().trim().min(1).max(200).optional(),
  offset: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(100).default(25),
};
export const cliRuntimeLayerListSchema = runtimePageTargetSchema.extend(runtimeLayerQuery);
export const cliRuntimeVariableListSchema = runtimePageTargetSchema.extend(runtimeLayerQuery);
export const cliRuntimePageControlListSchema = runtimePageTargetSchema.extend(runtimeLayerQuery);
export const cliRuntimeComponentListSchema = z.union([
  runtimeStandaloneTargetSchema.extend(runtimeLayerQuery),
  runtimeEmbeddedTargetSchema.extend(runtimeLayerQuery),
]);
const runtimeLayerVisibilitySchema = z.strictObject({ componentId: cliEventComponentIdSchema, visible: z.boolean() });
export type CliRuntimeLayerVisibility = z.infer<typeof runtimeLayerVisibilitySchema>;
export const cliRuntimeLayerVisibilityInvokeSchema = z.strictObject({
  ...runtimeInvocation, expected: runtimePageTargetSchema,
  action: runtimeLayerVisibilitySchema.extend({ type: z.literal('preview.layer.set-visible') }),
});
export const cliRuntimeComponentVisibilityInvokeSchema = z.strictObject({
  ...runtimeInvocation, expected: runtimeSceneTargetSchema,
  action: runtimeLayerVisibilitySchema.extend({ type: z.literal('w3d.component.set-visible') }),
});
export const cliRuntimeLayerInspectSchema = z.strictObject({
  ...runtimeInvocation, expected: runtimePageTargetSchema,
  action: z.strictObject({ type: z.literal('preview.layer.inspect'), componentId: cliEventComponentIdSchema }),
});
export const cliRuntimeComponentInspectSchema = z.strictObject({
  ...runtimeInvocation, expected: runtimeSceneTargetSchema,
  action: z.strictObject({ type: z.literal('w3d.component.inspect'), componentId: cliEventComponentIdSchema }),
});
const runtimeLayerResultSchema = z.discriminatedUnion('ok', [
  z.strictObject({ ok: z.literal(true), visible: z.boolean(), mounted: z.boolean(), bounds: z.strictObject({
    x: z.number(), y: z.number(), w: z.number().nonnegative(), h: z.number().nonnegative(),
  }).optional() }),
  z.strictObject({ ok: z.literal(false) }),
]);
export type CliRuntimeLayerResult = z.infer<typeof runtimeLayerResultSchema>;
export const cliRuntimeCaptureInvokeSchema = z.strictObject({ ...runtimeInvocation, expected: cliRuntimeTargetSchema, action: z.strictObject({ type: z.literal('preview.capture') }) });
export const cliRuntimeControlInvokeSchema = z.union([
  z.strictObject({ ...runtimeInvocation, expected: runtimePageTargetSchema, action: z.strictObject({ type: z.literal('preview.navigate'), pageUid: runtimePageUid }) }),
  z.strictObject({ ...runtimeInvocation, expected: runtimeSceneTargetSchema, action: z.strictObject({ type: z.literal('w3d.camera.apply-view'), viewId: runtimeViewId }) }),
]);
export const cliRuntimeCameraFocusInvokeSchema = z.strictObject({
  ...runtimeInvocation, expected: runtimeSceneTargetSchema,
  action: z.strictObject({ type: z.literal('w3d.camera.focus-component'), componentId: cliEventComponentIdSchema }),
});
const runtimeCameraFocusResultSchema = z.discriminatedUnion('ok', [
  z.strictObject({ ok: z.literal(true), camera: cliRuntimeCameraSchema.required({ projection: true }) }),
  z.strictObject({ ok: z.literal(false) }),
]);
export type CliRuntimeCameraFocusResult = z.infer<typeof runtimeCameraFocusResultSchema>;
export const cliRuntimeCameraInspectSchema = z.strictObject({
  ...runtimeInvocation, expected: runtimeSceneTargetSchema,
  action: z.strictObject({ type: z.literal('w3d.camera.inspect') }),
});
const observedCameraFields = {
  position: cliCameraPoseFields.position, lookAt: cliCameraPoseFields.lookAt,
  direction: cliSceneVectorSchema, zoom: cliCameraPoseFields.zoom,
};
export const cliRuntimeObservedCameraSchema = z.discriminatedUnion('projection', [
  z.strictObject({ ...observedCameraFields, projection: z.literal('perspective'), fov: cliCameraPoseFields.fov }),
  z.strictObject({ ...observedCameraFields, projection: z.literal('orthographic'), orthographicSize: cliCameraPoseFields.orthographicSize }),
]);
export type CliRuntimeObservedCamera = z.infer<typeof cliRuntimeObservedCameraSchema>;
const runtimeCameraInspectResultSchema = z.discriminatedUnion('ok', [
  z.strictObject({ ok: z.literal(true), camera: cliRuntimeObservedCameraSchema }),
  z.strictObject({ ok: z.literal(false) }),
]);
export type CliRuntimeCameraInspectResult = z.infer<typeof runtimeCameraInspectResultSchema>;
const runtimeTourStateSchema = z.enum(['idle', 'playing', 'paused']);
const runtimeTourCommandSchema = z.discriminatedUnion('mode', [
  z.strictObject({ mode: z.literal('start'), expectedState: z.literal('idle') }),
  z.strictObject({ mode: z.literal('pause'), expectedState: z.literal('playing') }),
  z.strictObject({ mode: z.literal('resume'), expectedState: z.literal('paused') }),
  z.strictObject({ mode: z.literal('stop'), expectedState: z.enum(['playing', 'paused']), resetView: z.boolean().optional() }),
]);
const runtimeTourActionSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('w3d.tour.inspect'), componentId: cliEventComponentIdSchema }),
  z.strictObject({ type: z.literal('w3d.tour.control'), componentId: cliEventComponentIdSchema, command: runtimeTourCommandSchema }),
]);
export type CliRuntimeTourAction = z.infer<typeof runtimeTourActionSchema>;
export const cliRuntimeTourInvokeSchema = z.strictObject({
  ...runtimeInvocation, expected: runtimeSceneTargetSchema, action: runtimeTourActionSchema,
});
const runtimeTourSnapshotSchema = z.strictObject({
  state: runtimeTourStateSchema, viewCount: z.number().int().min(0), viewIndex: z.number().int().min(0).nullable(),
  loopCount: z.number().int().min(0).max(5), completedLoops: z.number().int().min(0),
});
export type CliRuntimeTourSnapshot = z.infer<typeof runtimeTourSnapshotSchema>;
const runtimeTourResultSchema = z.union([
  z.strictObject({ ok: z.literal(true), tour: runtimeTourSnapshotSchema, previousState: runtimeTourStateSchema.optional() }),
  z.strictObject({ ok: z.literal(false), reason: z.literal('state-changed'), tour: runtimeTourSnapshotSchema }),
  z.strictObject({ ok: z.literal(false), reason: z.enum(['unavailable', 'unconfirmed']) }),
]);
export type CliRuntimeTourResult = z.infer<typeof runtimeTourResultSchema>;
const runtimeClipIndex = z.int().nonnegative();
const runtimeAnimationPlayback = z.strictObject({ state: runtimeTourStateSchema, activeClipIndex: runtimeClipIndex.nullable() });
const runtimeAnimationCommand = z.discriminatedUnion('mode', [
  z.strictObject({ mode: z.literal('play'), expectedState: z.literal('idle'), clipIndex: runtimeClipIndex }),
  z.strictObject({ mode: z.literal('pause'), expectedState: z.literal('playing'), expectedClipIndex: runtimeClipIndex }),
  z.strictObject({ mode: z.literal('resume'), expectedState: z.literal('paused'), expectedClipIndex: runtimeClipIndex }),
  z.strictObject({ mode: z.literal('stop'), expectedState: z.enum(['playing', 'paused']), expectedClipIndex: runtimeClipIndex }),
]);
const runtimeAnimationAction = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('w3d.animation.inspect'), componentId: cliEventComponentIdSchema,
    offset: runtimeClipIndex.default(0), limit: z.int().min(1).max(50).default(25) }),
  z.strictObject({ type: z.literal('w3d.animation.control'), componentId: cliEventComponentIdSchema, command: runtimeAnimationCommand }),
]);
export type CliRuntimeAnimationAction = z.infer<typeof runtimeAnimationAction>;
export const cliRuntimeAnimationInvokeSchema = z.strictObject({
  ...runtimeInvocation, expected: runtimeSceneTargetSchema, action: runtimeAnimationAction,
});
const runtimeAnimationSnapshot = runtimeAnimationPlayback.extend({ clipCount: runtimeClipIndex, canPlay: z.boolean() });
export type CliRuntimeAnimationSnapshot = z.infer<typeof runtimeAnimationSnapshot>;
const runtimeAnimationResult = z.union([
  z.strictObject({ ok: z.literal(true), animation: runtimeAnimationSnapshot, previous: runtimeAnimationPlayback.optional(),
    clips: z.array(z.strictObject({ index: runtimeClipIndex, name: z.string().min(1).max(250) })).max(50).optional() }),
  z.strictObject({ ok: z.literal(false), reason: z.literal('state-changed'), animation: runtimeAnimationSnapshot }),
  z.strictObject({ ok: z.literal(false), reason: z.enum(['unavailable', 'clip-not-found', 'unconfirmed']) }),
]);
export type CliRuntimeAnimationResult = z.infer<typeof runtimeAnimationResult>;
const runtimeVariableId = z.string().min(1).max(128);
const runtimeVariableMaxBytes = 32 * 1024;
export const cliRuntimeVariableValueSchema = z.json().refine(value => {
  const json = JSON.stringify(value);
  return json.length <= runtimeVariableMaxBytes && encodeURIComponent(json).replace(/%[0-9A-F]{2}/g, '_').length <= runtimeVariableMaxBytes;
}, '变量值 JSON 不得超过 32 KiB');
const runtimeVariableAction = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('preview.variable.inspect'), variableId: runtimeVariableId }),
  z.strictObject({ type: z.literal('preview.variable.set'), variableId: runtimeVariableId,
    expectedVersion: z.uuid(), value: cliRuntimeVariableValueSchema }),
]);
export type CliRuntimeVariableAction = z.infer<typeof runtimeVariableAction>;
export const cliRuntimeVariableInvokeSchema = z.strictObject({
  ...runtimeInvocation, expected: runtimePageTargetSchema, action: runtimeVariableAction,
});
const runtimeVariableSnapshot = z.strictObject({ version: z.uuid(), value: cliRuntimeVariableValueSchema });
export type CliRuntimeVariableSnapshot = z.infer<typeof runtimeVariableSnapshot>;
const runtimeVariableResult = z.union([
  z.strictObject({ ok: z.literal(true), variable: runtimeVariableSnapshot, previousVersion: z.uuid().optional() }),
  z.strictObject({ ok: z.literal(false), reason: z.literal('state-changed'), variable: runtimeVariableSnapshot }),
  z.strictObject({ ok: z.literal(false), reason: z.enum(['unavailable', 'value-unavailable', 'unconfirmed']) }),
]);
export type CliRuntimeVariableResult = z.infer<typeof runtimeVariableResult>;
export const cliRuntimeAnalysisComponentTypeSchema = z.enum([
  'TablesBasic', 'PivotTable', 'Sunburst', 'ContributionTree', 'Histogram', 'BoxPlot', 'CalendarHeatmap', 'BarLine',
]);
export const cliRuntimePageControlTypeSchema = z.enum([
  'InputsButton', 'InputsTab', 'InputsPagination', 'InputsInput', 'InputsRadioGroup', 'InputsSelect', ...cliRuntimeAnalysisComponentTypeSchema.options,
]);
export type CliRuntimePageControlType = z.infer<typeof cliRuntimePageControlTypeSchema>;
export const cliRuntimeControlChoiceValueSchema = z.union([z.string().max(512), z.number(), z.boolean(), z.null()]);
const runtimeInputText = z.string().max(4000);
const runtimeAnalysisView = z.enum(['statistics', 'records']);
const runtimeAnalysisOrder = z.strictObject({ field: cliDataFieldSchema, direction: z.enum(['asc', 'desc']) });
export const cliRuntimeAnalysisAxisPathSchema = z.array(z.strictObject({ field: cliDataFieldSchema, value: cliRuntimeControlChoiceValueSchema })).min(1).max(9);
const runtimeAnalysisGroupIndex = z.int().min(0).max(4095);
const runtimeAnalysisChoice = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('record'), key: cliRuntimeControlChoiceValueSchema }),
  z.strictObject({ kind: z.literal('bin'), index: z.int().min(0).max(99) }),
  z.strictObject({ kind: z.literal('day'), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }),
  z.strictObject({ kind: z.literal('pareto'), key: z.string().max(512) }),
  z.strictObject({ kind: z.literal(['pivot-row', 'pivot-cell', 'hierarchy-node']), path: cliRuntimeAnalysisAxisPathSchema }),
  z.strictObject({ kind: z.literal(['box-group', 'box-outliers']), groupIndex: runtimeAnalysisGroupIndex }),
  z.strictObject({ kind: z.literal('box-point'), index: z.int().min(0).max(1023) }),
]);
export type CliRuntimeAnalysisChoice = z.infer<typeof runtimeAnalysisChoice>;
const runtimeControlCommand = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('press') }),
  z.strictObject({ kind: z.literal('choose-tab'), label: z.string().min(1).max(250) }),
  z.strictObject({ kind: z.literal('set-page'), page: z.int().positive(), pageSize: z.int().positive().optional() }),
  z.strictObject({ kind: z.literal('set-text'), value: runtimeInputText.regex(/^[^\r\n]*$/, '单行输入框不能写入换行符') }),
  z.strictObject({ kind: z.literal('choose-option'), value: cliRuntimeControlChoiceValueSchema, selected: z.boolean() }),
  z.strictObject({ kind: z.literal('clear-selection') }),
  z.strictObject({ kind: z.literal('set-options-open'), open: z.boolean() }),
  z.strictObject({ kind: z.literal('search-options'), search: z.string().max(200) }),
  z.strictObject({ kind: z.literal('load-options-page'), page: z.int().min(2) }),
  z.strictObject({ kind: z.literal('set-analysis-view'), view: runtimeAnalysisView }),
  z.strictObject({ kind: z.literal('set-analysis-page'), page: z.int().min(1).max(100000) }),
  z.strictObject({ kind: z.literal('set-analysis-order'), order: runtimeAnalysisOrder.nullable() }),
  z.strictObject({ kind: z.literal('refresh-analysis') }),
  z.strictObject({ kind: z.literal('choose-analysis-value'), choice: runtimeAnalysisChoice }),
  z.strictObject({ kind: z.literal('clear-analysis-selection') }),
  z.strictObject({ kind: z.literal('move-analysis-level'), depth: z.int().min(0).max(8) }),
]);
export type CliRuntimePageControlCommand = z.infer<typeof runtimeControlCommand>;
const runtimePageControlAction = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('preview.control.inspect'), componentId: cliEventComponentIdSchema }),
  z.strictObject({ type: z.literal('preview.control.act'), componentId: cliEventComponentIdSchema,
    expectedVersion: z.uuid(), command: runtimeControlCommand }),
]);
export type CliRuntimePageControlAction = z.infer<typeof runtimePageControlAction>;
export const cliRuntimePageControlInvokeSchema = z.strictObject({
  ...runtimeInvocation, expected: runtimePageTargetSchema, action: runtimePageControlAction,
});
const runtimeSelectionState = {
  multiple: z.boolean(), required: z.boolean(),
  selected: z.array(cliRuntimeControlChoiceValueSchema).max(100),
  options: z.array(z.strictObject({ value: cliRuntimeControlChoiceValueSchema, label: z.string().max(250) })).max(100),
};
const runtimeAnalysisState = z.strictObject({
  componentType: cliRuntimeAnalysisComponentTypeSchema,
  view: runtimeAnalysisView, status: z.enum(['loading', 'ready', 'error']),
  canShowRecords: z.boolean(), asOf: z.string().max(40).nullable(),
  page: z.int().positive().nullable(), pageCount: z.int().positive().nullable(), pageSize: z.int().positive().nullable(),
  order: runtimeAnalysisOrder.nullable(), orderFields: z.array(cliDataFieldSchema).max(32),
  hasSelection: z.boolean(), selected: runtimeAnalysisChoice.nullable(),
  choices: z.array(z.strictObject({ value: runtimeAnalysisChoice, label: z.string().max(250) })).max(366),
  choicesTruncated: z.boolean(),
  level: z.strictObject({ depth: z.int().min(0).max(8), canAscend: z.boolean(), nextDepth: z.int().min(1).max(8).nullable() }).optional(),
});
export type CliRuntimeAnalysisState = z.infer<typeof runtimeAnalysisState>;
export function sameRuntimeAnalysisChoice(left: CliRuntimeAnalysisChoice | null, right: CliRuntimeAnalysisChoice) {
  if (!left || left.kind !== right.kind) return false;
  if (left.kind === 'bin' && right.kind === 'bin') return left.index === right.index;
  if (left.kind === 'day' && right.kind === 'day') return left.date === right.date;
  if ('path' in left && 'path' in right) return left.path.length === right.path.length &&
    left.path.every(({ field, value }, index) => field === right.path[index].field && Object.is(value, right.path[index].value));
  if ('groupIndex' in left && 'groupIndex' in right) return left.groupIndex === right.groupIndex;
  if (left.kind === 'box-point' && right.kind === 'box-point') return left.index === right.index;
  return 'key' in left && 'key' in right && Object.is(left.key, right.key);
}
export function confirmsRuntimeAnalysisAction(command: CliRuntimePageControlCommand, state: CliRuntimeAnalysisState) {
  if (state.status !== 'ready' || !state.asOf) return false;
  switch (command.kind) {
    case 'set-analysis-view': return command.view === state.view;
    case 'set-analysis-page': return state.view === 'records' && command.page === state.page;
    case 'set-analysis-order': return state.view === 'records' && state.page === 1 && (command.order
      ? command.order.field === state.order?.field && command.order.direction === state.order.direction : state.order === null);
    case 'refresh-analysis': return true;
    case 'choose-analysis-value': return sameRuntimeAnalysisChoice(state.selected, command.choice);
    case 'clear-analysis-selection': return !state.hasSelection;
    case 'move-analysis-level': return state.view === 'statistics' && state.level?.depth === command.depth;
    default: return false;
  }
}
const runtimeControlState = z.discriminatedUnion('componentType', [
  z.strictObject({ componentType: z.literal('InputsButton'), active: z.boolean(), toggles: z.boolean() }),
  z.strictObject({ componentType: z.literal('InputsTab'), label: z.string().max(250), labels: z.array(z.string().min(1).max(250)).max(100) }),
  z.strictObject({ componentType: z.literal('InputsPagination'), page: z.int().positive(), pageSize: z.int().positive(),
    pageCount: z.int().nonnegative(), pageSizes: z.array(z.int().positive()).max(100) }),
  z.strictObject({ componentType: z.literal('InputsInput'), value: runtimeInputText, truncated: z.boolean() }),
  z.strictObject({ componentType: z.literal('InputsRadioGroup'), ...runtimeSelectionState }),
  z.strictObject({ componentType: z.literal('InputsSelect'), ...runtimeSelectionState, open: z.boolean(),
    optionsStatus: z.enum(['ready', 'loading', 'error', 'unloaded']), optionCount: z.int().nonnegative(),
    optionsSearch: z.string().max(200).optional(), optionsPage: z.int().positive().optional(), nextOptionsPage: z.int().min(2).nullable().optional() }),
  runtimeAnalysisState,
]);
export type CliRuntimePageControlState = z.infer<typeof runtimeControlState>;
export const cliRuntimePageControlSnapshotSchema = z.strictObject({ version: z.uuid(), canInteract: z.boolean(), state: runtimeControlState });
export type CliRuntimePageControlSnapshot = z.infer<typeof cliRuntimePageControlSnapshotSchema>;
const runtimeControlResult = z.union([
  z.strictObject({ ok: z.literal(true), control: cliRuntimePageControlSnapshotSchema, previousVersion: z.uuid().optional() }),
  z.strictObject({ ok: z.literal(false), reason: z.enum(['state-changed', 'invalid-choice', 'not-interactable', 'no-change', 'selection-required']), control: cliRuntimePageControlSnapshotSchema }),
  z.strictObject({ ok: z.literal(false), reason: z.enum(['unavailable', 'unconfirmed']) }),
]);
export type CliRuntimePageControlResult = z.infer<typeof runtimeControlResult>;
export const cliRuntimeModelTargetQuerySchema = z.strictObject({
  componentId: cliEventComponentIdSchema,
  match: z.string().trim().min(1).max(200).optional(),
  offset: z.number().int().min(0).default(0),
  limit: z.number().int().min(1).max(50).default(20),
});
export type CliRuntimeModelTargetQuery = z.infer<typeof cliRuntimeModelTargetQuerySchema>;
export const cliRuntimeModelTargetsInvokeSchema = z.strictObject({
  ...runtimeInvocation, expected: runtimeSceneTargetSchema,
  action: cliRuntimeModelTargetQuerySchema.extend({ type: z.literal('w3d.model.targets') }),
});
export const cliRuntimeModelTargetItemSchema = z.strictObject({
  name: z.string().max(512),
  nodePath: z.string().min(1).max(1024).nullable(),
  pathStable: z.boolean(),
  pathMatches: z.number().int().min(0),
  meshName: z.string().min(1).max(512).nullable(),
  nameMatches: z.number().int().min(0),
});
export type CliRuntimeModelTargetItem = z.infer<typeof cliRuntimeModelTargetItemSchema>;
export const cliRuntimeModelTargetResultSchema = z.discriminatedUnion('ok', [
  z.strictObject({ ok: z.literal(true), total: z.number().int().min(0), items: z.array(cliRuntimeModelTargetItemSchema).max(50) }),
  z.strictObject({ ok: z.literal(false) }),
]);
export type CliRuntimeModelTargetResult = z.infer<typeof cliRuntimeModelTargetResultSchema>;
export const cliRuntimeInvokeSchema = z.union([
  cliRuntimeControlInvokeSchema, cliRuntimeCameraFocusInvokeSchema, cliRuntimeCameraInspectSchema, cliRuntimeTourInvokeSchema,
  cliRuntimeCaptureInvokeSchema, cliRuntimeModelTargetsInvokeSchema, cliRuntimeAnimationInvokeSchema,
  cliRuntimeVariableInvokeSchema, cliRuntimePageControlInvokeSchema,
  cliRuntimeLayerVisibilityInvokeSchema, cliRuntimeComponentVisibilityInvokeSchema, cliRuntimeLayerInspectSchema, cliRuntimeComponentInspectSchema,
]);
const runtimeProof = z.string().regex(/^[a-f0-9]{64}$/);
export const cliRuntimePollSchema = z.strictObject({
  proof: runtimeProof,
  target: cliRuntimeTargetSchema,
  appliedOperationId: cliProjectIdSchema.optional(),
  appliedCamera: cliRuntimeCameraSchema.optional(),
  cameraFocus: z.strictObject({ operationId: cliProjectIdSchema, componentId: cliEventComponentIdSchema, result: runtimeCameraFocusResultSchema }).optional(),
  cameraInspect: z.strictObject({ operationId: cliProjectIdSchema, result: runtimeCameraInspectResultSchema }).optional(),
  cameraTour: z.strictObject({ operationId: cliProjectIdSchema, componentId: cliEventComponentIdSchema, result: runtimeTourResultSchema }).optional(),
  modelAnimation: z.strictObject({ operationId: cliProjectIdSchema, componentId: cliEventComponentIdSchema, result: runtimeAnimationResult }).optional(),
  pageVariable: z.strictObject({ operationId: cliProjectIdSchema, variableId: runtimeVariableId, result: runtimeVariableResult }).optional(),
  pageControl: z.strictObject({ operationId: cliProjectIdSchema, pageUid: runtimePageUid, componentId: cliEventComponentIdSchema, result: runtimeControlResult }).optional(),
  captureFailedOperationId: cliProjectIdSchema.optional(),
  modelTargets: z.strictObject({ operationId: cliProjectIdSchema, componentId: cliEventComponentIdSchema, result: cliRuntimeModelTargetResultSchema }).optional(),
  layerVisibility: z.strictObject({ operationId: cliProjectIdSchema, componentId: cliEventComponentIdSchema, result: runtimeLayerResultSchema }).optional(),
});
export const cliRuntimeCaptureUploadSchema = z.strictObject({ proof: runtimeProof, target: cliRuntimeTargetSchema, capturedAt: z.iso.datetime() });
/** CLI Key 只标识凭据本身：能力由签发账号的实时权限与工程权限决定，不再逐 Key 配置 scope。 */
export const cliCredentialIssueSchema = z.strictObject({
  name: z.string().trim().min(1).max(80),
  expiresInDays: z.number().int().min(1).max(90).default(30),
});

const cliProjectCreationFields = {
  operationId: cliProjectIdSchema,
  projectName: z.string().trim().min(1).max(120),
  description: z.string().trim().max(500).optional(),
};
export const cliCommunityCopySchema = z.strictObject({
  ...cliProjectCreationFields,
  expectedReleaseId: cliProjectIdSchema,
});
export const cliProjectCreateSchema = z.discriminatedUnion('source', [
  z.strictObject({
    ...cliProjectCreationFields,
    source: z.literal('blank'),
    projectType: z.enum(['2d', '3d']),
  }),
  z.strictObject({
    ...cliProjectCreationFields,
    source: z.literal('template'),
    templateId: cliProjectIdSchema,
    expectedReleaseId: cliProjectIdSchema,
    sceneStrategy: z.enum(['copy', 'reference']).default('copy'),
    dataMode: z.enum(['pending', 'sample']).default('pending'),
  }),
]);
export const cliProjectImportSchema = z.strictObject({
  operationId: cliProjectIdSchema,
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  projectType: z.enum(['2d', '3d']).optional(),
});
const cliVersionedWrite = {
  operationId: cliProjectIdSchema,
  expectedRevision: z.number().int().min(1).max(4294967295),
};
export const cliProjectCopySchema = z.discriminatedUnion('source', [
  z.strictObject({
    ...cliVersionedWrite, source: z.literal('draft'),
    projectName: z.string().trim().min(1).max(120).optional(),
  }),
  z.strictObject({
    operationId: cliVersionedWrite.operationId, source: z.literal('release'), releaseId: cliProjectIdSchema,
    projectName: z.string().trim().min(1).max(120).optional(),
  }),
]);
export const cliProjectDeletePlanSchema = z.strictObject({
  action: z.literal('project.delete'), projectId: cliProjectIdSchema, expectedRevision: cliVersionedWrite.expectedRevision,
});
const cliPageDimension = z.number().int().min(1).max(16384);
const cliFolderId = z.string().min(1).max(128);
const cliPageRole = z.enum(['display', 'control']);
export const cliProjectUpdateSchema = z.strictObject({
  ...cliVersionedWrite,
  projectName: z.string().trim().min(1).max(120).optional(),
  description: z.string().trim().max(500).optional(),
}).refine(({ projectName, description }) => projectName !== undefined || description !== undefined, {
  message: '请指定要更新的工程字段',
});
export const cliPageCreateSchema = z.strictObject({
  ...cliVersionedWrite,
  pageName: z.string().trim().min(1).max(120),
  description: z.string().trim().max(500).optional(),
  width: cliPageDimension.optional(),
  height: cliPageDimension.optional(),
  folderId: cliFolderId.optional(),
  pageRole: cliPageRole.default('display'),
});
const cliPageUpdateFields = z.strictObject({
  pageName: z.string().trim().min(1).max(120).optional(),
  pageCode: z.string().trim().max(120).optional(),
  description: z.string().trim().max(500).optional(),
  width: cliPageDimension.optional(),
  height: cliPageDimension.optional(),
  pageRole: cliPageRole.optional(),
  folderId: cliFolderId.nullable().optional(),
  sortOrder: z.number().int().min(0).max(2147483647).optional(),
}).refine((changes) => Object.values(changes).some((value) => value !== undefined), {
  message: '请指定要更新的页面字段',
});
export const cliPageActionSchema = z.discriminatedUnion('action', [
  z.strictObject({ ...cliVersionedWrite, pageUid: cliProjectIdSchema, action: z.literal('page.update'), changes: cliPageUpdateFields }),
  z.strictObject({
    ...cliVersionedWrite, pageUid: cliProjectIdSchema, action: z.literal('page.copy'),
    pageName: z.string().trim().min(1).max(120).optional(),
  }),
  z.strictObject({ ...cliVersionedWrite, pageUid: cliProjectIdSchema, action: z.literal('page.set-home') }),
]);
const cliFolderName = z.string().trim().min(1).max(120);
const cliFolderOrder = z.number().int().min(0).max(2147483647);
export const cliPageFolderActionSchema = z.discriminatedUnion('action', [
  z.strictObject({
    ...cliVersionedWrite, action: z.literal('page.folder.create'), name: cliFolderName,
    parentId: cliFolderId.optional(), order: cliFolderOrder.optional(),
  }),
  z.strictObject({
    ...cliVersionedWrite, action: z.literal('page.folder.update'), folderId: cliFolderId,
    changes: z.strictObject({
      name: cliFolderName.optional(), parentId: cliFolderId.nullable().optional(), order: cliFolderOrder.optional(),
    }).refine((changes) => Object.values(changes).some((value) => value !== undefined), { message: '请指定要更新的文件夹字段' }),
  }),
  z.strictObject({ ...cliVersionedWrite, action: z.literal('page.folder.delete'), folderId: cliFolderId }),
]);
export const cliPageDeletePlanSchema = z.strictObject({
  action: z.literal('page.delete'), projectId: cliProjectIdSchema, pageUid: cliProjectIdSchema,
  expectedRevision: cliVersionedWrite.expectedRevision,
});

export const cliReleaseCreateSchema = z.strictObject({
  operationId: cliProjectIdSchema,
  expectedRevision: z.number().int().min(1),
  name: z.string().trim().min(1).max(64).optional(),
  remark: z.string().trim().max(500).optional(),
});

const cliApprovalTarget = { projectId: cliProjectIdSchema, releaseId: cliProjectIdSchema };
export const cliReleaseActionPlanSchema = z.discriminatedUnion('action', [
  z.strictObject({ ...cliApprovalTarget, action: z.literal('release.publish'), expectedCurrentReleaseId: cliProjectIdSchema.nullable().optional() }),
  z.strictObject({ ...cliApprovalTarget, action: z.literal('release.restore-draft'), expectedRevision: z.number().int().min(1).max(4294967295) }),
]);
export const cliApprovalRequestSchema = cliDraftCommitSchema;
export const cliApprovalDecisionSchema = z.discriminatedUnion('decision', [
  z.strictObject({ decision: z.literal('approve'), password: z.string().min(1).max(128).optional() }),
  z.strictObject({ decision: z.literal('reject') }),
]);
export const cliCommunitySubmitPlanSchema = z.strictObject({
  action: z.literal('community.submit'),
  ...cliApprovalTarget,
  listing: z.strictObject({
    title: z.string().trim().min(1).max(255),
    description: z.string().trim().max(1000).optional(),
    category: z.string().trim().min(1).max(100).optional(),
    tags: z.array(z.string().trim().min(1).max(100)).max(30).optional(),
  }),
});

const cliTemplateMetadata = {
  name: z.string().trim().min(1).max(255),
  description: z.string().trim().max(1000).optional(),
  coverImage: z.string().trim().max(500).optional(),
  category: z.string().trim().max(100).optional(),
  tags: z.array(z.string().trim().min(1).max(100)).max(30).optional(),
};
export const cliTemplateCreatePlanSchema = z.strictObject({
  action: z.literal('template.create'), ...cliApprovalTarget,
  listing: z.strictObject({ ...cliTemplateMetadata, visibility: z.enum(['LOGIN_VISIBLE', 'PRIVATE']).optional() }),
});
export const cliTemplateUpdatePlanSchema = z.strictObject({
  action: z.literal('template.update'), projectId: cliProjectIdSchema, templateId: cliProjectIdSchema,
  changes: z.strictObject({ ...cliTemplateMetadata, name: cliTemplateMetadata.name.optional(), status: z.enum(['ENABLED', 'DISABLED']).optional() })
    .refine((value) => Object.keys(value).length > 0, '请提供至少一个待更新字段')
    .meta({ minProperties: 1 }),
});

const cliShareFields = {
  projectId: cliProjectIdSchema,
  name: z.string().trim().min(1).max(120).optional(),
  expireAt: z.iso.datetime({ offset: true }).nullable().optional(),
  maxVisits: z.number().int().min(1).max(2147483647).nullable().optional(),
};
export const cliShareActionPlanSchema = z.discriminatedUnion('action', [
  z.strictObject({
    ...cliShareFields, action: z.literal('share.create'), releaseId: cliProjectIdSchema,
    protection: z.enum(['none', 'set']).default('none'),
  }),
  z.strictObject({
    ...cliShareFields, action: z.literal('share.update'), shareId: cliProjectIdSchema,
    releaseId: cliProjectIdSchema.optional(), protection: z.enum(['keep', 'set', 'clear']).default('keep'),
  }),
  z.strictObject({ action: z.literal('share.revoke'), projectId: cliProjectIdSchema, shareId: cliProjectIdSchema }),
]);
export const cliCollaboratorIdSchema = z.string().min(1).max(64);
export const cliCollaboratorTargetTypeSchema = z.enum(['USER', 'ROLE']);
export const cliCollaboratorActionPlanSchema = z.discriminatedUnion('action', [
  z.strictObject({
    action: z.literal('collaborator.grant'), projectId: cliProjectIdSchema,
    targetType: cliCollaboratorTargetTypeSchema, targetId: cliCollaboratorIdSchema,
    permission: z.enum(['VIEW', 'EDIT']), remark: z.string().trim().max(500).optional(),
  }),
  z.strictObject({
    action: z.literal('collaborator.revoke'), projectId: cliProjectIdSchema,
    collaboratorId: cliCollaboratorIdSchema,
  }),
]);
export const cliActionPlanSchema = z.union([
  cliLibraryPublishPlanSchema,
  cliCommunitySubmitPlanSchema,
  cliTemplateCreatePlanSchema, cliTemplateUpdatePlanSchema,
  cliDataAccessUpdatePlanSchema,
  cliDataAccessQueryPlanSchema,
  cliDataModelGraphPlanSchema,
  cliDataModelQueryPlanSchema,
  cliDbSourceConnectionPlanSchema,
  cliReleaseActionPlanSchema, cliShareActionPlanSchema, cliCollaboratorActionPlanSchema,
  cliPageDeletePlanSchema, cliProjectDeletePlanSchema, cliAssetDeletePlanSchema,
]);

const cliExportFields = {
  operationId: cliProjectIdSchema,
  projectId: cliProjectIdSchema,
  format: z.enum(['project', 'runtime']).default('runtime'),
};
export const cliExportStartSchema = z.discriminatedUnion('source', [
  z.strictObject({ ...cliExportFields, source: z.literal('draft'), expectedRevision: z.number().int().min(1).max(4294967295) }),
  z.strictObject({ ...cliExportFields, source: z.literal('release'), releaseId: cliProjectIdSchema }),
]);

const chartSeriesReferenceSchema = z.string().trim().min(1).max(128);
const chartSeriesTarget = { target: chartSeriesReferenceSchema, series: chartSeriesReferenceSchema };
export const chartSeriesStyleActionSchema = z.discriminatedUnion('property', [
    z.object({ ...chartSeriesTarget, property: z.literal('color'), value: z.enum(['red', 'orange', 'yellow', 'green', 'cyan', 'blue', 'purple', 'pink', 'white', 'black', 'gray', 'auto']) }).strict(),
    z.object({ ...chartSeriesTarget, property: z.literal('label'), value: z.enum(['show', 'hide']) }).strict(),
    z.object({ ...chartSeriesTarget, property: z.literal('smooth'), value: z.enum(['on', 'off']) }).strict(),
    z.object({ ...chartSeriesTarget, property: z.literal('lineType'), value: z.enum(['solid', 'dashed', 'dotted']) }).strict(),
    z.object({ ...chartSeriesTarget, property: z.literal('seriesType'), value: z.enum(['bar', 'line']) }).strict()
]);
export type ChartSeriesStyleAction = z.infer<typeof chartSeriesStyleActionSchema>;

const tableColumnReferenceSchema = z.string().trim().min(1).max(128);
const tableColumnTarget = { target: tableColumnReferenceSchema, field: tableColumnReferenceSchema };
const tableColumnAffixes = { prefix: z.string().max(128).optional(), suffix: z.string().max(128).optional() };
export const chartTableColumnResourcePresentationCapability = 'chart.set_table_column_presentation_resource';
export const chartTableColumnPresentationActionSchema = z.discriminatedUnion('kind', [
    z.object({ ...tableColumnTarget, kind: z.literal('source') }).strict(),
    z.object({ ...tableColumnTarget, kind: z.literal('text'), ...tableColumnAffixes }).strict(),
    z.object({ ...tableColumnTarget, kind: z.literal('number'), ...tableColumnAffixes, grouping: z.boolean().optional() }).strict(),
    z.object({ ...tableColumnTarget, kind: z.literal('badge'), ...tableColumnAffixes, tone: z.enum(['neutral', 'success', 'warning', 'danger', 'accent']).optional() }).strict(),
    z.object({ ...tableColumnTarget, kind: z.literal('action'), label: z.string().max(128).optional() }).strict(),
    z.object({ ...tableColumnTarget, kind: z.literal('image'), label: z.string().max(128).optional() }).strict(),
    z.object({ ...tableColumnTarget, kind: z.literal('resource'), label: z.string().max(128).optional() }).strict()
]);
export type ChartTableColumnPresentationAction = z.infer<typeof chartTableColumnPresentationActionSchema>;

export const chartTableRowExpansionActionSchema = z.discriminatedUnion('mode', [
    z.object({ target: tableColumnReferenceSchema, mode: z.literal('source') }).strict(),
    z.object({ target: tableColumnReferenceSchema, mode: z.literal('fields'), fields: z.array(tableColumnReferenceSchema).min(1).max(32) }).strict()
]);
export type ChartTableRowExpansionAction = z.infer<typeof chartTableRowExpansionActionSchema>;

const biScalarSchema = z.union([z.string().max(4096), z.number(), z.boolean(), z.null()]);
const biFieldSchema = z.string().trim().min(1).max(128);
const biNumericTextSchema = z
    .string()
    .max(128)
    .regex(/^-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?$/);
const biNumericBoundsSchema = z.tuple([biNumericTextSchema, biNumericTextSchema]);
const biDaySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => {
    const time = Date.parse(value);
    return Number(value.slice(0, 4)) > 0 && Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value;
});
export const biAggregateSchema = z.enum(['sum', 'average', 'min', 'max', 'count']);
const biBinFilterSchema = z
    .object({
        field: biFieldSchema,
        operator: z.literal('bin'),
        bounds: z.tuple([
            z
                .string()
                .max(128)
                .regex(/^-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?$/),
            z
                .string()
                .max(128)
                .regex(/^-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?$/)
        ]),
        binCount: z.number().int().min(1).max(100),
        index: z.number().int().min(0).max(99)
    })
    .strict();
export const biFilterSchema = z.discriminatedUnion('operator', [
    z.object({ field: biFieldSchema, operator: z.literal('day'), date: biDaySchema }).strict(),
    z
        .object({
            field: biFieldSchema,
            operator: z.literal('numericRange'),
            bounds: biNumericBoundsSchema
        })
        .strict(),
    z
        .object({
            field: biFieldSchema,
            operator: z.literal('outside'),
            bounds: biNumericBoundsSchema
        })
        .strict(),
    z
        .object({
            field: biFieldSchema,
            operator: z.literal('overlap'),
            endField: biFieldSchema,
            values: z.tuple([z.number(), z.number()])
        })
        .strict(),
    biBinFilterSchema,
    z
        .object({
            field: biFieldSchema,
            operator: z.literal('values'),
            values: z.array(biScalarSchema).max(4096)
        })
        .strict(),
    z
        .object({
            field: biFieldSchema,
            operator: z.literal('range'),
            values: z.tuple([biScalarSchema, biScalarSchema])
        })
        .strict(),
    z
        .object({ field: biFieldSchema, operator: z.literal('before'), value: biScalarSchema })
        .strict()
]);
const biQueryBase = z.object({
    accessCode: z.string().trim().min(1).max(100),
    accessId: z.uuid().optional(),
    params: z
        .record(
            z.string().min(1).max(100),
            z.union([biScalarSchema, z.array(biScalarSchema).max(1000)])
        )
        .default({}),
    filters: z.array(biFilterSchema).max(32).default([]),
    timeZone: z.string().min(1).max(80).default('UTC')
});
export function resolveBIChartKind(componentType: string, analysisMode?: unknown): BIChartKind | undefined {
  if (componentType === 'BarLine') return analysisMode === 'pareto' ? 'Pareto' : undefined;
  const parsed = biChartKindSchema.safeParse(componentType);
  return parsed.success && parsed.data !== 'Pareto' ? parsed.data : undefined;
}

export function biChartQueryFields(kind: BIChartKind, option: {
  fields?: object; dimensions?: unknown; aggregate?: unknown; binCount?: unknown; calendarYear?: unknown;
}) {
  const fields = (option.fields ?? {}) as Record<string, unknown>;
  const metric = option.aggregate === 'count' ? {} : { metric: fields.value };
  if (kind === 'CalendarHeatmap') {
    const year = option.calendarYear;
    return { kind: 'calendar', timeField: fields.time, ...(year ? { year: /^\d{4}$/.test(String(year)) ? Number(year) : NaN } : {}),
      ...metric, aggregate: option.aggregate } as const;
  }
  if (kind === 'BoxPlot') return { kind: 'boxplot', metric: fields.value, ...(fields.category ? { category: fields.category } : {}) } as const;
  if (kind === 'Histogram') return { kind: 'histogram', metric: fields.value, binCount: option.binCount } as const;
  return { kind: 'aggregate', dimensions: kind === 'Pareto' ? [fields.category] : option.dimensions,
    ...(kind === 'PivotTable' && fields.column ? { column: fields.column } : {}), ...metric, aggregate: option.aggregate } as const;
}
export const biQueryRequestSchema = z.discriminatedUnion('kind', [
    biQueryBase.extend({
        kind: z.literal('calendar'),
        timeField: biFieldSchema,
        year: z.number().int().min(1).max(9999).optional(),
        metric: biFieldSchema.optional(),
        aggregate: biAggregateSchema
    }).strict(),
    biQueryBase
        .extend({
            kind: z.literal('boxplot'),
            metric: biFieldSchema,
            category: biFieldSchema.optional()
        })
        .strict(),
    biQueryBase
        .extend({
            kind: z.literal('histogram'),
            metric: biFieldSchema,
            binCount: z.number().int().min(1).max(100).default(12)
        })
        .strict(),
    biQueryBase
        .extend({
            kind: z.literal('aggregate'),
            dimensions: z.array(biFieldSchema).max(8).default([]),
            column: biFieldSchema.optional(),
            metric: biFieldSchema.optional(),
            aggregate: biAggregateSchema
        })
        .strict(),
    biQueryBase
        .extend({
            kind: z.literal('records'),
            fields: z.array(biFieldSchema).min(1).max(32),
            rowKey: biFieldSchema,
            orderBy: z
                .array(
                    z.object({ field: biFieldSchema, direction: z.enum(['asc', 'desc']) }).strict()
                )
                .max(1)
                .default([]),
            page: z.number().int().min(1).max(100000).default(1),
            pageSize: z.number().int().min(1).max(200).default(20)
        })
        .strict(),
    biQueryBase
        .extend({
            kind: z.literal('values'),
            field: biFieldSchema,
            labelField: biFieldSchema.optional(),
            search: z.string().max(200).default(''),
            page: z.number().int().min(1).max(100000).default(1),
            pageSize: z.number().int().min(1).max(100).default(50)
        })
        .strict()
]);
export const biStatisticsSchema = z
    .object({
        rows: z.number().int().nonnegative(),
        valid: z.number().int().nonnegative(),
        sum: z.number().nullable(),
        min: z.number().nullable(),
        max: z.number().nullable()
    })
    .strict();
export const biColumnSchema = z
    .object({
        name: biFieldSchema,
        label: z.string().max(256),
        type: z.enum([
            'string',
            'number',
            'bigint',
            'boolean',
            'date',
            'datetime',
            'timestamp',
            'unsupported'
        ]),
        nullable: z.boolean(),
        primary: z.boolean()
    })
    .strict();
const biQueryResultBase = z.object({
    schemaVersion: z.literal('glrich.bi-query/v1'),
    accessCode: z.string(),
    asOf: z.string()
});
export const biQueryResultSchema = z.discriminatedUnion('kind', [
    biQueryResultBase.extend({
        kind: z.literal('calendar'),
        timeField: biFieldSchema,
        year: z.number().int().min(1).max(9999),
        timeZone: z.string(),
        metric: z.string().nullable(),
        aggregate: biAggregateSchema,
        days: z.array(z.object({
            date: biDaySchema,
            statistics: biStatisticsSchema,
            filter: z.object({ field: biFieldSchema, operator: z.literal('day'), date: biDaySchema }).strict()
        }).strict()).max(366),
        total: biStatisticsSchema,
        undated: z.number().int().nonnegative()
    }).strict(),
    biQueryResultBase
        .extend({
            kind: z.literal('boxplot'),
            metric: biFieldSchema,
            category: biFieldSchema.nullable(),
            total: z
                .object({
                    rows: z.number().int().nonnegative(),
                    valid: z.number().int().nonnegative()
                })
                .strict(),
            groups: z
                .array(
                    z
                        .object({
                            groupIndex: z.number().int().nonnegative(),
                            value: biScalarSchema,
                            rows: z.number().int().nonnegative(),
                            valid: z.number().int().nonnegative(),
                            q1: z.number().nullable(),
                            median: z.number().nullable(),
                            q3: z.number().nullable(),
                            lowerWhisker: z.number().nullable(),
                            upperWhisker: z.number().nullable(),
                            fences: biNumericBoundsSchema.nullable(),
                            outlierCount: z.number().int().nonnegative()
                        })
                        .strict()
                )
                .max(4096),
            points: z
                .array(
                    z
                        .object({
                            groupIndex: z.number().int().nonnegative(),
                            value: z.number(),
                            nativeValue: biNumericTextSchema,
                            count: z.number().int().positive()
                        })
                        .strict()
                )
                .max(1024),
            totalOutliers: z.number().int().nonnegative(),
            shownOutliers: z.number().int().nonnegative(),
            truncated: z.boolean()
        })
        .strict(),
    biQueryResultBase
        .extend({
            kind: z.literal('histogram'),
            metric: biFieldSchema,
            total: z
                .object({
                    rows: z.number().int().nonnegative(),
                    valid: z.number().int().nonnegative(),
                    min: z.number().nullable(),
                    max: z.number().nullable()
                })
                .strict(),
            bins: z
                .array(
                    z
                        .object({
                            lower: z.number(),
                            upper: z.number(),
                            count: z.number().int().nonnegative(),
                            filter: biBinFilterSchema
                        })
                        .strict()
                )
                .max(100)
        })
        .strict(),
    biQueryResultBase
        .extend({
            kind: z.literal('aggregate'),
            dimensions: z.array(biFieldSchema),
            aggregate: biAggregateSchema,
            metric: z.string().nullable(),
            groups: z
                .array(
                    z
                        .object({ values: z.array(biScalarSchema), statistics: biStatisticsSchema })
                        .strict()
                )
                .max(4096),
            total: biStatisticsSchema
        })
        .strict(),
    biQueryResultBase
        .extend({
            kind: z.literal('records'),
            fields: z.array(biColumnSchema).max(33),
            rows: z.array(z.record(z.string(), biScalarSchema)).max(200),
            rowKey: biFieldSchema,
            page: z.number().int(),
            pageSize: z.number().int(),
            total: z.number().int().nonnegative()
        })
        .strict(),
    biQueryResultBase
        .extend({
            kind: z.literal('values'),
            column: biColumnSchema,
            labelColumn: biColumnSchema.nullable(),
            items: z
                .array(
                    z
                        .object({
                            value: biScalarSchema,
                            label: z.string().max(4096),
                            count: z.number().int().nonnegative()
                        })
                        .strict()
                )
                .max(100),
            page: z.number().int(),
            pageSize: z.number().int(),
            total: z.number().int().nonnegative()
        })
        .strict()
]);
export type BIQueryRequest = z.infer<typeof biQueryRequestSchema>;
export type BIQueryResult = z.infer<typeof biQueryResultSchema>;
export type BIStatistics = z.infer<typeof biStatisticsSchema>;
export type BIColumn = z.infer<typeof biColumnSchema>;
export type BIFilter = z.infer<typeof biFilterSchema>;
export function mergeBIStatistics(items: BIStatistics[]): BIStatistics {
    const rows = items.reduce((sum, item) => sum + item.rows, 0),
        valid = items.reduce((sum, item) => sum + item.valid, 0);
    const measured = items.filter((item) => item.valid > 0);
    const result = {
        rows,
        valid,
        sum: valid ? measured.reduce((sum, item) => sum + item.sum!, 0) : null,
        min: measured.length ? Math.min(...measured.map((item) => item.min!)) : null,
        max: measured.length ? Math.max(...measured.map((item) => item.max!)) : null
    };
    if (
        Object.values(result).some(
            (value) =>
                value !== null &&
                (!Number.isFinite(value) ||
                    (Number.isInteger(value) && !Number.isSafeInteger(value)))
        )
    )
        throw new RangeError('统计结果超出安全数值范围，请缩放计量单位');
    return result;
}
export function measureBIStatistics(
    statistics: BIStatistics,
    operation: z.infer<typeof biAggregateSchema>
): number | null {
    if (operation === 'count') return statistics.rows;
    if (!statistics.valid || statistics.valid !== statistics.rows) return null;
    return operation === 'average'
        ? statistics.sum! / statistics.valid
        : operation === 'min'
          ? statistics.min
          : operation === 'max'
            ? statistics.max
            : statistics.sum;
}
export const dashboardArtifactLimits = {
    draftBytes: 2 * 1024 * 1024,
    designBytes: 8 * 1024 * 1024,
    arrayLength: 4096,
    draftDepth: 21,
    designDepth: 25
} as const;

export function buildGeofenceSample(base = Date.UTC(2026, 9, 22, 0)) {
    const coordinateSystem = 'sample:workshop-plan', unit = 'm';
    const position = (entity: string, name: string, seconds: number, point: [number, number]) => ({ entity, name, at: base + seconds * 1000, point, coordinateSystem, unit });
    return { source: [{ fence: 'sample-loading', name: '示例 · 装卸作业区', coordinateSystem, unit, polygon: [[0, 0], [100, 0], [100, 60], [0, 60]], asOf: base + 150000,
        rule: { enter: true, exit: true, dwellSeconds: 60, maxGapSeconds: 90 }, sceneFeature: '',
        positions: [position('sample-truck', '运输车 01', 0, [-10, 20]), position('sample-truck', '运输车 01', 30, [20, 20]), position('sample-truck', '运输车 01', 90, [50, 30]), position('sample-truck', '运输车 01', 150, [110, 30]), position('sample-worker', '巡检员 02', 100, [65, 45]), position('sample-worker', '巡检员 02', 150, [75, 45])], events: [] }] };
}

export function buildProcessDiagramSample() {
    const port = (id: string, direction: 'in' | 'out') => ({ id, name: direction === 'in' ? '入口' : '出口', direction, medium: '示例循环水', maxConnections: 1, required: true });
    const nodes = ([['tank', '循环水箱', 'tank'], ['pump', '循环泵 P-01', 'pump'], ['filter', '过滤器 F-01', 'filter'], ['valve', '调节阀 V-01', 'valve'], ['heat', '换热器 HX-01', 'exchanger']] as const).map(([id, name, symbol], index) => ({ id, name, symbol, entity: `sample-${id}`, sceneEntity: '', sceneFeature: '', position: { x: index * 280, y: 0 }, ports: [...(index ? [port('in', 'in')] : []), ...(index < 4 ? [port('out', 'out')] : [])] }));
    const graph = { nodes, edges: nodes.slice(1).map((node, i) => ({ id: `sample-pipe-${i}`, name: `示例管线 ${i + 1}`, source: nodes[i].id, sourcePort: 'out', target: node.id, targetPort: 'in', transmits: true })), rules: { allowCycles: false, allowSelfConnections: false, propagation: { enabled: true, sourceValues: ['alarm'], stopValues: ['offline', 'maintenance'] } } };
    return { graph, dataset: { source: nodes.map(node => ({ entity: node.entity, name: node.name, status: node.id === 'pump' ? 'alarm' : 'running' })) } };
}

// 二维组件描述由组件旁 capability.json 维护；描述存在不代表已通过运行验收。
export const componentDashboardKinds = [
    'infoBar',
    'title',
    'metricRow',
    'trend',
    'trendDual',
    'compare',
    'ranking',
    'share',
    'gauge',
    'table',
    'pivot',
    'bullet',
    'stateTimeline',
    'sceneLayers',
    'sceneViews',
    'sceneFloors',
    'sceneLegend',
    'geofence',
    'processDiagram',
    'floorPlan',
    'status',
    'filterBar',
    'kpiCompare',
    'histogram',
    'boxPlot',
    'records',
    'scrollRecords',
    'eventFeed',
    'sceneToolbar',
    'statusMatrix',
    'energyFlow',
    'entityTree',
    'gantt',
    'sceneTime',
    'videoWall',
    'heatmap',
    'graph',
    'sunburst',
    'calendar',
    'parallel',
    'rangeBand',
    'cohort',
    'contribution'
] as const;

export const filterBarBlock = {
    key: 'FilterBar',
    version: 1,
    name: '全局筛选栏',
    description: '时间范围、区域、实体与重置；从同组明确映射的数据读取可选项，示例与真实来源隔离。'
} as const;

export const comparisonBlocks = [
    {
        key: 'KpiCompareGroup',
        version: 1,
        name: '指标与目标比较',
        description: '明确基期的同比、环比和迷你趋势，配合按实体聚合的目标对比；缺失基期不推算。'
    },
    {
        key: 'TrendCompare',
        version: 1,
        name: '同期趋势比较',
        description: '当前、目标、去年同期与上期同期趋势，统一筛选、时间缩放和日期选择。'
    }
] as const;

export interface ComponentBlockNode {
    key: string;
    componentType: string;
    name: string;
    attr: { x: number; y: number; w: number; h: number };
    option: Record<string, unknown>;
    children?: ComponentBlockNode[];
}

export const spatialBlocks = [
    {
        key: 'InspectionPatrolPanel',
        version: 1,
        name: '巡检计划与场景播放',
        description:
            '任务排程、来源事件、任务详情与已有 SDK 巡检路线；场景播放不替代真实任务派发和检测服务。'
    },
    {
        key: 'VehicleTrackingPanel',
        version: 1,
        name: '实体跟踪与历史查看',
        description: '人员／车辆导航、显式场景映射、临时视角跟随、可信历史快照及实体详情。'
    },
    {
        key: 'CameraMonitorPanel',
        version: 1,
        name: '摄像头点位与视频',
        description:
            '摄像头实体、点位定位、来源视频通道与详情；复用视频墙的认证、并发和连接生命周期。'
    }
] as const;
export type SpatialBlockKey = (typeof spatialBlocks)[number]['key'];

export function buildSpatialBlockNodes(
    key: SpatialBlockKey,
    width: number,
    height: number,
    dataMode: 'pending' | 'sample' | 'bound',
    scope = 'dashboard-entities',
    presentation: 'overview' | 'analysis' | 'operations' = 'overview'
): ComponentBlockNode[] {
    const common = {
        dataMode,
        dataDomain:
            key === 'InspectionPatrolPanel'
                ? 'patrol-task'
                : key === 'CameraMonitorPanel'
                  ? 'camera'
                  : 'vehicle',
        dataset: null,
        themePreset: 'industrial-dark',
        density: 'standard',
        filterScope: scope,
        interactionScope: scope,
        timeZone: 'Asia/Shanghai',
        qualityFields: ['entity', 'time'],
        rowKey: 'record',
        selectionMode: 'entities',
        fields: {
            entity: 'entity',
            parent: 'parent',
            name: 'name',
            category: 'name',
            value: 'value',
            status: 'status',
            time: 'time',
            start: 'start',
            end: 'end',
            eventId: 'record',
            message: 'message'
        },
        filterFields: {
            entity: 'entity',
            label: 'name',
            category: 'category',
            status: 'status',
            time: 'time',
            start: 'start',
            end: 'end',
            record: 'record'
        }
    };
    const node = (
        id: string,
        componentType: string,
        name: string,
        attr: ComponentBlockNode['attr'],
        option: Record<string, unknown> = {}
    ): ComponentBlockNode => ({
        key: id,
        componentType,
        name,
        attr,
        option: { ...common, heading: name, ...option }
    });
    const stacked = width < 900,
        gap = 8;
    const toolbar = (id: string, mode: string, name: string, attr: ComponentBlockNode['attr']) =>
        node(id, 'SceneToolbar', name, attr, {
            sceneRef: '',
            featureRef: '',
            controlMode: mode,
            followSelection: true,
            selectionFields: {
                entity: 'entity',
                feature: 'sceneFeature',
                sceneEntity: 'sceneEntity'
            }
        });
    const detail = (
        attr: ComponentBlockNode['attr'],
        fields: Array<{ field: string; title: string; unit?: string }>
    ) =>
        node(
            'details',
            'TablesBasic',
            key === 'InspectionPatrolPanel' ? '任务来源详情' : '所选实体详情',
            attr,
            {
                analysisMode: 'detail',
                intervalRows: key === 'InspectionPatrolPanel',
                detailFields: fields.map((item) => ({
                    ...item,
                    unit: item.unit || '',
                    visible: true
                }))
            }
        );
    if (key === 'InspectionPatrolPanel') {
        const left = Math.floor(
                (width - gap) *
                    (presentation === 'analysis'
                        ? 0.48
                        : presentation === 'operations'
                          ? 0.5
                          : 0.52)
            ),
            right = width - left - gap,
            top = Math.floor(
                (height - gap) *
                    (presentation === 'analysis'
                        ? 0.52
                        : presentation === 'operations'
                          ? 0.42
                          : 0.46)
            );
        const nodes = [
            node(
                'plan',
                'GanttChart',
                '巡检任务排程',
                { x: 0, y: 0, w: left, h: top },
                {
                    qualityFields: ['record', 'entity', 'time', 'start', 'end'],
                    ganttFields: {
                        task: 'record',
                        label: 'name',
                        progress: 'progress',
                        resources: 'resources',
                        dependencies: 'dependsOn',
                        actualStart: 'actualStart',
                        actualEnd: 'actualEnd'
                    },
                    ganttProgressUnit: 'percent',
                    ganttView: 'tasks',
                    ganttShowActual: true,
                    ganttShowDependencies: true,
                    labels: { 计划: '计划', 进行中: '进行中', 已完成: '已完成' }
                }
            ),
            node(
                'events',
                'EventFeed',
                '巡检来源事件',
                { x: 0, y: top + gap, w: left, h: height - top - gap },
                {
                    qualityFields: ['record', 'time', 'entity'],
                    statusRules: [
                        { value: '计划', label: '计划', tone: 'normal' },
                        { value: '进行中', label: '进行中', tone: 'warning' },
                        { value: '已完成', label: '已完成', tone: 'normal' }
                    ]
                }
            ),
            toolbar('playback', 'patrol', '场景巡检播放', {
                x: left + gap,
                y: 0,
                w: right,
                h: Math.max(300, top)
            }),
            detail(
                {
                    x: left + gap,
                    y: Math.max(300, top) + gap,
                    w: right,
                    h: height - Math.max(300, top) - gap
                },
                [
                    { field: 'name', title: '任务' },
                    { field: 'owner', title: '执行方' },
                    { field: 'routeName', title: '业务路线' },
                    { field: 'progress', title: '来源任务进度', unit: '%' },
                    { field: 'status', title: '来源任务状态' },
                    { field: 'time', title: '记录更新时间' }
                ]
            )
        ];
        if (stacked) {
            const h = Math.floor((height - 24) / 4);
            nodes.forEach(
                (item, i) =>
                    (item.attr = {
                        x: 0,
                        y: i * (h + gap),
                        w: width,
                        h: i === 3 ? height - i * (h + gap) : h
                    })
            );
        }
        return nodes;
    }
    const left = Math.min(
            360,
            Math.max(
                260,
                Math.round(
                    (width - gap) *
                        (presentation === 'analysis'
                            ? 0.36
                            : presentation === 'operations'
                              ? 0.26
                              : 0.3)
                )
            )
        ),
        right = width - left - gap,
        controlsH = key === 'VehicleTrackingPanel' ? 240 : 220;
    const nodes = [
        node(
            'entities',
            'EntityTree',
            key === 'VehicleTrackingPanel' ? '实时实体导航' : '摄像头导航',
            { x: 0, y: 0, w: left, h: height }
        ),
        toolbar(
            'controls',
            key === 'VehicleTrackingPanel' ? 'tracking' : 'camera',
            key === 'VehicleTrackingPanel' ? '实体定位与临时跟随' : '摄像头点位定位',
            { x: left + gap, y: 0, w: right, h: controlsH }
        )
    ];
    if (key === 'VehicleTrackingPanel') {
        const timeH = Math.max(
            240,
            Math.floor(
                (height - controlsH - 16) *
                    (presentation === 'analysis'
                        ? 0.52
                        : presentation === 'operations'
                          ? 0.44
                          : 0.48)
            )
        );
        nodes.push(
            node(
                'history',
                'SceneTimeController',
                '可信历史快照',
                { x: left + gap, y: controlsH + gap, w: right, h: timeH },
                {
                    sceneRef: '',
                    trackerRef: '',
                    timeScope: `${scope}-time`,
                    currentValue: null,
                    isPlaying: false
                }
            ),
            detail(
                {
                    x: left + gap,
                    y: controlsH + timeH + 16,
                    w: right,
                    h: height - controlsH - timeH - 16
                },
                [
                    { field: 'name', title: '实体' },
                    { field: 'status', title: '实时状态' },
                    { field: 'speed', title: '来源速度', unit: 'km/h' },
                    { field: 'battery', title: '来源电量', unit: '%' },
                    { field: 'time', title: '观测时间' }
                ]
            )
        );
    } else {
        const bodyY = controlsH + gap,
            videoH = Math.min(
                Math.floor(
                    (height - bodyY - gap) *
                        (presentation === 'analysis'
                            ? 0.72
                            : presentation === 'operations'
                              ? 0.62
                              : 0.68)
                ),
                height - bodyY - gap - 220
            );
        nodes.push(
            node(
                'video',
                'VideoWall',
                '来源视频通道',
                { x: left + gap, y: bodyY, w: right, h: videoH },
                {
                    fields: {
                        ...common.fields,
                        channel: 'channel',
                        url: 'url',
                        protocol: 'protocol',
                        poster: 'poster',
                        auth: 'auth',
                        resource: 'resourceId',
                        sceneFeature: 'sceneFeature',
                        sceneEntity: 'sceneEntity'
                    },
                    sampleMediaPreset: 'none',
                    linkScene: true,
                    sceneRef: '',
                    followSelection: true,
                    layout: 'quad',
                    maxConcurrent: 4,
                    currentChannel: null,
                    slots: [],
                    qualityFields: ['channel', 'entity']
                }
            ),
            detail(
                {
                    x: left + gap,
                    y: bodyY + videoH + gap,
                    w: right,
                    h: height - bodyY - videoH - gap
                },
                [
                    { field: 'name', title: '摄像头' },
                    { field: 'status', title: '来源状态' },
                    { field: 'vendor', title: '厂商' },
                    { field: 'time', title: '来源更新时间' }
                ]
            )
        );
    }
    if (stacked) {
        const h = Math.floor((height - 24) / 4);
        nodes.forEach(
            (item, i) =>
                (item.attr = {
                    x: 0,
                    y: i * (h + gap),
                    w: width,
                    h: i === 3 ? height - i * (h + gap) : h
                })
        );
    }
    return nodes;
}

export const businessBlocks = [
    {
        key: 'EnergyFlowPanel',
        version: 1,
        name: '能源流向与成本',
        description:
            '同一计量明细的层级分配、能耗费用双轴、加权单耗和目标偏差；不把分配图当作物理管网。'
    },
    {
        key: 'EventCommandPanel',
        version: 1,
        name: '事件指挥与资源',
        description: '按唯一事件标识选择等级、真实处置进度和关联资源；只读取来源，不模拟处置写入。'
    },
    {
        key: 'ResourceUtilizationPanel',
        version: 1,
        name: '资源容量与占用',
        description:
            '按实体最新快照合计容量、占用和利用率，明确分母及计量单位，保留零占用与超容量状态。'
    }
] as const;
export type BusinessBlockKey = (typeof businessBlocks)[number]['key'];

export function buildBusinessBlockNodes(
    key: BusinessBlockKey,
    width: number,
    height: number,
    dataMode: 'pending' | 'sample' | 'bound',
    scope = 'dashboard-entities',
    presentation: 'overview' | 'analysis' | 'operations' = 'overview'
): ComponentBlockNode[] {
    const common = {
        dataMode,
        dataset: null,
        themePreset: 'industrial-dark',
        density: 'standard',
        filterScope: scope,
        interactionScope: scope,
        rowKey: 'record',
        selectionMode: 'records',
        timeZone: 'Asia/Shanghai',
        fields: {
            entity: 'entity',
            name: 'name',
            category: 'category',
            value: 'value',
            time: 'time',
            target: 'target',
            denominator: 'cost'
        },
        filterFields: {
            entity: 'entity',
            category: 'category',
            label: 'name',
            time: 'time',
            record: 'record'
        },
        qualityFields: ['entity', 'time']
    };
    const node = (
        id: string,
        componentType: string,
        name: string,
        attr: ComponentBlockNode['attr'],
        option: Record<string, unknown> = {}
    ): ComponentBlockNode => ({
        key: id,
        componentType,
        name,
        attr,
        option: { ...common, heading: name, ...option }
    });
    if (key === 'EventCommandPanel') {
        const stacked = width < 900,
            split = Math.round(
                (width - 8) *
                    (presentation === 'operations'
                        ? 0.55
                        : presentation === 'analysis'
                          ? 0.38
                          : 0.46)
            );
        const feedH = stacked ? Math.floor((height - 8) / 2) : height;
        return [
            node(
                'events',
                'EventFeed',
                '事件指挥清单',
                { x: 0, y: 0, w: stacked ? width : split, h: feedH },
                {
                    fields: {
                        entity: 'entity',
                        parent: 'parent',
                        name: 'name',
                        status: 'severity',
                        time: 'time',
                        eventId: 'record',
                        message: 'message'
                    },
                    statusRules: [
                        { value: '高', label: '高等级', tone: 'danger' },
                        { value: '中', label: '中等级', tone: 'warning' },
                        { value: '低', label: '低等级', tone: 'normal' }
                    ],
                    qualityFields: ['record', 'time', 'severity']
                }
            ),
            node(
                'event-detail',
                'TablesBasic',
                '事件进度与关联资源',
                {
                    x: stacked ? 0 : split + 8,
                    y: stacked ? feedH + 8 : 0,
                    w: stacked ? width : width - split - 8,
                    h: stacked ? height - feedH - 8 : height
                },
                {
                    analysisMode: 'detail',
                    detailIdentity: 'record',
                    detailLabelField: 'message',
                    detailFields: [
                        { field: 'record', title: '事件标识', unit: '', visible: true },
                        { field: 'message', title: '事件说明', unit: '', visible: true },
                        { field: 'name', title: '关联实体', unit: '', visible: true },
                        { field: 'severity', title: '事件等级', unit: '', visible: true },
                        { field: 'progress', title: '来源处置进度', unit: '%', visible: true },
                        { field: 'owner', title: '负责方', unit: '', visible: true },
                        { field: 'resources', title: '关联资源', unit: '', visible: true },
                        { field: 'time', title: '事件时间', unit: '', visible: true }
                    ],
                    resourceFields: [
                        { title: '来源工单', nameField: 'ticketName', urlField: 'ticketUrl' }
                    ],
                    qualityFields: ['record', 'time', 'severity']
                }
            )
        ];
    }
    const energy = key === 'EnergyFlowPanel',
        stacked = width < 900,
        metricH = energy ? 140 : 136,
        gap = 8,
        metricW = Math.floor((width - 16) / 3),
        bodyY = stacked ? 3 * (metricH + gap) : metricH + gap;
    const definitions = energy
        ? [
              {
                  id: 'cost',
                  title: '周期费用',
                  mode: 'sum',
                  field: 'cost',
                  unit: '元',
                  contract: { ref: 'energy.cost' }
              },
              {
                  id: 'intensity',
                  title: '加权单位产出能耗',
                  mode: 'ratio',
                  field: 'value',
                  unit: 'kWh/件',
                  contract: { ref: 'energy.intensity', denominatorField: 'output' }
              },
              {
                  id: 'deviation',
                  title: '能耗较目标偏差',
                  mode: 'difference',
                  field: 'value',
                  unit: 'kWh',
                  contract: { ref: 'energy.deviation', referenceField: 'target' }
              }
          ]
        : [
              {
                  id: 'capacity',
                  title: '资源总容量',
                  mode: 'latestSum',
                  field: 'capacity',
                  unit: '位',
                  contract: { ref: 'resource.capacity', sourceUnitField: 'capacityUnit' }
              },
              {
                  id: 'used',
                  title: '资源占用量',
                  mode: 'latestSum',
                  field: 'used',
                  unit: '位',
                  contract: { ref: 'resource.used', sourceUnitField: 'capacityUnit' }
              },
              {
                  id: 'utilization',
                  title: '资源利用率',
                  mode: 'capacityRatio',
                  field: 'used',
                  unit: '%',
                  contract: {
                      ref: 'resource.utilization',
                      denominatorField: 'capacity',
                      sourceUnitField: 'capacityUnit'
                  }
              }
          ];
    const metrics = definitions.map((item, index) =>
        node(
            item.id,
            'ScreenMetricValue',
            item.title,
            {
                x: stacked ? 0 : index * (metricW + gap),
                y: stacked ? index * (metricH + gap) : 0,
                w: stacked ? width : index === 2 ? width - index * (metricW + gap) : metricW,
                h: metricH
            },
            {
                title: item.title,
                value: '--',
                unit: item.unit,
                filterAggregate: item.mode,
                filterMeasureField: item.field,
                metricContract: item.contract,
                valuePrecision: item.id === 'intensity' ? 3 : 2,
                useInsightTheme: true,
                dataTimeField: 'time',
                qualityFields: [item.field, 'entity', 'time'],
                selectionMode: 'entities'
            }
        )
    );
    const split = Math.floor(
        (width - gap) *
            (presentation === 'analysis' ? 0.58 : presentation === 'operations' ? 0.42 : 0.5)
    );
    const resourceH = stacked ? Math.floor((height - bodyY - gap) / 2) : height - bodyY;
    if (!energy)
        return [
            ...metrics,
            node(
                'matrix',
                'StatusMatrix',
                '资源占用状态',
                { x: 0, y: bodyY, w: stacked ? width : split, h: resourceH },
                {
                    fields: {
                        entity: 'entity',
                        name: 'name',
                        status: 'resourceStatus',
                        time: 'time'
                    },
                    statusRules: [
                        { value: '空闲', label: '空闲', tone: 'normal' },
                        { value: '部分占用', label: '部分占用', tone: 'normal' },
                        { value: '满载', label: '满载', tone: 'warning' }
                    ],
                    filterFields: { ...common.filterFields, status: 'resourceStatus' },
                    selectionMode: 'entities',
                    qualityFields: ['entity', 'time', 'used', 'capacity', 'capacityUnit']
                }
            ),
            node(
                'records',
                'TablesBasic',
                '资源快照明细',
                {
                    x: stacked ? 0 : split + gap,
                    y: stacked ? bodyY + resourceH + gap : bodyY,
                    w: stacked ? width : width - split - gap,
                    h: stacked ? height - bodyY - resourceH - gap : resourceH
                },
                {
                    analysisMode: 'records',
                    selectionMode: 'entities',
                    recordColumns: [
                        { field: 'name', title: '资源', visible: true },
                        { field: 'capacity', title: '容量', visible: true },
                        { field: 'used', title: '占用', visible: true },
                        { field: 'available', title: '可用', visible: true },
                        { field: 'capacityUnit', title: '单位', visible: true },
                        { field: 'time', title: '观测时间', visible: true }
                    ],
                    qualityFields: ['entity', 'time', 'used', 'capacity', 'capacityUnit']
                }
            )
        ];
    const chartH = stacked
            ? Math.floor((height - bodyY - 16) / 3)
            : Math.floor((height - bodyY - gap) * 0.58),
        tableY = bodyY + (chartH + gap) * (stacked ? 2 : 1);
    return [
        ...metrics,
        node(
            'flow',
            'Sankey',
            '统计能耗分配',
            { x: 0, y: bodyY, w: stacked ? width : split, h: chartH },
            {
                analysisMode: 'energy',
                dimensions: ['category'],
                unit: 'kWh',
                qualityFields: ['entity', 'time', 'value', 'category']
            }
        ),
        node(
            'cost-trend',
            'BarLine',
            '能耗与费用趋势',
            {
                x: stacked ? 0 : split + gap,
                y: stacked ? bodyY + chartH + gap : bodyY,
                w: stacked ? width : width - split - gap,
                h: chartH
            },
            {
                analysisMode: 'energy',
                unit: 'kWh',
                secondaryUnit: '元',
                showTarget: true,
                qualityFields: ['entity', 'time', 'value', 'cost']
            }
        ),
        node(
            'records',
            'TablesBasic',
            '能耗费用原始明细',
            { x: 0, y: tableY, w: width, h: height - tableY },
            {
                analysisMode: 'records',
                recordColumns: [
                    { field: 'name', title: '实体', visible: true },
                    { field: 'category', title: '区域', visible: true },
                    { field: 'value', title: '能耗', unit: 'kWh', visible: true },
                    { field: 'output', title: '产出', unit: '件', visible: true },
                    { field: 'cost', title: '费用', unit: '元', visible: true },
                    { field: 'target', title: '能耗目标', unit: 'kWh', visible: true },
                    { field: 'time', title: '观测时间', visible: true }
                ],
                qualityFields: ['entity', 'time', 'value', 'cost', 'output', 'target']
            }
        )
    ];
}

export const operationsBlocks = [
    {
        key: 'DeviceHealthPanel',
        version: 1,
        name: '设备健康与运行',
        description: '所选实体的状态、真实外部健康评分、运行时段与趋势；缺少评分时不生成分数。'
    },
    {
        key: 'ProductionStatusPanel',
        version: 1,
        name: '生产设备状态',
        description: '状态矩阵选择同一实体，联动字段、运行时段与趋势。'
    },
    {
        key: 'KpiOverview',
        version: 1,
        name: '核心指标总览',
        description: '总量、实体数、明确已知状态的运行占比和数据时间，共享筛选，不以缺测值冒充 0。'
    },
    {
        key: 'DataQualityPanel',
        version: 1,
        name: '运行数据质量',
        description: '当前运行组件的请求状态、数据时间、过期与显式字段缺测；不自造质量评分。'
    }
] as const;
export type OperationsBusinessBlockKey = (typeof operationsBlocks)[number]['key'];

export function buildOperationsBlockNodes(
    key: OperationsBusinessBlockKey,
    width: number,
    height: number,
    dataMode: 'pending' | 'sample' | 'bound',
    scope = 'dashboard-entities',
    presentation: 'overview' | 'analysis' | 'operations' = 'overview'
): ComponentBlockNode[] {
    const common = {
        dataMode,
        dataset: null,
        themePreset: 'industrial-dark',
        density: 'standard',
        filterScope: scope,
        interactionScope: scope,
        rowKey: 'record',
        selectionMode: 'entities',
        fields: {
            entity: 'entity',
            name: 'name',
            status: 'status',
            category: 'name',
            value: 'value',
            time: 'time',
            start: 'start',
            end: 'end',
            year: 'previousYear',
            previous: 'previousPeriod',
            target: 'target'
        },
        filterFields: {
            entity: 'entity',
            category: 'category',
            label: 'name',
            status: 'status',
            time: 'time',
            start: 'start',
            end: 'end',
            record: 'record'
        },
        qualityFields: ['entity', 'time'],
        timeZone: 'Asia/Shanghai'
    };
    const node = (
        id: string,
        componentType: string,
        name: string,
        attr: ComponentBlockNode['attr'],
        option: Record<string, unknown> = {}
    ): ComponentBlockNode => ({
        key: id,
        componentType,
        name,
        attr,
        option: { ...common, heading: name, ...option }
    });
    if (key === 'DataQualityPanel')
        return [
            node(
                'quality',
                'TablesBasic',
                '运行数据质量',
                { x: 0, y: 0, w: width, h: height },
                { analysisMode: 'quality', qualityStaleSeconds: 300 }
            )
        ];
    if (key === 'KpiOverview') {
        const titles = ['周期总量', '实体数量', '运行占比'],
            fields = ['value', 'entity', 'status'],
            modes = ['sum', 'distinct', 'onlineRate'];
        const stacked = width < 600,
            unit = Math.floor(((stacked ? height : width) - 16) / 3);
        const weights =
            presentation === 'analysis'
                ? [0.5, 0.25, 0.25]
                : presentation === 'operations'
                  ? [0.4, 0.3, 0.3]
                  : [1 / 3, 1 / 3, 1 / 3];
        let x = 0;
        return titles.map((title, i) => {
            const position = presentation === 'operations' ? 2 - i : i;
            const w = i === 2 ? width - x : Math.floor((width - 16) * weights[i]);
            const attr = stacked
                ? {
                      x: 0,
                      y: position * (unit + 8),
                      w: width,
                      h: position === 2 ? height - position * (unit + 8) : unit
                  }
                : { x, y: 0, w, h: height };
            x += w + 8;
            return node(`kpi-${i}`, 'ScreenMetricValue', title, attr, {
                title,
                value: '--',
                filterAggregate: modes[i],
                filterMeasureField: fields[i],
                unit: i === 1 ? '个' : i === 2 ? '%' : '',
                useInsightTheme: true,
                dataTimeField: 'time',
                filterRunningStates: ['running'],
                filterKnownStates: ['running', 'idle', 'maintenance', 'alarm', 'offline'],
                qualityFields:
                    i === 0
                        ? ['entity', 'time', 'value']
                        : i === 1
                          ? ['entity', 'time']
                          : ['entity', 'time', 'status']
            });
        });
    }
    const health = key === 'DeviceHealthPanel',
        stacked = width < 900,
        split = Math.floor((width - 8) / 2),
        top = Math.floor((height - 8) * 0.38);
    const records = node(
        'detail',
        'TablesBasic',
        '实体指标与外部评分',
        {
            x: health ? Math.min(280, Math.round(width * 0.3)) + 8 : split + 8,
            y: 0,
            w: health ? width - Math.min(280, Math.round(width * 0.3)) - 8 : width - split - 8,
            h: top
        },
        {
            analysisMode: 'detail',
            detailFields: [
                { field: 'name', title: '实体', unit: '', visible: true },
                { field: 'status', title: '状态', unit: '', visible: true },
                { field: 'healthScore', title: '外部健康评分', unit: '分', visible: true },
                { field: 'time', title: '记录时间', unit: '', visible: true }
            ]
        }
    );
    const entries: ComponentBlockNode[] = [
        health
            ? node(
                  'status',
                  'StatusIndicator',
                  '所选设备状态',
                  { x: 0, y: 0, w: records.attr.x - 8, h: top },
                  {
                      requireEntitySelection: true,
                      timeField: 'time',
                      entityField: 'entity',
                      labelField: 'name',
                      statusField: 'status',
                      updatedAtField: 'time'
                  }
              )
            : node('matrix', 'StatusMatrix', '设备状态矩阵', { x: 0, y: 0, w: split, h: height }),
        records,
        node('states', 'StateTimeline', '运行状态时段', {
            x: 0,
            y: top + 8,
            w: split,
            h: height - top - 8
        }),
        node(
            'trend',
            'LineCommon',
            '运行量趋势',
            { x: split + 8, y: top + 8, w: width - split - 8, h: height - top - 8 },
            {
                comparisonMode: 'period',
                showTarget: false,
                showYear: false,
                showPrevious: false,
                showSparkline: false,
                qualityFields: ['entity', 'time', 'value']
            }
        )
    ];
    if (!health) {
        const left = Math.min(
            width - 428,
            Math.round(
                (width - 8) *
                    (presentation === 'operations' ? 0.55 : presentation === 'analysis' ? 0.4 : 0.5)
            )
        );
        const right = width - left - 8,
            detailH = Math.round((height - 16) * 0.35),
            chartH = Math.floor((height - detailH - 16) / 2);
        entries[0].attr = { x: 0, y: 0, w: left, h: height };
        entries[1].attr = { x: left + 8, y: 0, w: right, h: detailH };
        entries[2].attr = { x: left + 8, y: detailH + 8, w: right, h: chartH };
        entries[3].attr = {
            x: left + 8,
            y: detailH + chartH + 16,
            w: right,
            h: height - detailH - chartH - 16
        };
    } else if (!stacked && presentation === 'analysis') {
        const topH = Math.floor((height - 8) * 0.45),
            statusH = 112,
            bodyH = height - topH - 8;
        entries[3].attr = { x: 0, y: 0, w: width, h: topH };
        entries[2].attr = { x: 0, y: topH + 8, w: split, h: bodyH };
        entries[1].attr = {
            x: split + 8,
            y: topH + 8,
            w: width - split - 8,
            h: bodyH - statusH - 8
        };
        entries[0].attr = { x: split + 8, y: height - statusH, w: width - split - 8, h: statusH };
    } else if (!stacked && health && presentation === 'operations') {
        const left = Math.round((width - 8) * 0.4),
            statusH = 144,
            right = width - left - 8,
            bodyH = Math.floor((height - 8) / 2);
        entries[0].attr = { x: 0, y: 0, w: left, h: statusH };
        entries[1].attr = { x: 0, y: statusH + 8, w: left, h: height - statusH - 8 };
        entries[2].attr = { x: left + 8, y: 0, w: right, h: bodyH };
        entries[3].attr = { x: left + 8, y: bodyH + 8, w: right, h: height - bodyH - 8 };
    }
    if (stacked) {
        const unit = Math.floor((height - 24) / 4);
        entries.forEach((entry, i) => {
            entry.attr = {
                x: 0,
                y: i * (unit + 8),
                w: width,
                h: i === 3 ? height - i * (unit + 8) : unit
            };
        });
    }
    return entries;
}

export const monitoringBlocks = [
    {
        key: 'EntityDetailPanel',
        version: 1,
        name: '实体详情与记录',
        description: '单个实体的最新字段、指标、关联资源与原始记录；内嵌详情可切为抽屉或弹窗。'
    },
    {
        key: 'AlarmLocatePanel',
        version: 1,
        name: '告警详情与定位',
        description:
            '告警事件、实体详情与已有场景定位；只使用来源中明确的场景映射，示例不控制实际场景。'
    }
] as const;
export type MonitoringBusinessBlockKey = (typeof monitoringBlocks)[number]['key'];

export function buildMonitoringBlockNodes(
    key: MonitoringBusinessBlockKey,
    width: number,
    height: number,
    dataMode: 'pending' | 'sample' | 'bound',
    scope = 'dashboard-entities',
    presentation: 'overview' | 'analysis' | 'operations' = 'overview'
): ComponentBlockNode[] {
    const common = {
        dataMode,
        dataset: null,
        themePreset: 'industrial-dark',
        density: 'standard',
        interactionScope: scope,
        filterScope: scope,
        fields: { entity: 'entity', time: 'time' },
        filterFields: { entity: 'entity', category: 'category', label: 'name', time: 'time' },
        selectionMode: 'entities',
        rowKey: 'record'
    };
    const detail = (rect: ComponentBlockNode['attr'], records: boolean): ComponentBlockNode => {
        const bodyW = rect.w - 24,
            bodyH = rect.h - 68,
            stacked = bodyW < 700;
        const split = Math.floor(((stacked ? bodyH : bodyW) - 8) / 2);
        const primary = {
            x: 0,
            y: 0,
            w: records && !stacked ? split : bodyW,
            h: records && stacked ? split : bodyH
        };
        const children: ComponentBlockNode[] = [
            {
                key: 'fields',
                componentType: 'TablesBasic',
                name: '实体属性与指标',
                attr: primary,
                option: { ...common, analysisMode: 'detail', heading: '实体属性与指标' }
            }
        ];
        if (records)
            children.push({
                key: 'records',
                componentType: 'TablesBasic',
                name: '实体关联记录',
                attr: {
                    x: stacked ? 0 : split + 8,
                    y: stacked ? split + 8 : 0,
                    w: stacked ? bodyW : bodyW - split - 8,
                    h: stacked ? bodyH - split - 8 : bodyH
                },
                option: { ...common, analysisMode: 'records', heading: '实体关联记录' }
            });
        return {
            key: 'detail',
            componentType: 'OverlayContainer',
            name: '实体详情',
            attr: rect,
            option: {
                heading: '实体详情',
                themePreset: 'industrial-dark',
                density: 'standard',
                presentation: 'inline'
            },
            children
        };
    };
    if (key === 'EntityDetailPanel') return [detail({ x: 0, y: 0, w: width, h: height }, true)];
    const stacked = width < 900;
    const left = Math.round(
        (width - 8) *
            (presentation === 'operations' ? 0.55 : presentation === 'analysis' ? 0.35 : 0.45)
    );
    const top = stacked ? Math.round((height - 16) * 0.35) : Math.round((height - 8) * 0.62);
    const eventRect = { x: 0, y: 0, w: stacked ? width : left, h: stacked ? top : height };
    const x = stacked ? 0 : left + 8,
        right = stacked ? width : width - left - 8;
    const detailRect = {
        x,
        y: stacked ? top + 8 : 0,
        w: right,
        h: stacked ? Math.round((height - top - 16) * 0.6) : top
    };
    const toolbarRect = {
        x,
        y: detailRect.y + detailRect.h + 8,
        w: right,
        h: height - detailRect.y - detailRect.h - 8
    };
    return [
        {
            key: 'events',
            componentType: 'EventFeed',
            name: '告警事件',
            attr: eventRect,
            option: {
                ...common,
                heading: '告警事件',
                fields: {
                    entity: 'entity',
                    parent: 'parent',
                    name: 'name',
                    status: 'status',
                    time: 'time',
                    eventId: 'record',
                    message: 'message'
                },
                filterFields: { ...common.filterFields, record: 'record' }
            }
        },
        detail(detailRect, false),
        {
            key: 'locate',
            componentType: 'SceneToolbar',
            name: '告警实体定位',
            attr: toolbarRect,
            option: {
                heading: '告警实体定位',
                themePreset: 'industrial-dark',
                density: 'standard',
                sceneRef: '',
                dataMode,
                followSelection: true,
                interactionScope: scope,
                filterScope: scope,
                selectionFields: {
                    entity: 'entity',
                    feature: 'sceneFeature',
                    sceneEntity: 'sceneEntity'
                }
            }
        }
    ];
}

export const analysisBlocks = [
    {
        key: 'DimensionDrillPanel',
        version: 1,
        name: '维度钻取与明细',
        description: '透视层级钻取、返回与记录明细；按显式唯一记录标识联动。'
    },
    {
        key: 'TargetAchievementPanel',
        version: 1,
        name: '目标达成分析',
        description: '当前与目标、同比环比、实体偏差与原始明细，共用同一组数据和筛选。'
    },
    {
        key: 'DistributionAnalysis',
        version: 1,
        name: '分布与异常样本',
        description:
            '直方图、箱线图与原始样本明细；分箱区间与离群样本按记录联动，不将离群自动判为故障。'
    }
] as const;
export type AnalysisBusinessBlockKey = (typeof analysisBlocks)[number]['key'];

export function buildAnalysisBlockNodes(
    key: AnalysisBusinessBlockKey,
    width: number,
    height: number,
    dataMode: 'pending' | 'sample' | 'bound',
    scope = 'dashboard-entities',
    presentation: 'overview' | 'analysis' | 'operations' = 'overview'
): ComponentBlockNode[] {
    const common = {
        dataMode,
        dataset: null,
        themePreset: 'industrial-dark',
        density: 'standard',
        filterScope: scope,
        interactionScope: scope,
        rowKey: 'record',
        selectionMode: 'records',
        filterFields: { entity: 'entity', label: 'name', category: 'category', time: 'time' },
        fields: {
            entity: 'entity',
            category: 'category',
            column: 'status',
            time: 'time',
            value: 'value',
            target: 'target',
            year: 'previousYear',
            previous: 'previousPeriod',
            lower: 'lower',
            upper: 'upper'
        },
        aggregate: 'sum',
        unit: '',
        dimensions: ['category', 'name'],
        labels: { category: '区域', name: '实体', status: '状态' }
    };
    const records = {
        key: 'records',
        componentType: 'TablesBasic',
        name: '原始记录明细',
        option: { ...common, analysisMode: 'records', heading: '原始记录明细' }
    };
    const entries =
        key === 'DimensionDrillPanel'
            ? [
                  {
                      key: 'pivot',
                      componentType: 'PivotTable',
                      name: '维度交叉分析',
                      option: { ...common, heading: '维度交叉分析' }
                  },
                  records
              ]
            : key === 'TargetAchievementPanel'
              ? [
                    {
                        key: 'metric',
                        componentType: 'IndicatorCard',
                        name: '目标达成与比较',
                        option: { ...common, comparisonMode: 'period', heading: '目标达成与比较' }
                    },
                    {
                        key: 'target',
                        componentType: 'BulletChart',
                        name: '实体目标偏差',
                        option: {
                            ...common,
                            heading: '实体目标偏差',
                            groupByEntity: true,
                            fields: { ...common.fields, category: 'name' }
                        }
                    },
                    records
                ]
              : [
                    {
                        key: 'histogram',
                        componentType: 'Histogram',
                        name: '样本分布',
                        option: { ...common, heading: '样本分布' }
                    },
                    {
                        key: 'boxPlot',
                        componentType: 'BoxPlot',
                        name: '区域分布与离群样本',
                        option: { ...common, heading: '区域分布与离群样本' }
                    },
                    records
                ];
    const stacked = width < 900;
    const unit = Math.floor((height - (entries.length - 1) * 8) / entries.length);
    const top =
        key === 'TargetAchievementPanel'
            ? Math.min(200, Math.floor((height - 8) / 2))
            : Math.floor((height - 8) / 2);
    return entries.map((entry, index) => {
        const split = Math.floor((width - 8) / 2);
        const position =
            presentation === 'operations' ? (index === entries.length - 1 ? 0 : index + 1) : index;
        let attr = stacked
            ? {
                  x: 0,
                  y: position * (unit + 8),
                  w: width,
                  h: position === entries.length - 1 ? height - position * (unit + 8) : unit
              }
            : entries.length === 2
              ? { x: index ? split + 8 : 0, y: 0, w: index ? width - split - 8 : split, h: height }
              : index === 2
                ? { x: 0, y: top + 8, w: width, h: height - top - 8 }
                : { x: index ? split + 8 : 0, y: 0, w: index ? width - split - 8 : split, h: top };
        if (!stacked && presentation === 'operations') {
            attr =
                index === entries.length - 1
                    ? { x: 0, y: 0, w: split, h: height }
                    : entries.length === 2
                      ? { x: split + 8, y: 0, w: width - split - 8, h: height }
                      : {
                            x: split + 8,
                            y: index * (Math.floor((height - 8) / 2) + 8),
                            w: width - split - 8,
                            h: index
                                ? height - Math.floor((height - 8) / 2) - 8
                                : Math.floor((height - 8) / 2)
                        };
        }
        if (!stacked && presentation === 'analysis') {
            if (key === 'TargetAchievementPanel')
                attr =
                    index === 1
                        ? { x: 0, y: 0, w: width, h: top }
                        : {
                              x: index === 2 ? split + 8 : 0,
                              y: top + 8,
                              w: index === 2 ? width - split - 8 : split,
                              h: height - top - 8
                          };
            else {
                const right = Math.max(entries.length === 2 ? 420 : 360, Math.round(width * 0.4));
                const left = width - right - 8;
                if (index < 2)
                    attr = {
                        x: index ? left + 8 : 0,
                        y: 0,
                        w: index ? right : left,
                        h: entries.length === 2 ? height : top
                    };
            }
        }
        return { ...entry, attr };
    });
}

export function buildComparisonBlockNodes(
    key: 'KpiCompareGroup' | 'TrendCompare',
    width: number,
    height: number,
    dataMode: 'pending' | 'sample' | 'bound',
    scope = 'dashboard-entities'
): ComponentBlockNode[] {
    const common = {
        comparisonMode: 'period',
        heading: '业务指标比较',
        name: '业务指标',
        unit: '',
        aggregate: 'sum',
        themePreset: 'industrial-dark',
        density: 'standard',
        dataMode,
        dataset: null,
        filterScope: scope,
        interactionScope: scope,
        rowKey: 'record',
        selectionMode: 'entities',
        filterFields: { entity: 'entity', label: 'name', category: 'category', time: 'time' },
        fields: {
            entity: 'entity',
            time: 'time',
            value: 'value',
            target: 'target',
            year: 'previousYear',
            previous: 'previousPeriod'
        }
    };
    if (key === 'TrendCompare')
        return [
            {
                key: 'trend',
                componentType: 'LineCommon',
                name: '同期趋势比较',
                attr: { x: 0, y: 0, w: width, h: height },
                option: { ...common, heading: '同期趋势比较' }
            }
        ];
    const stacked = width < 700;
    const split = Math.round((stacked ? height - 8 : width - 8) / 2);
    return [
        {
            key: 'metric',
            componentType: 'IndicatorCard',
            name: '指标周期比较',
            attr: { x: 0, y: 0, w: stacked ? width : split, h: stacked ? split : height },
            option: common
        },
        {
            key: 'target',
            componentType: 'BulletChart',
            name: '实体目标比较',
            attr: {
                x: stacked ? 0 : split + 8,
                y: stacked ? split + 8 : 0,
                w: stacked ? width : width - split - 8,
                h: stacked ? height - split - 8 : height
            },
            option: {
                ...common,
                heading: '实体目标比较',
                groupByEntity: true,
                fields: { ...common.fields, category: 'name', lower: 'lower', upper: 'upper' }
            }
        }
    ];
}

/** 普通组件组成业务区块；布局、引用和行为由代码提供。 */
export function buildFilterBarNodes(
    width: number,
    height: number,
    dataMode: 'pending' | 'sample' | 'bound',
    scope = 'dashboard-entities'
) {
    const gap = 8;
    const stacked = width < 700;
    const controlH = Math.min(
        40,
        Math.floor((height - (stacked ? gap * 2 : 0)) / (stacked ? 3 : 1))
    );
    const unit = (width - gap * 3) / 8;
    const rects = stacked
        ? [
              { x: 0, y: 0, w: width, h: controlH },
              { x: 0, y: controlH + gap, w: (width - gap) / 2, h: controlH },
              { x: (width + gap) / 2, y: controlH + gap, w: (width - gap) / 2, h: controlH },
              { x: 0, y: (controlH + gap) * 2, w: width, h: controlH }
          ]
        : [
              { x: 0, y: (height - controlH) / 2, w: unit * 3, h: controlH },
              { x: unit * 3 + gap, y: (height - controlH) / 2, w: unit * 2, h: controlH },
              { x: unit * 5 + gap * 2, y: (height - controlH) / 2, w: unit * 2, h: controlH },
              { x: unit * 7 + gap * 3, y: (height - controlH) / 2, w: unit, h: controlH }
          ];
    const common = { filterScope: scope, dataMode: dataMode === 'sample' ? 'sample' : 'bound' };
    const selectionStyle = {
        textColor: '#e2ecf8',
        bgColor: '#14273d',
        borderColor: '#29435e',
        fontSize: 14
    };
    return [
        {
            key: 'time',
            componentType: 'InputsDate',
            name: '筛选时间',
            option: {
                ...common,
                dataset: null,
                defaultType: 'static',
                componentInteractEventKey: 'daterange',
                rangeMode: 'calendar',
                rangePreset: 'custom',
                rangeComparison: 'none',
                timeZone: 'Asia/Shanghai',
                filterField: 'time',
                filterLabel: '筛选时间范围',
                startPlaceholder: '开始时间',
                endPlaceholder: '结束时间'
            }
        },
        {
            key: 'category',
            componentType: 'InputsSelect',
            name: '筛选区域',
            option: {
                ...common,
                ...selectionStyle,
                dataset: [],
                selectValue: '',
                filterField: 'category',
                filterLabel: '筛选区域',
                filterOptionsFromPage: true,
                filterable: true,
                showAll: true,
                allLabel: '全部区域'
            }
        },
        {
            key: 'entity',
            componentType: 'InputsSelect',
            name: '筛选实体',
            option: {
                ...common,
                ...selectionStyle,
                dataset: [],
                selectValue: '',
                filterField: 'entity',
                filterLabel: '筛选实体',
                filterOptionsFromPage: true,
                filterable: true,
                showAll: true,
                allLabel: '全部实体'
            }
        },
        {
            key: 'reset',
            componentType: 'InputsButton',
            name: '重置筛选',
            option: { ...common, label: '重置筛选', filterAction: 'reset' }
        }
    ].map((node, index) => {
        const rect = rects[index];
        return {
            ...node,
            attr: {
                x: Math.round(rect.x),
                y: Math.round(rect.y),
                w: Math.round(rect.x + rect.w) - Math.round(rect.x),
                h: Math.round(rect.y + rect.h) - Math.round(rect.y)
            }
        };
    });
}
export function builtinCombinationRecipes() {
    const recipe = (block: { key: string; version: number; name: string; description: string }, width: number, height: number, nodes: ComponentBlockNode[], slots: string[]) =>
        ({ block, width, height, nodes, slots });
    return [
        recipe(filterBarBlock, 960, 64, buildFilterBarNodes(960, 64, 'bound'), ['time', 'category', 'entity']),
        ...comparisonBlocks.map(block => {
            const height = block.key === 'KpiCompareGroup' ? 200 : 320;
            return recipe(block, 960, height, buildComparisonBlockNodes(block.key, 960, height, 'pending'), ['value', 'target', 'previousYear', 'previousPeriod', 'entity', 'time']);
        }),
        ...analysisBlocks.map(block => {
            const height = block.key === 'DimensionDrillPanel' ? 400 : block.key === 'TargetAchievementPanel' ? 480 : 600;
            return recipe(block, 960, height, buildAnalysisBlockNodes(block.key, 960, height, 'pending'), ['record', 'entity', 'category', 'time', 'value', 'target', 'previousYear', 'previousPeriod']);
        }),
        ...monitoringBlocks.map(block => recipe(block, 960, 640, buildMonitoringBlockNodes(block.key, 960, 640, 'pending'),
            ['entity', 'time', 'record', 'status', 'sceneFeature', 'sceneEntity', 'resources'])),
        ...operationsBlocks.map(block => {
            const height = block.key === 'KpiOverview' ? 176 : block.key === 'DataQualityPanel' ? 360 : 720;
            return recipe(block, 960, height, buildOperationsBlockNodes(block.key, 960, height, 'pending'), ['entity', 'time', 'value', 'status', 'healthScore']);
        }),
        ...businessBlocks.map(block => {
            const height = block.key === 'EnergyFlowPanel' ? 800 : 640;
            const slots = block.key === 'EnergyFlowPanel' ? ['entity', 'time', 'value', 'cost', 'output', 'target'] :
                block.key === 'EventCommandPanel' ? ['record', 'entity', 'time', 'severity', 'progress', 'resources'] : ['entity', 'time', 'capacity', 'used', 'capacityUnit'];
            return recipe(block, 1040, height, buildBusinessBlockNodes(block.key, 1040, height, 'pending'), slots);
        }),
        ...spatialBlocks.map(block => {
            const height = block.key === 'CameraMonitorPanel' ? 960 : 880;
            const slots = block.key === 'InspectionPatrolPanel' ? ['entity', 'record', 'time', 'start', 'end', 'sceneFeature'] :
                block.key === 'VehicleTrackingPanel' ? ['entity', 'time', 'sceneFeature', 'sceneEntity', 'historyFrames'] : ['entity', 'channel', 'url', 'protocol', 'sceneFeature', 'sceneEntity'];
            return recipe(block, 1080, height, buildSpatialBlockNodes(block.key, 1080, height, 'pending'), slots);
        }),
    ];
}

const componentBodySizeSchema = z
    .object({
        w: z.number().int().positive(),
        h: z.number().int().positive()
    })
    .strict();
export const componentCapabilitySchema = z
    .object({
        version: z.literal(1),
        purpose: z.string().trim().min(1).max(500),
        keywords: z.array(z.string().trim().min(1).max(60)).max(30),
        // 仅记录已核对的字段，不开放任意 option、脚本、坐标或业务数值生成。
        configuration: z
            .array(
                z
                    .object({
                        path: z
                            .string()
                            .regex(/^(option|containerConfig)\.[a-zA-Z][a-zA-Z0-9_.]*$/),
                        type: z.enum(['string', 'boolean', 'enum']),
                        values: z.array(z.string()).optional(),
                        description: z.string().min(1).max(300)
                    })
                    .strict()
                    .refine((field) => field.type !== 'enum' || Boolean(field.values?.length), {
                        message: '枚举字段必须声明 values'
                    })
            )
            .max(40),
        data: z
            .object({
                shape: z.enum([
                    'none',
                    'text',
                    'scalar',
                    'dataset',
                    'rows',
                    'tree',
                    'resource',
                    'scene'
                ]),
                description: z.string().min(1).max(500),
                ownedPaths: z.array(z.string().min(1)).max(32)
            })
            .strict(),
        dependencies: z.array(z.string().min(1).max(300)).max(20),
        limitations: z.array(z.string().min(1).max(300)).max(20),
        dashboard: z
            .object({
                kind: z.enum(componentDashboardKinds),
                title: z.string().min(1),
                description: z.string().min(1),
                minBody: componentBodySizeSchema,
                recommendedBody: componentBodySizeSchema
            })
            .strict()
            .optional()
    })
    .strict();
export type ComponentCapability = z.infer<typeof componentCapabilitySchema>;

// Current-page dashboard: models choose semantics, never runtime options or facts.
export const dashboardModuleTypes = ['metric', 'line', 'bar', 'barLine', 'ranking', 'pie', 'gauge', 'table'] as const;
export const dashboardCapabilities = Object.freeze({
    title: 'ScreenMainTitle',
    status: 'ScreenTopInfoBar',
    section: 'ScreenSectionCard',
    metric: 'ScreenMetricValue',
    line: 'LineCommon',
    bar: 'BarCommon',
    barLine: 'BarLine',
    ranking: 'BarCrossrange',
    pie: 'PieCommon',
    gauge: 'Dial',
    table: 'ScreenDataTable'
});
export const dashboardCatalogVersion = 'current-page-dashboard/v1';
export const dashboardSemanticWireSchema = z.object({
    title: z.string(),
    factoryRef: z.string(),
    modules: z.array(
        z.object({ type: z.enum(dashboardModuleTypes), title: z.string(), dataRef: z.string() })
    )
});
const dashboardLabel = z.string().trim().min(1).max(120);
export const dashboardSemanticDomainSchema = z
    .object({
        title: dashboardLabel,
        factoryRef: dashboardLabel,
        modules: z
            .array(
                z
                    .object({
                        type: z.enum(dashboardModuleTypes),
                        title: dashboardLabel,
                        dataRef: dashboardLabel
                    })
                    .strict()
            )
            .min(1)
            .max(12)
    })
    .strict();
const dashboardHash = z.string().regex(/^[a-f0-9]{64}$/);
export const dashboardContextSchema = z
    .object({
        contentHash: dashboardHash,
        componentCount: z.number().int().min(0).max(100000),
        width: z.number().int().min(800).max(7680),
        height: z.number().int().min(600).max(4320),
        timeZone: z.string().min(1).max(100),
        catalogVersion: z.literal(dashboardCatalogVersion),
        catalogHash: dashboardHash
    })
    .strict();
export const dashboardDraftSchema = z
    .object({
        id: z.string().uuid(),
        runId: z.string().uuid(),
        target: z
            .object({
                projectId: z.string().uuid(),
                pageUid: z.string().min(1).max(128),
                baseRevision: z.number().int().positive(),
                contentHash: dashboardHash,
                serverContentHash: dashboardHash,
                componentCount: z.number().int().nonnegative()
            })
            .strict(),
        catalogVersion: z.literal(dashboardCatalogVersion),
        catalogHash: dashboardHash,
        width: z.number().int().min(800).max(7680),
        height: z.number().int().min(600).max(4320),
        period: z
            .object({
                month: z.string(),
                startInclusive: z.string(),
                endExclusive: z.string(),
                timeZone: z.string(),
                asOf: z.string().datetime()
            })
            .strict(),
        semantic: dashboardSemanticDomainSchema,
        dataStatus: z.literal('pending'),
        pendingReasons: z.array(z.string().max(300)).min(1).max(12)
    })
    .strict();
export const dashboardDraftReferenceSchema = z.object({ draftId: z.string().uuid(), draftHash: dashboardHash }).strict();
export type DashboardDraft = z.infer<typeof dashboardDraftSchema>;
export type DashboardContext = z.infer<typeof dashboardContextSchema>;
export type DashboardSemantic = z.infer<typeof dashboardSemanticDomainSchema>;

export const sceneSemanticWireSchema = z.object({
    blueprintRef: z.string(),
    features: z.array(
        z.enum([
            'labels',
            'camera-tour',
            'camera-points',
            'alarm-points',
            'vehicle-tracking',
            'electrolysis',
            'first-person'
        ])
    ),
    preset: z.enum(['overview', 'focus', 'inspection'])
});
export const sceneRecipeDomainSchema = sceneSemanticWireSchema
    .extend({
        sourceHash: z.string().regex(/^[a-f0-9]{64}$/),
        namespace: z.string().min(1).max(160)
    })
    .strict();
export type SceneRecipeSpec = z.infer<typeof sceneRecipeDomainSchema>;

/** Exclude only root serialization timestamp, not component business timestamps. */
export function dashboardCanonicalContent(value: unknown): string {
    const sort = (item: any): any =>
        Array.isArray(item)
            ? item.map(sort)
            : item && typeof item === 'object'
              ? Object.fromEntries(
                    Object.keys(item)
                        .sort()
                        .map((key) => [key, sort(item[key])])
                )
              : item;
    const root = typeof value === 'string' ? JSON.parse(value || '{}') : value;
    const { savedAt: _savedAt, ...content } = root as Record<string, unknown>;
    return JSON.stringify(sort(content));
}
export function dashboardMonthWindow(now: Date, timeZone: string) {
    const parts = new Intl.DateTimeFormat('en-US', {
        timeZone,
        year: 'numeric',
        month: '2-digit'
    }).formatToParts(now);
    const year = Number(parts.find((p) => p.type === 'year')!.value);
    const month = Number(parts.find((p) => p.type === 'month')!.value);
    const label = `${year}-${String(month).padStart(2, '0')}`;
    const next = `${month === 12 ? year + 1 : year}-${String(month === 12 ? 1 : month + 1).padStart(2, '0')}`;
    // Wall-clock bounds are explicitly qualified by timeZone; never parse them as UTC.
    return {
        month: label,
        startInclusive: `${label}-01T00:00:00`,
        endExclusive: `${next}-01T00:00:00`,
        timeZone,
        asOf: now.toISOString()
    };
}
export function dashboardLayout(width: number, height: number, count: number) {
  if (!Number.isInteger(count) || count < 1 || count > 12 || width < 800 || height < 600) throw new Error('DASHBOARD_LAYOUT_INVALID');
  const gap = 16, top = 160, columns = count <= 2 ? count : 3, rows = Math.ceil(count / columns);
  const w = Math.floor((width - gap * (columns + 1)) / columns);
  const h = Math.floor((height - top - gap * (rows + 1)) / rows);
  if (h < 90) throw new Error('DASHBOARD_LAYOUT_TOO_DENSE');
  return Array.from({ length: count }, (_, index) => ({ x: gap + (index % columns) * (w + gap), y: top + gap + Math.floor(index / columns) * (h + gap), w, h }));
}

// ===========================================================================
// 一、Wire / Domain 双纪律与 JSON Schema 转换
// ===========================================================================
//
// 背景（均为实测结论，不是推测）：
// - `z.toJSONSchema()` 对 `refine` / `superRefine` / `min` / `regex` 等校验
//   **静默丢弃**，不报错；只有 `transform`、`date`、`bigint` 会抛错。
//   静默丢弃很危险：作者以为模型被约束了，实际约束没有下发。
// - `optional()` 不进 `required`，而 DeepSeek strict 模式要求所有属性都在 `required`。
// - `discriminatedUnion` 产出 `oneOf` + `const`，都不在 DeepSeek 支持的
//   `object/string/number/integer/boolean/array/enum/anyOf` 之列。
//
// 因此把纪律做成可执行的检查：转换前遍历 schema 树找出会被丢弃的约束，
// 默认直接抛错；要放行必须显式声明，且返回被丢弃的清单供审计。
//
// 核心原则：**放宽给模型看，收紧在自己手里。** Wire Schema 只负责让模型
// 知道"有哪些字段"，真正的约束由 Domain Schema 校验。

/** DeepSeek strict 模式明确不支持的关键字。 */
export const STRICT_UNSUPPORTED_KEYWORDS = Object.freeze([
    'minLength',
    'maxLength',
    'minItems',
    'maxItems',
    'minimum',
    'maximum',
    'exclusiveMinimum',
    'exclusiveMaximum',
    'multipleOf',
    'pattern',
    'patternProperties',
    'format',
    'uniqueItems',
    'oneOf',
    'allOf',
    'not',
    'const',
    'additionalItems',
    '$defs'
]);

export interface WireConversionIssue {
  /** 约束在 schema 中的路径，例如 `root.items[].name`。 */
  path: string;
  /** zod 内部 check 类型，例如 `custom`（refine）、`$ZodCheckMinLength`。 */
  kind: string;
}

export interface ToWireJsonSchemaOptions {
  /**
   * strict 模式：DeepSeek 兼容清洗。
   * 全部属性进入 `required`、可选属性转可空、`const` 转 `enum`、
   * `oneOf` 转 `anyOf`、`$defs` 转 `$def`。
   */
  strict?: boolean;
  /**
   * 显式接受"这些约束不会下发给模型"。默认 `false` 时遇到约束即抛错。
   * 打开后仍会通过 `droppedConstraints` 返回清单。
   */
  allowDroppedConstraints?: boolean;
}

export interface WireJsonSchemaResult {
  schema: Record<string, unknown>;
  /** 转换过程中被丢弃 / 清洗掉的约束，用于审计与埋点。 */
  droppedConstraints: WireConversionIssue[];
}

type ZodDefLike = {
  type?: unknown;
  checks?: unknown;
  shape?: Record<string, unknown>;
  element?: unknown;
  options?: unknown[];
  innerType?: unknown;
  keyType?: unknown;
  valueType?: unknown;
  left?: unknown;
  right?: unknown;
};

/** 枚举一个 def 的子 schema，附带用于错误定位的路径片段。 */
function* childSchemas(def: ZodDefLike): Generator<[unknown, string]> {
  if (def.shape && typeof def.shape === 'object') {
    for (const [key, value] of Object.entries(def.shape)) {
      yield [value, `.${key}`];
    }
  }
  if (def.element) yield [def.element, '[]'];
  if (Array.isArray(def.options)) {
    for (const [index, option] of def.options.entries()) {
      yield [option, `|${index}`];
    }
  }
  if (def.innerType) yield [def.innerType, '(inner)'];
  if (def.keyType) yield [def.keyType, '(key)'];
  if (def.valueType) yield [def.valueType, '(value)'];
  if (def.left) yield [def.left, '(left)'];
  if (def.right) yield [def.right, '(right)'];
}

/**
 * 遍历 zod schema 树，找出会被 JSON Schema 静默丢弃的约束。
 *
 * 这是本模块存在的主要理由：zod 不会因为 `refine` 无法表示而报错，
 * 只会把它悄悄丢掉，所以必须由我们主动检查。
 */
export function findDroppedConstraints(
    schema: unknown,
    path = 'root',
    seen = new Set<unknown>()
): WireConversionIssue[] {
    const issues: WireConversionIssue[] = [];
    if (!schema || typeof schema !== 'object') return issues;
    if (seen.has(schema)) return issues;
    seen.add(schema);

    const def = (schema as { _zod?: { def?: ZodDefLike } })._zod?.def;
    if (!def) return issues;

    const checks = Array.isArray(def.checks) ? def.checks : [];
    for (const check of checks) {
        const checkDef = (check as { _zod?: { def?: ZodDefLike } })._zod?.def;
        issues.push({
            path,
            kind: String(
                checkDef?.type ??
                    (check as { constructor?: { name?: string } })?.constructor?.name ??
                    'unknown'
            )
        });
    }

    // pipe（transform / preprocess）本身也会丢约束，单列出来。
    if (def.type === 'pipe') {
        issues.push({ path, kind: 'pipe' });
    }

    for (const [child, segment] of childSchemas(def)) {
        issues.push(...findDroppedConstraints(child, `${path}${segment}`, seen));
    }

    return issues;
}

/**
 * 把 Wire Schema 转成可下发给模型的 JSON Schema。
 *
 * @throws 当 schema 含会被丢弃的约束且未显式放行时。
 */
export function toWireJsonSchema(
    schema: unknown,
    options: ToWireJsonSchemaOptions = {}
): WireJsonSchemaResult {
    const droppedConstraints = findDroppedConstraints(schema);
    if (droppedConstraints.length && !options.allowDroppedConstraints) {
        const detail = droppedConstraints.map((issue) => `${issue.path}(${issue.kind})`).join(', ');
        throw new Error(
            `Wire Schema 含无法下发给模型的约束：${detail}。` +
                '请把校验移到 Domain Schema，或显式传入 allowDroppedConstraints。'
        );
    }

    const raw = z.toJSONSchema(schema as never, {
        // 默认是 'any'，会把 date/bigint 静默降级；这里要求显式失败。
        unrepresentable: 'throw'
    }) as Record<string, unknown>;

    const sanitized = options.strict ? sanitizeForStrictMode(raw) : stripSchemaDialect(raw);

    return { schema: sanitized, droppedConstraints };
}

/** 去掉 `$schema` 方言声明：多数 provider 的 tools 参数不需要它。 */
function stripSchemaDialect(schema: Record<string, unknown>): Record<string, unknown> {
  return walk(schema, (node) => {
    const { $schema: _ignored, ...rest } = node;
    return rest;
  }) as Record<string, unknown>;
}

/**
 * DeepSeek strict 模式兼容清洗。
 * 只动结构不改语义：被删掉的关键字其约束由 Domain Schema 兜底。
 */
function sanitizeForStrictMode(schema: Record<string, unknown>): Record<string, unknown> {
  const cleaned = walk(schema, (node) => {
    const next: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(node)) {
      if (key === '$schema' || key === '$id') continue;
      // 顺序至关重要：必须**先**做等价改写，再做剔除。
      // 若先按不支持关键字剔除，下面这些改写会变成不可达的死代码，
      // 约束会被直接丢掉而不是改写（这个 bug 是被测试抓出来的）。
      if (key === 'const') {
        next.enum = [value];
        continue;
      }
      if (key === 'oneOf') {
        next.anyOf = value;
        continue;
      }
      if (key === '$defs') {
        next.$def = value;
        continue;
      }
      if (STRICT_UNSUPPORTED_KEYWORDS.includes(key)) continue;
      next[key] = value;
    }
    if (next.type === 'object' && next.additionalProperties === undefined) {
      next.additionalProperties = false;
    }
    return next;
  }) as Record<string, unknown>;

  return enforceAllRequired(cleaned) as Record<string, unknown>;
}

/**
 * strict 模式要求对象的所有属性都在 `required`。
 * 原本可选的属性改为「可空」以保留"可以不填"的语义。
 */
function enforceAllRequired(node: unknown): unknown {
    if (Array.isArray(node)) return node.map(enforceAllRequired);
    if (!node || typeof node !== 'object') return node;

    const source = node as Record<string, unknown>;
    const next: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(source)) {
        next[key] = enforceAllRequired(value);
    }

    if (next.type === 'object' && next.properties && typeof next.properties === 'object') {
        const properties = next.properties as Record<string, unknown>;
        const previouslyRequired = new Set(
            Array.isArray(next.required) ? (next.required as string[]) : []
        );
        const required = Object.keys(properties);

        for (const name of required) {
            if (previouslyRequired.has(name)) continue;
            const property = properties[name];
            // 可选 → 可空：字段必须在，但允许为 null。
            if (property && typeof property === 'object' && !Array.isArray(property)) {
                properties[name] = {
                    anyOf: [property as Record<string, unknown>, { type: 'null' }]
                };
            }
        }
        next.required = required;
    }

    return next;
}

/** 深度优先重建 JSON Schema，对每个对象节点应用 `transform`。 */
function walk(
    node: unknown,
    transform: (node: Record<string, unknown>) => Record<string, unknown>
): unknown {
    if (Array.isArray(node)) return node.map((item) => walk(item, transform));
    if (!node || typeof node !== 'object') return node;

    const rebuilt: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
        rebuilt[key] = walk(value, transform);
    }
    return transform(rebuilt);
}

// ===========================================================================
// 二、消息契约（前后端共用一份定义）
// ===========================================================================
//
// 每类结构都成对导出：
// - `*WireSchema`：宽松、JSON-Schema 可转换，用于工具参数与给模型看的描述。
// - `*Schema`（Domain）：严格，含 refine 等约束，只在本进程校验，绝不转换。
//
// 形状与 services/editor-backend/src/agent/harness/session/message-log.types.ts
// 以及 M0 的黄金载荷保持一致 —— 改动这里必须同步跑 M0 的保真测试。

export const MESSAGE_ROLES = ['system', 'user', 'assistant', 'tool'] as const;

/** 图片细节档位；`low` 会被服务端降采样，是控制成本的主要旋钮。 */
export const IMAGE_DETAILS = ['low', 'high', 'original', 'auto'] as const;

export const agentClarificationSchema = z.object({
    question: z.string().trim().min(1).max(220),
    options: z.array(z.string().trim().min(1).max(100)).max(4)
        .transform(options => [...new Set(options)]),
    inputLabel: z.string().trim().min(1).max(60)
}).strict();
export type AgentClarification = z.infer<typeof agentClarificationSchema>;

export const agentMessageTextPartWireSchema = z.object({
    type: z.literal('text'),
    text: z.string()
});

export const agentMessageImagePartWireSchema = z.object({
    type: z.literal('image'),
    mimeType: z.string(),
    url: z.string().optional(),
    dataUrl: z.string().optional(),
    fileId: z.string().optional(),
    detail: z.enum(IMAGE_DETAILS).optional()
});

export const agentMessagePartWireSchema = z.union([
    agentMessageTextPartWireSchema,
    agentMessageImagePartWireSchema
]);

/** `arguments` 必须是字符串：重新序列化会破坏"原样"语义。 */
export const agentToolCallWireSchema = z.object({
    id: z.string(),
    type: z.literal('function'),
    function: z.object({
        name: z.string(),
        arguments: z.string()
    })
});

export const agentMessageUsageWireSchema = z.object({
    promptTokens: z.number().optional(),
    completionTokens: z.number().optional(),
    totalTokens: z.number().optional(),
    cachedTokens: z.number().optional(),
    reasoningTokens: z.number().optional()
});

export const agentMessageTextPartSchema = z.object({
    type: z.literal('text'),
    text: z.string().min(1, '文本分段不得为空')
});

export const agentMessageImagePartSchema = z
    .object({
        type: z.literal('image'),
        mimeType: z.string().regex(/^image\//, 'mimeType 必须是 image/*'),
        url: z.string().url().optional(),
        dataUrl: z.string().startsWith('data:image/').optional(),
        fileId: z.string().min(1).optional(),
        detail: z.enum(IMAGE_DETAILS).optional()
    })
    .refine(
        (part) => Boolean(part.url || part.dataUrl || part.fileId),
        '图像分段必须提供 url / dataUrl / fileId 之一'
    );

export const agentMessagePartSchema = z.union([
    agentMessageTextPartSchema,
    agentMessageImagePartSchema
]);

export const agentToolCallSchema = z.object({
    id: z.string({ error: 'tool_call 缺少 id，拒绝入库' }).min(1, 'tool_call 缺少 id'),
    type: z.literal('function'),
    function: z.object({
        name: z
            .string({ error: 'tool_call 缺少 function.name，拒绝入库' })
            .min(1, 'tool_call 缺少 function.name'),
        // 关键约束：必须是字符串。若上游给的是对象，说明它已经被解析过一次，
        // 此处重新序列化会破坏"原样"语义，因此宁可失败也不要修复。
        arguments: z.string({
            error: 'tool_call 的 function.arguments 不是字符串，可能存在上游重建，拒绝入库'
        })
    })
});

export const agentMessageRoleSchema = z.enum(MESSAGE_ROLES);

/** token 用量至少要有总数字段，否则统计无意义。 */
export const agentMessageUsageSchema = z
    .object({
        promptTokens: z.number().int().nonnegative().optional(),
        completionTokens: z.number().int().nonnegative().optional(),
        totalTokens: z.number().int().nonnegative().optional(),
        cachedTokens: z.number().int().nonnegative().optional(),
        reasoningTokens: z.number().int().nonnegative().optional(),
        raw: z.record(z.string(), z.unknown()).optional()
    })
    .refine(
        (usage) => usage.totalTokens !== undefined || usage.promptTokens !== undefined,
        'token 用量至少需要 totalTokens 或 promptTokens'
    );

/** 单条消息日志行的 Domain 校验（不含 seq/createdAt 等库侧字段）。 */
export const agentMessageLogEntrySchema = z
    .object({
        role: agentMessageRoleSchema,
        content: z.string().nullable(),
        parts: z.array(agentMessagePartSchema).nullable(),
        toolCalls: z.array(agentToolCallSchema).nullable(),
        toolCallId: z.string().nullable(),
        reasoningContent: z.string().nullable()
    })
    .superRefine((entry, ctx) => {
        // role 与工具字段的配对关系必须自洽，否则回放给 provider 会 400。
        if (entry.role === 'tool' && !entry.toolCallId) {
            ctx.addIssue({
                code: 'custom',
                path: ['toolCallId'],
                message: 'role=tool 必须带 toolCallId 才能与 assistant 配对'
            });
        }
        if (entry.role !== 'tool' && entry.toolCallId) {
            ctx.addIssue({
                code: 'custom',
                path: ['toolCallId'],
                message: '仅 role=tool 允许携带 toolCallId'
            });
        }
        if (entry.role !== 'assistant' && entry.toolCalls?.length) {
            ctx.addIssue({
                code: 'custom',
                path: ['toolCalls'],
                message: '仅 role=assistant 允许携带 toolCalls'
            });
        }
        if (entry.role !== 'assistant' && entry.reasoningContent) {
            ctx.addIssue({
                code: 'custom',
                path: ['reasoningContent'],
                message: '仅 role=assistant 允许携带 reasoningContent'
            });
        }
    });

export type AgentMessageRole = z.infer<typeof agentMessageRoleSchema>;
export type AgentMessagePart = z.infer<typeof agentMessagePartSchema>;
export type AgentToolCall = z.infer<typeof agentToolCallSchema>;
export type AgentMessageUsage = z.infer<typeof agentMessageUsageSchema>;
export type AgentMessageLogEntry = z.infer<typeof agentMessageLogEntrySchema>;

/**
 * 缓存命中率是成本第一指标（命中与未命中价差 50 倍），
 * 因此单独提供计算函数而不是让各处自行推导。
 */
export function computeCacheHitRate(usage: AgentMessageUsage | null | undefined): number | null {
    if (!usage) return null;
    const { cachedTokens, promptTokens } = usage;
    if (cachedTokens === undefined || !promptTokens) return null;
    return cachedTokens / promptTokens;
}

// ===========================================================================
// 三、实体空间与指代解析（L1 本体层）
// ===========================================================================
//
// 现实约束（核对过现有数据模型得出的结论，不是设计假设）：
// 项目里**只有组件 `{id,name,type}` 和变量 `{name,value}`**，
// 并不存在结构化的"楼栋 / 楼层 / 房间"层级。空间信息只能从命名里推断，
// 因此 `inferred` 标记是必须的：**推断出来的空间关系必须可被识别为推断**，
// 不能让下游误当成权威结构。
//
// 核心铁律：模型只产出**语义引用**，绝不产出 ID；ID 由本层的解析器确定性给出。

export const ENTITY_KINDS = ['project', 'page', 'component', 'variable', 'building-point'] as const;

export const agentEntitySpaceSchema = z.object({
    building: z.string().optional(),
    floor: z.string().optional(),
    room: z.string().optional(),
    /** 该空间关系是否由命名推断而来（非项目里的权威结构）。 */
    inferred: z.boolean().optional()
});

export const agentEntitySchema = z.object({
    id: z.string().min(1),
    kind: z.enum(ENTITY_KINDS),
    name: z.string(),
    /** 组件类型名，如 DeviceExplodedView / ModelLoader。 */
    typeName: z.string().optional(),
    aliases: z.array(z.string()).optional(),
    space: agentEntitySpaceSchema.optional(),
    visible: z.boolean().optional(),
    locked: z.boolean().optional()
});

/** 模型可以产出的指代槽位。全部可选，组合成一次查询。 */
export const agentEntityReferenceSchema = z
    .object({
        /** 原始指代文本，仅用于日志与反问措辞，不参与匹配。 */
        rawText: z.string().optional(),
        kind: z.enum(ENTITY_KINDS).optional(),
        /** 精确或模糊名称。 */
        name: z.string().optional(),
        /** 设备类别，如 空调 / 传感器。 */
        category: z.string().optional(),
        space: agentEntitySpaceSchema.optional(),
        /** 显式 ID。管道内部使用；模型不应产出，由解析器校验时拒绝。 */
        ids: z.array(z.string()).optional(),
        /** 指代全体，如"所有设备"。 */
        literal: z.literal('all').optional()
    })
    .refine(
        (reference) =>
            Boolean(
                reference.ids?.length ||
                reference.name ||
                reference.category ||
                reference.literal ||
                reference.space?.building ||
                reference.space?.floor ||
                reference.space?.room
            ),
        '指代必须至少给出一个匹配条件，否则会命中全库'
    );

export const RESOLVE_STRATEGIES = [
    'exact-id',
    'exact-name',
    'alias',
    'scoped-query',
    'fuzzy'
] as const;

export const RESOLVE_FAILURE_REASONS = ['not-found', 'ambiguous', 'too-broad'] as const;

/** 解析结果。三态：命中 / 需澄清 / 拒绝。 */
export const agentResolveOutcomeSchema = z.discriminatedUnion('status', [
    z.object({
        status: z.literal('resolved'),
        entities: z.array(agentEntitySchema).min(1),
        strategy: z.enum(RESOLVE_STRATEGIES),
        /** 0-1，低于阈值时调用方应转 needsClarification。 */
        confidence: z.number().min(0).max(1)
    }),
    z.object({
        status: z.literal('needsClarification'),
        reason: z.enum(RESOLVE_FAILURE_REASONS),
        /** 候选实体，用于 UI 展示选项或叠加 SoM 标记。 */
        candidates: z.array(agentEntitySchema),
        question: z.string().min(1)
    }),
    z.object({
        status: z.literal('rejected'),
        reason: z.enum(['unsafe-scope', 'empty-reference']),
        message: z.string().min(1)
    })
]);

export type AgentEntityKind = z.infer<typeof agentEntitySchema>['kind'];
export type AgentEntitySpace = z.infer<typeof agentEntitySpaceSchema>;
export type AgentEntity = z.infer<typeof agentEntitySchema>;
export type AgentEntityReference = z.infer<typeof agentEntityReferenceSchema>;
export type AgentResolveOutcome = z.infer<typeof agentResolveOutcomeSchema>;
export type AgentResolveStrategy = (typeof RESOLVE_STRATEGIES)[number];
export type AgentResolveFailureReason = (typeof RESOLVE_FAILURE_REASONS)[number];

// ===========================================================================
// 四、能力集合（取代单一 scope）
// ===========================================================================
//
// 早期实现把「一个 scope」挂在 Run 上（PROJECT / CHART / W3D / DATA / ...）。
// 但数字孪生任务天然横跨多个域：「把 A 栋传感器的实时数据接到三维模型上，
// 并在大屏做热力图」一句话同时涉及 DATA + W3D + CHART。
// 单值 scope **在结构上就表达不了**这类任务，因此改为能力集合。
//
// 注意：集合是「允许作用的范围」，不是权限边界 —— 权限由能力包络与
// 风险策略决定（见 harness/guardrails）。把域当权限会让跨域变成不可能，
// 而跨域正是数字孪生的常态。

export const AGENT_RUN_SCOPES = [
    'PROJECT',
    'PAGE',
    'CHART',
    'W3D',
    'DATA',
    'ASSET',
    'COMPONENT'
] as const;

export const agentRunScopeSchema = z.enum(AGENT_RUN_SCOPES);

export const agentCapabilitySetSchema = z
  .array(agentRunScopeSchema)
  .min(1, '能力集合不能为空：空集合无法表达任何可作用范围')
  .transform((scopes) => [...new Set(scopes)].sort());

export type AgentRunScope = (typeof AGENT_RUN_SCOPES)[number];
export type AgentCapabilitySet = z.infer<typeof agentCapabilitySetSchema>;

/** 需要同时写多个目标的范围组合（决定是否要走跨端事务）。 */
const WRITE_TARGET_SCOPES: readonly AgentRunScope[] = ['PAGE', 'CHART', 'W3D', 'DATA'];

/**
 * 该能力集合是否跨越多个写入目标。
 *
 * 用途是决定是否启用跨端事务：跨一个目标不需要，跨多个必须要有
 * 显式补偿与准确报告（否则会出现静默的部分成功）。
 */
export function requiresCrossTargetTransaction(capabilitySet: readonly AgentRunScope[]): boolean {
    const writeScopes = new Set(
        capabilitySet.filter((scope) => WRITE_TARGET_SCOPES.includes(scope))
    );
    return writeScopes.size > 1;
}

/** 集合的语言化描述，用于文案与日志。 */
export function describeCapabilitySet(capabilitySet: readonly AgentRunScope[]): string {
    const labels: Record<AgentRunScope, string> = {
        PROJECT: '项目',
        PAGE: '页面',
        CHART: '大屏',
        W3D: '三维场景',
        DATA: '数据接入',
        ASSET: '资源',
        COMPONENT: '组件'
    };
    const scopes = [...new Set(capabilitySet)].sort();
    return scopes.map((scope) => labels[scope]).join(' + ');
}

// 工业运行的 Domain 契约：数值/身份由宿主和确定性解析器提供，不直接作为模型输出协议。
const industrialRefSchema = z.string().trim().min(1).max(255);
const industrialJsonObjectSchema = z.record(z.string(), z.json());
const industrialPositionSchema = z.tuple([z.number(), z.number(), z.number()]);
export const industrialOperationsScenarioSchema = z.enum(['normal', 'incident']);
export const industrialBusinessScenarioSchema = z.enum([
    'normal', 'dissolve', 'rawmaterial', 'decompose', 'storage', 'missing', 'maintenance'
]);
export const industrialRateSchema = z.union([z.literal(1), z.literal(5), z.literal(20)]);
export const industrialTaskOriginSchema = z.enum(['operations', 'business']);
export const industrialTaskStatusSchema = z.enum(['pending', 'processing', 'review', 'completed']);

export const industrialAssetReferenceSchema = z.object({
    ref: industrialRefSchema,
    kind: z.enum(['model', 'texture', 'image', 'font', 'drawing', 'data', 'decoder']),
    sha256: z.string().regex(/^[a-f0-9]{64}$/),
    url: z.string().min(1).max(2048).optional(),
    resourceId: industrialRefSchema.optional(),
    modelId: industrialRefSchema.optional(),
    nodePath: z.string().max(1024).optional()
}).strict();

export const industrialBusinessRuntimeSchema = z.object({
    schemaVersion: z.literal(1),
    enabled: z.boolean(),
    profile: industrialRefSchema.optional(),
    configVersion: industrialRefSchema.optional(),
    businessTimeZone: z.string().min(1).max(100).default('Asia/Shanghai'),
    timeDomains: z.object({
        operations: z.object({
            durationSeconds: z.number().positive(),
            rates: z.array(industrialRateSchema).min(1)
        }).strict(),
        production: z.object({ durationSeconds: z.number().positive() }).strict()
    }).strict(),
    defaults: z.object({
        operationsScenario: industrialOperationsScenarioSchema,
        businessScenario: industrialBusinessScenarioSchema
    }).strict(),
    objects: z.array(z.object({
        ref: industrialRefSchema,
        kind: z.enum(['vehicle', 'person', 'device', 'inspection', 'process', 'camera', 'area']),
        name: z.string().min(1).max(255),
        position: industrialPositionSchema.optional(),
        componentRef: industrialRefSchema.optional(),
        modelRef: industrialRefSchema.optional(),
        source: industrialJsonObjectSchema.optional()
    }).strict()),
    routes: z.array(z.object({
        ref: industrialRefSchema,
        name: z.string().min(1).max(255),
        kind: z.enum(['road', 'flight', 'patrol', 'flow']),
        points: z.array(industrialPositionSchema).min(2),
        closed: z.boolean().optional(),
        source: industrialJsonObjectSchema.optional()
    }).strict()),
    processes: z.array(z.object({
        ref: industrialRefSchema,
        name: z.string().min(1).max(255),
        entityRefs: z.array(industrialRefSchema),
        routeRefs: z.array(industrialRefSchema),
        source: industrialJsonObjectSchema.optional()
    }).strict()),
    rules: industrialJsonObjectSchema,
    dataSources: z.array(z.object({
        ref: industrialRefSchema,
        type: z.enum(['alumina-demo', 'query', 'realtime']),
        accessCode: industrialRefSchema.optional(),
        params: industrialJsonObjectSchema.optional()
    }).strict()),
    assetManifest: z.object({
        version: z.literal(1),
        assets: z.array(industrialAssetReferenceSchema)
    }).strict().optional()
}).strict();

export const industrialClockSchema = z.object({
    anchorSeconds: z.number().nonnegative(),
    anchorTimeMs: z.number().nonnegative(),
    durationSeconds: z.number().positive(),
    rate: industrialRateSchema,
    playing: z.boolean(),
    replay: z.boolean()
}).strict().refine(value => value.anchorSeconds <= value.durationSeconds, {
    message: '时钟起点不能超出时间域', path: ['anchorSeconds']
});

export const industrialInspectionActionSchema = z.enum([
    'start', 'pause', 'resume', 'return', 'route', 'online', 'offline'
]);
export const industrialRecoveryEventSchema = z.object({
    id: industrialRefSchema,
    at: z.number().nonnegative(),
    generation: z.number().int().nonnegative()
}).strict();
export const industrialInspectionCommandSchema = z.object({
    id: industrialRefSchema,
    at: z.number().nonnegative(),
    action: industrialInspectionActionSchema,
    routeId: industrialRefSchema.optional(),
    generation: z.number().int().nonnegative()
}).strict();

export const industrialSessionStateSchema = z.object({
    sessionId: industrialRefSchema,
    businessProjectId: industrialRefSchema,
    configVersion: industrialRefSchema,
    policyVersion: industrialRefSchema,
    operationsScenario: industrialOperationsScenarioSchema,
    businessScenario: industrialBusinessScenarioSchema,
    businessDate: biDaySchema,
    generation: z.number().int().nonnegative(),
    operations: industrialClockSchema,
    production: industrialClockSchema,
    mode: z.enum(['operations', 'production']),
    operationsResume: industrialClockSchema.nullable(),
    recovery: z.object({
        normal: z.array(industrialRecoveryEventSchema),
        incident: z.array(industrialRecoveryEventSchema)
    }).strict(),
    inspectionCommands: z.array(industrialInspectionCommandSchema)
}).strict().superRefine((value, context) => {
    if (value.mode === 'production') {
        if (!value.operationsResume || value.operations.playing
            || value.operationsResume.durationSeconds !== value.operations.durationSeconds) {
            context.addIssue({
                code: 'custom', path: ['operationsResume'],
                message: '生产讲解必须保留同一运行时间域的恢复快照，并暂停运行时钟'
            });
        }
    } else if (value.operationsResume !== null || value.production.playing) {
        context.addIssue({
            code: 'custom', path: ['mode'],
            message: '运行模式不能保留悬挂的恢复快照或播放生产讲解'
        });
    }
    const checkEvent = (event: { at: number; generation: number }, eventPath: (string | number)[]) => {
        if (event.generation !== value.generation || event.at > value.operations.durationSeconds) {
            context.addIssue({
                code: 'custom', path: eventPath,
                message: '运行事件必须属于当前重演代次且位于运行时间域内'
            });
        }
    };
    for (const scenario of ['normal', 'incident'] as const) {
        value.recovery[scenario].forEach((event, index) => checkEvent(event, ['recovery', scenario, index]));
    }
    value.inspectionCommands.forEach((event, index) => checkEvent(event, ['inspectionCommands', index]));
});

export const industrialSessionCommandSchema = z.discriminatedUnion('type', [
    z.object({ type: z.literal('operations.play') }).strict(),
    z.object({ type: z.literal('operations.pause') }).strict(),
    z.object({ type: z.literal('operations.restart') }).strict(),
    z.object({ type: z.literal('operations.rate'), rate: industrialRateSchema }).strict(),
    z.object({ type: z.literal('operations.seek'), seconds: z.number().nonnegative() }).strict(),
    z.object({ type: z.literal('operations.scenario'), scenario: industrialOperationsScenarioSchema }).strict(),
    z.object({ type: z.literal('operations.recover'), id: industrialRefSchema }).strict(),
    z.object({ type: z.literal('production.enter') }).strict(),
    z.object({ type: z.literal('production.exit') }).strict(),
    z.object({ type: z.literal('production.play') }).strict(),
    z.object({ type: z.literal('production.pause') }).strict(),
    z.object({ type: z.literal('production.seek'), seconds: z.number().nonnegative() }).strict(),
    z.object({ type: z.literal('business.scenario'), scenario: industrialBusinessScenarioSchema }).strict(),
    z.object({ type: z.literal('business.date'), date: biDaySchema }).strict(),
    z.object({
        type: z.literal('inspection.command'),
        id: industrialRefSchema,
        action: industrialInspectionActionSchema,
        routeId: industrialRefSchema.optional()
    }).strict()
]);

export const industrialCommandRequestSchema = z.object({
    clientRequestId: industrialRefSchema,
    expectedVersion: z.number().int().nonnegative(),
    command: industrialSessionCommandSchema
}).strict();

export const industrialCreateSessionSchema = z.object({
    clientRequestId: industrialRefSchema,
    sourceSceneProjectId: industrialRefSchema,
    sourceRevision: z.number().int().nonnegative().optional(),
    sourceReleaseId: industrialRefSchema.optional(),
    pageUid: industrialRefSchema.optional(),
    sceneInstanceId: industrialRefSchema.optional(),
    businessReleaseId: industrialRefSchema.optional(),
    businessDate: biDaySchema
}).strict().refine(value => Boolean(value.pageUid) === Boolean(value.sceneInstanceId), {
    path: ['sceneInstanceId'], message: '二维会话必须同时指定页面与三维组件实例'
}).refine(value => !value.businessReleaseId || Boolean(value.pageUid && value.sceneInstanceId), {
    path: ['businessReleaseId'], message: '二维发布会话必须指定发布页面与三维组件实例'
});

export const industrialTaskDraftSchema = z.object({
    title: z.string().trim().min(1).max(60),
    owner: z.string().trim().min(1).max(30),
    dueAt: z.string().min(1).max(40),
    note: z.string().trim().min(1).max(500)
}).strict();

export const industrialCreateTaskSchema = z.object({
    clientRequestId: industrialRefSchema,
    expectedVersion: z.number().int().nonnegative(),
    sessionId: industrialRefSchema,
    origin: industrialTaskOriginSchema,
    entityRef: industrialRefSchema,
    inspectorRef: industrialRefSchema.optional(),
    inspectionRecordRef: industrialRefSchema.optional(),
    cameraRef: industrialRefSchema.optional(),
    draft: industrialTaskDraftSchema
}).strict();

export const industrialTaskTransitionSchema = z.object({
    clientRequestId: industrialRefSchema,
    expectedVersion: z.number().int().nonnegative(),
    sessionId: industrialRefSchema,
    action: z.enum(['advance', 'return']),
    note: z.string().trim().min(1).max(500)
}).strict();

export const industrialAlarmActionSchema = z.object({
    clientRequestId: industrialRefSchema,
    expectedVersion: z.number().int().nonnegative(),
    sessionId: industrialRefSchema,
    entityRef: industrialRefSchema,
    action: z.enum(['acknowledge', 'process', 'recover', 'complete'])
}).strict();

export const industrialObservationSchema = z.object({
    clientRequestId: industrialRefSchema,
    expectedVersion: z.number().int().nonnegative(),
    sessionId: industrialRefSchema,
    origin: industrialTaskOriginSchema,
    entityRef: industrialRefSchema,
    result: z.enum(['正常', '发现问题', '待人工确认']),
    note: z.string().trim().min(1).max(500),
    cameraRef: industrialRefSchema.optional(),
    inspectorRef: industrialRefSchema.optional()
}).strict();

export type IndustrialBusinessRuntime = z.infer<typeof industrialBusinessRuntimeSchema>;
export type IndustrialSessionState = z.infer<typeof industrialSessionStateSchema>;
export type IndustrialSessionCommand = z.infer<typeof industrialSessionCommandSchema>;
export type IndustrialCommandRequest = z.infer<typeof industrialCommandRequestSchema>;
export type IndustrialCreateSession = z.infer<typeof industrialCreateSessionSchema>;
export type IndustrialCreateTask = z.infer<typeof industrialCreateTaskSchema>;
export type IndustrialTaskTransition = z.infer<typeof industrialTaskTransitionSchema>;
export type IndustrialAlarmAction = z.infer<typeof industrialAlarmActionSchema>;
export type IndustrialObservation = z.infer<typeof industrialObservationSchema>;
const dataBlueprintFieldPath = z.array(z.union([z.string(), z.number().int().nonnegative()])).max(64);
export const dataBlueprintSourceSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('field'), path: dataBlueprintFieldPath }),
  z.object({ kind: z.literal('node'), id: z.uuid() }),
  z.object({ kind: z.literal('literal'), value: z.json() }),
]);
const dataBlueprintPosition = z.object({ x: z.number(), y: z.number() });
const dataBlueprintNodeBase = {
  id: z.uuid(),
  name: z.string().trim().min(1).max(80),
  position: dataBlueprintPosition,
};
export const dataBlueprintNodeSchema = z.discriminatedUnion('kind', [
  z.object({ ...dataBlueprintNodeBase, kind: z.literal('constant'), value: z.json() }),
  z.object({ ...dataBlueprintNodeBase, kind: z.literal('math'), operator: z.enum(['add', 'subtract', 'multiply', 'divide']),
    left: dataBlueprintSourceSchema.optional(), right: dataBlueprintSourceSchema.optional(), precision: z.number().int().min(0).max(12).optional() }),
  z.object({ ...dataBlueprintNodeBase, kind: z.literal('convert'), factor: z.number(), offset: z.number(),
    preset: z.enum(['custom', 'm-to-km', 'km-to-m', 's-to-ms', 'ms-to-s', 'c-to-f', 'f-to-c', 'ratio-to-percent']).optional(),
    input: dataBlueprintSourceSchema.optional(), precision: z.number().int().min(0).max(12).optional() }),
  z.object({ ...dataBlueprintNodeBase, kind: z.literal('collect'), format: z.enum(['object', 'array', 'records', 'value']),
    inputs: z.array(z.object({ source: dataBlueprintSourceSchema, alias: z.string().trim().min(1).max(160), spread: z.boolean().optional() })).max(120) }),
  z.object({ ...dataBlueprintNodeBase, kind: z.literal('list'), input: dataBlueprintSourceSchema.optional(),
    operation: z.enum(['map', 'filter', 'sort', 'sum', 'average', 'count']), path: dataBlueprintFieldPath,
    order: z.enum(['asc', 'desc']).optional(), comparison: z.enum(['equal', 'greater', 'less', 'contains']).optional(), value: z.json().optional() }),
  z.object({ ...dataBlueprintNodeBase, kind: z.literal('condition'), mode: z.enum(['when', 'fallback']),
    input: dataBlueprintSourceSchema.optional(), yes: dataBlueprintSourceSchema.optional(), no: dataBlueprintSourceSchema.optional() }),
]);
export const dataBlueprintSchema = z.object({
  id: z.uuid(), name: z.string().trim().min(1).max(80), nodes: z.array(dataBlueprintNodeSchema).max(64), output: z.uuid().optional(),
});
export const dataBlueprintsSchema = z.object({
  programs: z.array(dataBlueprintSchema).max(20), active: z.uuid().optional(), defaultField: dataBlueprintFieldPath.optional(),
});
export const dataBlueprintOutputSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('field'), path: dataBlueprintFieldPath }),
  z.strictObject({ kind: z.literal('program'), programId: z.uuid(), nodeId: z.uuid().optional() }),
]);
export type DataBlueprint = z.infer<typeof dataBlueprintSchema>;
export type DataBlueprintNode = z.infer<typeof dataBlueprintNodeSchema>;
export type DataBlueprintSource = z.infer<typeof dataBlueprintSourceSchema>;
export type DataBlueprints = z.infer<typeof dataBlueprintsSchema>;
export type DataBlueprintOutput = z.infer<typeof dataBlueprintOutputSchema>;
export interface DataBlueprintOutputCatalog {
  fields: (string | number)[][];
  fieldPositions: Record<string, z.infer<typeof dataBlueprintPosition>>;
  programs: {
    id: string;
    name: string;
    output?: string;
    nodes: {
      id: string;
      name: string;
      kind: DataBlueprintNode['kind'];
      position: z.infer<typeof dataBlueprintPosition>;
      sources: Extract<DataBlueprintSource, { kind: 'field' | 'node' }>[];
    }[];
  }[];
}
