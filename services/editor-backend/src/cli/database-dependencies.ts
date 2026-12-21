import type { EntityManager } from 'typeorm';
import { getDatabaseAdapter } from '../data-access/adapters/database-adapter.registry';
import { DataAccess } from '../data-access/entities/data-access.entity';
import { DbSourceShare } from '../data-access/entities/db-source-share.entity';
import type { DbSource } from '../data-access/entities/db-source.entity';
import { supportsFixedDataAccess } from '../data-access/runtime-reference';
import { DataModel } from '../data-model/entities/model';
import { modelFields, modelGraph, record } from '../data-model/types';
import { projectRequestHash } from '../projects/project-creation-requests';
import { cliError } from './protocol';

type Reference = { table: string; database?: string; fields: string[] };

function modelReferences(model: DataModel): Reference[] | undefined {
  if (!['DETAIL', 'AGGREGATION'].includes(model.modelType)) return undefined;
  try {
    const { table, relations } = modelGraph(model.definition);
    if (!table || !Array.isArray(relations)) return undefined;
    const tables = [table, ...relations.map(relation => String(record(relation).dimensionTable || ''))];
    if (tables.some(name => !name)) return undefined;
    const database = model.definition.databaseName?.trim() || undefined;
    const fields = modelFields(model.definition).filter(field => !field.isCalculated && field.fieldType !== 'CALCULATED');
    if (fields.some(field => field.sourceTable && !tables.includes(field.sourceTable))) return undefined;
    return tables.map(name => ({ table: name, database,
      fields: fields.filter(field => (field.sourceTable || table) === name).map(field => field.sourceField || field.fieldName),
    }));
  } catch {
    return undefined;
  }
}

function accessReferences(access: DataAccess): Reference[] | undefined {
  if (access.sourceType !== 'db' || access.mode === 'sql' || !supportsFixedDataAccess(access) ||
      access.blueprintData?.pipelineDormant || access.blueprintData?.pipelineDesigner?.sources?.length) return undefined;
  return [{ table: access.tableName, fields: [...access.outputFields, ...(access.inputParams ?? [])].map(field => field.name) }];
}

async function describeColumns(source: DbSource, table: string) {
  try {
    return (await getDatabaseAdapter(source.dbType).getTableColumns(source, table))
      .map(({ name, type, nullable, key }) => ({ name, type, nullable, key }))
      .sort((left, right) => left.name.localeCompare(right.name, 'en'));
  } catch {
    throw cliError(422, 'DB_SOURCE_SCHEMA_UNAVAILABLE', '无法读取关联数据表，请核对连接预设和数据库授权');
  }
}

export async function dbDependencies(manager: EntityManager, source: DbSource, next: DbSource, changesTarget: boolean) {
  const models = await manager.find(DataModel, { where: { datasourceId: source.id }, order: { id: 'ASC' } });
  const accesses = await manager.getRepository(DataAccess).createQueryBuilder('access')
    .where("access.ownerId = :owner AND (access.dbCode = :code OR JSON_SEARCH(access.blueprintData, 'one', :pattern, NULL, '$.pipeline.nodes[*].dbCode', '$.pipelineDormant.nodes[*].dbCode', '$.pipelineDesigner.sources[*].dbCode') IS NOT NULL)", {
      owner: source.ownerId, code: source.dbCode, pattern: source.dbCode.replace(/[\\_%]/g, '\\$&'),
    })
    .orderBy('access.id', 'ASC').getMany();
  const shares = await manager.find(DbSourceShare, { where: { sourceId: source.id, status: 1 }, order: { id: 'ASC' } });
  const references = [...models.map(modelReferences), ...accesses.map(accessReferences)];
  const opaque = references.filter(items => items === undefined).length;
  if (changesTarget && (opaque || shares.length)) {
    throw cliError(409, 'DB_SOURCE_TARGET_REFERENCED', '切换数据库前需处理未能核对的查询或现有数据源共享授权', { opaque, shares: shares.length });
  }
  const tables = new Map<string, Reference>();
  for (const ref of references.flatMap(value => value ?? [])) {
    const id = JSON.stringify([ref.database || '', ref.table]);
    const previous = tables.get(id);
    if (previous) previous.fields.push(...ref.fields);
    else tables.set(id, ref);
  }
  type Columns = Awaited<ReturnType<typeof describeColumns>>;
  const columns: { table: string; database?: string; before?: Columns; after: Columns }[] = [];
  for (const { table, database, fields } of tables.values()) {
    const available = await describeColumns({ ...next, database: database || next.database }, table);
    const names = new Set(available.map(column => column.name));
    if (!names.size || fields.some(field => !names.has(field))) {
      throw cliError(422, 'DB_SOURCE_SCHEMA_INCOMPATIBLE', '连接预设缺少关联数据表或字段');
    }
    const previous = changesTarget ? await describeColumns({ ...source, database: database || source.database }, table) : undefined;
    if (previous) {
      const current = new Map(available.map(column => [column.name, column]));
      if (!previous.length || previous.some(column => projectRequestHash(current.get(column.name) ?? null) !== projectRequestHash(column))) {
        throw cliError(422, 'DB_SOURCE_SCHEMA_INCOMPATIBLE', '切换前后的关联表字段类型或约束不兼容');
      }
    }
    columns.push({ table, database, before: previous, after: available });
  }
  return {
    dependencies: { models: models.length, accesses: accesses.length, shares: shares.length, opaque, tables: tables.size },
    baselineHash: projectRequestHash({
      models: models.map(({ id, version, definition }) => [id, version, definition]),
      accesses: accesses.map(({ id, updatedAt, mode, tableName, inputParams, outputFields, sqlText, blueprintData }) =>
        [id, updatedAt.toISOString(), mode, tableName, inputParams, outputFields, sqlText, blueprintData]),
      shares: shares.map(({ id, targetId, targetType }) => [id, targetId, targetType]),
      columns,
    }),
  };
}
