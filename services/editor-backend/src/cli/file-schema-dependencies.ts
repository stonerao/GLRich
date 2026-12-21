import type { EntityManager } from 'typeorm';
import { DataAccess } from '../data-access/entities/data-access.entity';
import { DataAccessGroup } from '../data-access/entities/data-access-group.entity';
import { FileSource } from '../data-access/entities/file-source.entity';
import { FileSourceTable } from '../data-access/entities/file-source-table.entity';
import { supportsFixedDataAccess } from '../data-access/runtime-reference';
import { DataModel } from '../data-model/entities/model';
import { DataModelGroup } from '../data-model/entities/group';
import { modelFields, modelGraph } from '../data-model/types';
import { projectRequestHash } from '../projects/project-creation-requests';
import type { FileSchemaChange, StoredFileSchemaEffect } from './entities';
import { cliError } from './protocol';

type Reference = { table: string; fields: string[] };

function modelReference(model: DataModel): Reference | undefined {
  if (!['DETAIL', 'AGGREGATION'].includes(model.modelType)) return undefined;
  try {
    const { table, relations } = modelGraph(model.definition);
    if (!Array.isArray(relations) || relations.length || !table) return undefined;
    const fields = modelFields(model.definition);
    if (!fields.length || fields.some(field => field.isCalculated || field.fieldType === 'CALCULATED' ||
      field.calculationExpression || (field.sourceTable && field.sourceTable !== table))) return undefined;
    return { table, fields: fields.map(field => field.sourceField || field.fieldName) };
  } catch {
    return undefined;
  }
}

function accessReference(access: DataAccess, sourceId: string): Reference | undefined {
  if (access.sourceType !== 'file' || access.fileSourceId !== sourceId || !supportsFixedDataAccess(access) ||
      access.blueprintData?.pipelineDormant || access.blueprintData?.pipelineDesigner?.sources?.length) return undefined;
  const fields = [...(access.outputFields ?? []), ...(access.inputParams ?? [])].map(field => field.name);
  if (!fields.length || fields.some(field => typeof field !== 'string' || !field)) return undefined;
  return { table: access.physicalTableName || access.tableName, fields };
}

export async function fileSchemaDependencies(manager: EntityManager, owner: string, sourceId: string, changes: FileSchemaChange[]) {
  const accesses = await manager.getRepository(DataAccess).createQueryBuilder('access')
    .where("access.fileSourceId = :sourceId OR JSON_SEARCH(access.blueprintData, 'one', :sourceId, NULL, '$.pipeline.nodes[*].fileSourceId', '$.pipelineDormant.nodes[*].fileSourceId', '$.pipelineDesigner.sources[*].fileSourceId') IS NOT NULL", { sourceId })
    .orderBy('access.id', 'ASC').getMany();
  const models = await manager.find(DataModel, { where: { datasourceId: sourceId }, order: { id: 'ASC' } });
  const tables = await manager.find(FileSourceTable, { where: { sourceId }, order: { id: 'ASC' } });
  const tableFields = new Map(tables.map(table => [table.tableName,
    new Set((table.columns ?? []).map(column => String(column.dbColumnName).toLowerCase()))]));
  const folders = await manager.countBy(DataModelGroup, { datasourceId: sourceId }) + await manager.countBy(DataAccessGroup, { fileSourceId: sourceId });
  const conflicts = [
    ...accesses.map(row => ({ kind: 'access', id: row.id, ownerId: row.ownerId, name: row.accessName, reference: accessReference(row, sourceId) })),
    ...models.map(row => ({ kind: 'model', id: row.id, ownerId: row.ownerId, name: row.modelName, reference: modelReference(row) })),
  ].flatMap(({ reference, ownerId, name, id, kind }) => {
    const available = reference && tableFields.get(reference.table);
    const used = new Set(reference?.fields.map(field => field.toLowerCase()));
    const opaque = !available || [...used].some(field => !available.has(field));
    const changed = opaque ? [] : changes.filter(sheet => sheet.tableName === reference?.table)
      .flatMap(sheet => [...sheet.removed, ...sheet.changed].map(field => field.field))
      .filter(field => used.has(field.toLowerCase()));
    if (!opaque && !changed.length) return [];
    return [{ kind, ...(ownerId === owner ? { id, name } : {}), ...(opaque ? { opaque: true } : { fields: changed }) }];
  });
  if (conflicts.length) throw cliError(409, 'FILE_SOURCE_SCHEMA_REFERENCED', '存在受影响或无法核对字段的接入与模型，请先更新引用', {
    references: conflicts.slice(0, 30), total: conflicts.length,
  });
  return {
    dependencies: { models: models.length, accesses: accesses.length, folders },
    baselineHash: projectRequestHash({
      accesses: accesses.map(({ id, updatedAt, sourceType, mode, physicalTableName, tableName, outputFields, inputParams, blueprintData }) =>
        [id, updatedAt.toISOString(), sourceType, mode, physicalTableName, tableName, outputFields, inputParams, blueprintData]),
      models: models.map(({ id, version, definition }) => [id, version, definition]),
      tables: tables.map(({ tableName, columns, primaryKey }) => ({ tableName, columns, primaryKey })), folders,
    }),
  };
}

export async function assertFileSchemaBaseline(manager: EntityManager, owner: string, effect: StoredFileSchemaEffect) {
  const source = await manager.findOneBy(FileSource, { id: effect.sourceId, ownerId: owner });
  if (!source) throw cliError(404, 'RESOURCE_NOT_FOUND', '找不到本人文件来源');
  if (source.currentVersion !== effect.expectedVersion) {
    throw cliError(409, 'FILE_SOURCE_VERSION_CONFLICT', '文件来源版本已变化，请重新预检', {
      expectedVersion: effect.expectedVersion, currentVersion: source.currentVersion,
    });
  }
  if (source.sourceName !== effect.sourceName) throw cliError(409, 'FILE_SOURCE_DEPENDENCIES_CHANGED', '来源名称已变化，请重新预检');
  const current = await fileSchemaDependencies(manager, owner, source.id, effect.sheets);
  if (current.baselineHash !== effect.baselineHash) throw cliError(409, 'FILE_SOURCE_DEPENDENCIES_CHANGED', '来源或引用已变化，请重新预检');
}
