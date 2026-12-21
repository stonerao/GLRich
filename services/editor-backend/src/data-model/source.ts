import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { createHash, randomUUID } from 'node:crypto';
import { DataSource, In, Repository, type EntityManager } from 'typeorm';
import type { MysqlConnectionOptions } from 'typeorm/driver/mysql/MysqlConnectionOptions';
import {
  DbSourceService,
  type DataAccessUserContext,
} from '../data-access/db-source.service';
import { DbSourceShareService } from '../data-access/db-source-share.service';
import { FileSourceShareService } from '../data-access/file-source-share.service';
import { FileSourceService } from '../data-access/file-source.service';
import { DataAccessService } from '../data-access/data-access.service';
import { DbSource } from '../data-access/entities/db-source.entity';
import { FileSource } from '../data-access/entities/file-source.entity';
import { DataAccess } from '../data-access/entities/data-access.entity';
import { HttpSource } from '../data-access/entities/http-source.entity';
import { HttpSourceService } from '../data-access/http/service';
import { getDatabaseAdapter } from '../data-access/adapters/database-adapter.registry';
import { analysisIdentifier } from '../data-access/analysis/columns';
import type {
  DatabaseAdapter,
  DatabaseConnection,
  TableColumnInfo,
} from '../data-access/adapters/database-adapter.interface';
import { restrictLocalSql } from './sql';
import { apiRequest, apiRows } from './http';
import {
  record,
  modelConfig,
  modelFields,
  type ModelDefinition,
} from './types';

export interface ModelSourceConnection {
  adapter: DatabaseAdapter;
  connection: DatabaseConnection;
  columns: (table: string) => Promise<TableColumnInfo[]>;
  prepare: (sql: string) => string;
  scope: 'database' | 'file' | 'configured-response';
}
export type ResolvedSource =
  | { kind: 'db'; source: DbSource }
  | { kind: 'file'; source: FileSource }
  | { kind: 'httpSource'; source: HttpSource }
  | { kind: 'access'; source: DataAccess };

function isPipelineAccess(access: DataAccess) {
  const blueprint = record(access.blueprintData);
  return (
    access.mode === 'pipeline' ||
    Boolean(blueprint.pipeline) ||
    record(blueprint.pipelineDesigner).enabled === true
  );
}

function dbCacheRevision({ id, status, dbType, host, port, database, username, password }: DbSource) {
  return createHash('sha256')
    .update(JSON.stringify([id, status, dbType, host, port, database, username, password]))
    .digest('hex');
}

@Injectable()
export class ModelSourceService {
  constructor(
    @InjectRepository(DbSource) private readonly dbRepo: Repository<DbSource>,
    @InjectRepository(FileSource)
    private readonly fileRepo: Repository<FileSource>,
    @InjectRepository(DataAccess)
    private readonly accessRepo: Repository<DataAccess>,
    private readonly dbService: DbSourceService,
    private readonly fileService: FileSourceService,
    private readonly accessService: DataAccessService,
    private readonly database: DataSource,
    @InjectRepository(HttpSource)
    private readonly httpRepo: Repository<HttpSource>,
    private readonly httpService: HttpSourceService,
    private readonly dbShares: DbSourceShareService,
    private readonly fileShares: FileSourceShareService,
  ) {}

  async list(user: DataAccessUserContext) {
    const admin = user.isSuperAdmin === true || user.isSuperAdmin === 1;
    const [databases, files, accessList, httpSources, grantedIds, grantedFiles] =
      await Promise.all([
        this.dbService.findAll(user),
        this.fileService.findAll(user),
        this.accessService.listForModel(user),
        this.httpService.list(user),
        admin ? Promise.resolve([]) : this.dbShares.grantedSourceIds(user),
        admin ? Promise.resolve([]) : this.fileShares.grantedSourceIds(user),
      ]);
    const owned = new Set(databases.map((source) => source.id));
    const sharedIds = grantedIds.filter((id) => !owned.has(id));
    const sharedDatabases = sharedIds.length
      ? await this.dbRepo.findBy({ id: In(sharedIds) })
      : [];
    const ownedFiles = new Set(files.map((source) => source.id));
    const sharedFileIds = grantedFiles.filter((id) => !ownedFiles.has(id));
    const sharedFiles = sharedFileIds.length
      ? await this.fileRepo.findBy({ id: In(sharedFileIds) })
      : [];
    const sharedAccessIds = new Set(
      accessList.shared.map((source) => source.id),
    );
    return [
      ...[...databases, ...sharedDatabases].map((source) => ({
        id: source.id,
        datasourceId: source.id,
        datasourceName: source.dbName,
        datasourceType:
          source.dbType === 'mssql' ? 'SQLSERVER' : source.dbType.toUpperCase(),
        sourceType: 'db',
        databaseName: source.database,
        status: source.status,
        shared: !owned.has(source.id),
      })),
      ...[...files, ...sharedFiles].map((source) => ({
        id: source.id,
        datasourceId: source.id,
        datasourceName: source.sourceName,
        datasourceType: source.fileType,
        sourceType: 'file',
        status: source.status,
        shared: !ownedFiles.has(source.id),
      })),
      ...[...accessList.owned, ...accessList.shared].map((source) => ({
        id: source.id,
        datasourceId: source.id,
        datasourceName: source.accessName,
        datasourceType: 'API',
        sourceType: 'access',
        status: source.status,
        shared: sharedAccessIds.has(source.id),
      })),
      ...httpSources.map((source) => ({
        id: source.id,
        datasourceId: source.id,
        datasourceName: source.sourceName,
        datasourceType: 'API',
        sourceType: 'httpSource',
        status: source.status,
      })),
    ];
  }

  async resolve(
    definition: Pick<
      ModelDefinition,
      'datasourceId' | 'sourceType' | 'datasourceType'
    > &
      Partial<Pick<ModelDefinition, 'modelType'>>,
    user: DataAccessUserContext,
    manager?: EntityManager,
  ): Promise<ResolvedSource> {
    const id = definition.datasourceId,
      rawHint = String(definition.sourceType || '').toLowerCase(),
      hint =
        { database: 'db', api: 'access', rest_api: 'access' }[rawHint] ||
        rawHint;
    const criteria = { where: { id }, ...(manager ? { lock: { mode: 'pessimistic_read' as const } } : {}) };
    const api = definition.modelType === 'API',
      [db, file, access, httpSource] = await Promise.all([
        !api && (!hint || hint === 'db') ? (manager?.getRepository(DbSource) ?? this.dbRepo).findOne(criteria) : null,
        !api && (!hint || hint === 'file')
          ? (manager?.getRepository(FileSource) ?? this.fileRepo).findOne(criteria)
          : null,
        !api && (!hint || ['access', 'http'].includes(hint))
          ? this.accessRepo.findOneBy({ id })
          : null,
        api || !hint || hint === 'httpsource'
          ? this.httpRepo.findOneBy({ id })
          : null,
      ]);
    if ([db, file, access, httpSource].filter(Boolean).length > 1)
      throw new BadRequestException('数据源标识不唯一，请指定来源类型');
    if (db) {
      const admin = user.isSuperAdmin === true || user.isSuperAdmin === 1;
      if (
        db.ownerId !== user.id &&
        !admin &&
        (await this.dbShares.canUse(id, user))
      ) {
        return { kind: 'db', source: db };
      }
      return { kind: 'db', source: await this.dbService.findById(id, user) };
    }
    if (file)
      return {
        kind: 'file',
        source: await this.fileService.findForModel(id, user),
      };
    if (access)
      return {
        kind: 'access',
        source: (await this.accessService.forModel(id, user)).access,
      };
    if (httpSource)
      return {
        kind: 'httpSource',
        source: await this.httpService.find(id, user),
      };
    throw new NotFoundException('数据模型引用的数据源不存在');
  }

  async databases(
    definition: Pick<ModelDefinition, 'datasourceId' | 'sourceType' | 'datasourceType'>,
    user: DataAccessUserContext,
  ) {
    const resolved = await this.resolve(definition, user);
    if (resolved.kind !== 'db')
      throw new BadRequestException('当前来源不是数据库连接');
    const adapter = getDatabaseAdapter(resolved.source.dbType);
    return { databases: adapter.getDatabases ? await adapter.getDatabases(resolved.source) : null };
  }

  async schemas(
    definition: Pick<ModelDefinition, 'datasourceId' | 'sourceType' | 'datasourceType' | 'databaseName'>,
    user: DataAccessUserContext,
  ) {
    const resolved = await this.resolve(definition, user);
    if (resolved.kind !== 'db')
      throw new BadRequestException('当前来源不是数据库连接');
    const adapter = getDatabaseAdapter(resolved.source.dbType);
    return {
      schemas: adapter.getSchemas
        ? await adapter.getSchemas(this.databaseSource(resolved.source, definition.databaseName))
        : null,
    };
  }

  async tables(
    definition: Pick<ModelDefinition, 'datasourceId' | 'sourceType' | 'datasourceType' | 'databaseName'> & { schema?: string; qualified?: boolean },
    user: DataAccessUserContext,
  ) {
    return (await this.tableOptions(definition, user)).map(({ value }) => value);
  }

  async tableOptions(
    definition: Pick<
      ModelDefinition,
      'datasourceId' | 'sourceType' | 'datasourceType' | 'databaseName'
    > & { schema?: string; qualified?: boolean },
    user: DataAccessUserContext,
    resolvedSource?: ResolvedSource,
  ) {
    const resolved = resolvedSource ?? await this.resolve(definition, user);
    if (definition.schema && resolved.kind !== 'db')
      throw new BadRequestException('当前来源不支持按 Schema 浏览');
    if (resolved.kind === 'db') {
      const adapter = getDatabaseAdapter(resolved.source.dbType);
      if (definition.schema && !adapter.getSchemas)
        throw new BadRequestException('当前数据库连接不支持按 Schema 浏览');
      const tables = await adapter.getTables(
        this.databaseSource(resolved.source, definition.databaseName),
        { schema: definition.schema, qualified: definition.qualified },
      );
      return tables.map((value) => ({ value, label: value }));
    }
    if (resolved.kind === 'file')
      return (
        await this.fileService.findTablesForModel(resolved.source.id, user)
      ).map(({ tableName, sheetName }) => ({ value: tableName, label: sheetName || tableName }));
    return [{ value: 'response', label: 'response' }];
  }

  async cacheRevision(resolved: ResolvedSource, user: DataAccessUserContext) {
    if (resolved.kind === 'db') return dbCacheRevision(resolved.source);
    if (resolved.kind === 'file')
      return [resolved.source.id, resolved.source.currentVersion];
    if (resolved.kind === 'httpSource')
      return [
        resolved.source.id,
        resolved.source.revision,
        resolved.source.status,
      ];
    const access = resolved.source,
      accessUser = (await this.accessService.forModel(access.id, user)).actor,
      blueprint = record(access.blueprintData),
      pipeline = record(blueprint.pipeline);
    const active = isPipelineAccess(access);
    const nodes = active && Array.isArray(pipeline.nodes)
      ? pipeline.nodes.map(record).filter((node) => node.type === 'source')
      : [];
    const ids = active
      ? nodes.filter((node) => node.sourceType === 'file')
          .map((node) => String(node.fileSourceId || ''))
      : access.sourceType === 'file'
        ? [access.fileSourceId]
        : [];
    const files = await Promise.all(
      [...new Set(ids.filter(Boolean))]
        .sort()
        .map((id) => this.fileService.findById(id, accessUser)),
    );
    if (files.some((file) => file.status !== 1))
      throw new BadRequestException('模型引用的文件来源已停用');
    const dbCodes = active
      ? nodes.filter((node) => !node.sourceType || node.sourceType === 'db').map((node) => String(node.dbCode || ''))
      : access.sourceType === 'db' || !access.sourceType && !access.fileSourceId ? [access.dbCode] : [];
    const databases = await Promise.all([...new Set(dbCodes.filter(Boolean))].sort()
      .map((code) => this.dbService.findByDbCodeForOwner(code, access.ownerId)));
    return [
      createHash('sha256').update(JSON.stringify(access)).digest('hex'),
      files.map((file) => [file.id, file.currentVersion]),
      databases.map(dbCacheRevision),
      await this.accessService.httpSourceRevisions(
        active
          ? { blueprintData: { pipeline } }
          : { httpConfig: access.httpConfig },
        accessUser,
      ),
    ];
  }

  private databaseSource(source: DbSource, databaseName?: string) {
    return Object.assign(new DbSource(), source, {
      database: databaseName?.trim() || source.database,
    });
  }

  private async localConnection() {
    const options = this.database.options as MysqlConnectionOptions;
    const adapter = getDatabaseAdapter('mysql');
    const connection = await adapter.connect(
      {
        dbType: 'mysql',
        host: options.host || '127.0.0.1',
        port: options.port || 3306,
        username: options.username || '',
        password: options.password || '',
        database: options.database || '',
      },
      { analysis: true },
    );
    return { adapter, connection, database: options.database || '' };
  }

  private executeApi(
    definition: ModelDefinition,
    parameters: Record<string, unknown>,
    user: DataAccessUserContext,
    includePreviewResponse = false,
  ) {
    const { config, inputParams, values } = apiRequest(definition, parameters);
    return this.accessService.executeHttpModel(
      config,
      inputParams,
      values,
      user,
      includePreviewResponse,
    );
  }

  async previewApiResponse(
    definition: ModelDefinition,
    parameters: Record<string, unknown>,
    user: DataAccessUserContext,
  ) {
    const resolved = await this.resolve(definition, user);
    if (resolved.kind !== 'httpSource' || resolved.source.status !== 1)
      throw new BadRequestException('请选择已启用的 HTTP 来源');
    const result = await this.executeApi(definition, parameters, user, true);
    return { response: result.previewResponse ?? null };
  }

  async withConnection<T>(
    definition: ModelDefinition,
    parameters: Record<string, unknown>,
    user: DataAccessUserContext,
    run: (source: ModelSourceConnection) => Promise<T>,
    resolvedSource?: ResolvedSource,
  ): Promise<T> {
    const resolved = resolvedSource ?? await this.resolve(definition, user);
    if (resolved.source.status !== 1)
      throw new BadRequestException('模型数据源已禁用');
    if (resolved.kind === 'httpSource') {
      if (definition.modelType !== 'API')
        throw new BadRequestException('HTTP来源需要使用 API 模型');
      const result = await this.executeApi(definition, parameters, user);
      return this.withResponseTable(
        apiRows(result.rows, definition),
        new DataAccess(),
        definition,
        run,
      );
    }
    if (resolved.kind === 'db') {
      const source = this.databaseSource(
          resolved.source,
          definition.databaseName,
        ),
        adapter = getDatabaseAdapter(source.dbType),
        connection = await adapter.connect(source, { analysis: true });
      try {
        return await run({
          adapter,
          connection,
          columns: (table) => adapter.getTableColumns(source, table),
          prepare: (sql) => sql,
          scope: 'database',
        });
      } finally {
        await connection.close();
      }
    }
    if (resolved.kind === 'file') {
      const tables = await this.fileService.findTablesForModel(
          resolved.source.id,
          user,
        ),
        allowed = new Set(tables.map((table) => table.tableName));
      const aliases: Record<string, string> = {};
      for (const table of tables)
        if (
          tables.filter((item) => item.sheetName === table.sheetName).length ===
            1 &&
          !allowed.has(table.sheetName)
        ) {
          aliases[table.sheetName] = table.tableName;
          allowed.add(table.sheetName);
        }
      const { adapter, connection, database } = await this.localConnection();
      try {
        return await run({
          adapter,
          connection,
          scope: 'file',
          prepare: (sql) => restrictLocalSql(sql, allowed, database, aliases),
          columns: async (table) => {
            const name = aliases[table] || table;
            const declared = await this.fileService.getTableColumnsForModel(
              name,
              resolved.source.id,
              user,
            );
            if (!connection.describeQuery)
              throw new BadRequestException('当前连接没有文件表元数据');
            const actual = await connection.describeQuery(
              `SELECT * FROM ${adapter.quoteIdentifier(name)} WHERE 1 = 0`,
            );
            return actual.map((column) => {
              const original = declared.find(
                (field) => field.name === column.name,
              );
              return {
                ...column,
                ...(original
                  ? { type: original.type, comment: original.comment }
                  : {}),
              };
            });
          },
        });
      } finally {
        await connection.close();
      }
    }
    let rows: Record<string, any>[];
    if (
      resolved.source.sourceType === 'http' ||
      isPipelineAccess(resolved.source)
    ) {
      const result = await this.accessService.executeForModel(
        resolved.source.id,
        parameters,
        user,
      );
      const data: unknown = result.data;
      rows = (Array.isArray(data) ? data : data == null ? [] : [data]).map(
        (item) =>
          typeof item === 'object' && item !== null && !Array.isArray(item)
            ? (item as Record<string, any>)
            : { value: item },
      );
    } else {
      rows = await this.accessService.withAnalysisSourceForModel(
        resolved.source.id,
        parameters,
        user,
        (source) =>
          source.query(
            `SELECT * FROM (${source.sql}\n) ${source.adapter.quoteIdentifier('__model_access')}`,
            source.params,
          ),
      );
    }
    return this.withResponseTable(rows, resolved.source, definition, run);
  }

  assertReadOnlySource(definition: ModelDefinition, resolved: ResolvedSource) {
    if (resolved.kind === 'db' || resolved.kind === 'file') return;
    if (resolved.kind === 'httpSource' && definition.modelType === 'API') {
      const { config } = apiRequest(definition, {});
      if (String(config.method ?? 'GET').toUpperCase() === 'GET') return;
    }
    if (resolved.kind === 'access' && ['db', 'file'].includes(resolved.source.sourceType) && !isPipelineAccess(resolved.source)) return;
    throw new ForbiddenException({
      code: 'DATA_MODEL_SOURCE_UNAVAILABLE',
      message: '当前模型的来源没有可用的只读查询入口',
    });
  }

  private async withResponseTable<T>(
    rows: Record<string, any>[],
    access: DataAccess,
    definition: ModelDefinition,
    run: (source: ModelSourceConnection) => Promise<T>,
  ) {
    const declared = modelFields(definition);
    const names = [
      ...new Set([
        ...(access.outputFields?.map((field) =>
          String(field.alias || field.name),
        ) || []),
        ...rows.flatMap((row) => Object.keys(row)),
        ...(!rows.length
          ? declared.map((field) =>
              definition.modelType === 'API'
                ? field.fieldName
                : field.sourceField || field.fieldName,
            )
          : []),
      ]),
    ];
    if (!names.length)
      throw new BadRequestException(
        '接口未返回可识别字段，请配置输出字段后重试',
      );
    const columns = names.map((name) => {
      const values = rows
        .map((row) => row[name])
        .filter((value) => value !== null && value !== undefined);
      const kinds = new Set(values.map((value) => typeof value));
      const type = !values.length
        ? 'VARCHAR'
        : kinds.size > 1 || kinds.has('object')
          ? 'JSON'
          : kinds.has('number')
            ? 'DOUBLE'
            : kinds.has('boolean')
              ? 'BOOLEAN'
              : 'VARCHAR';
      return {
        name,
        type,
        nullable: true,
        key: '',
        defaultValue: null,
        comment: String(
          access.outputFields?.find(
            (field) => (field.alias || field.name) === name,
          )?.description || '',
        ),
      };
    });
    const logical =
        definition.factTable || modelConfig(definition).factTable || 'response',
      physical = '__model_' + randomUUID().replace(/-/g, '');
    const { adapter, connection, database } = await this.localConnection(),
      quote = (name: string) => analysisIdentifier(adapter.type, name);
    const schema = columns.length
      ? columns
          .map(
            (column) =>
              `${quote(column.name)} ${column.type === 'JSON' ? 'JSON' : column.type === 'DOUBLE' ? 'DOUBLE' : column.type === 'BOOLEAN' ? 'TINYINT' : 'LONGTEXT'} NULL`,
          )
          .join(', ')
      : '`__empty` INT NULL';
    try {
      await connection.query(
        `CREATE TEMPORARY TABLE ${quote(physical)} (${schema})`,
      );
      if (columns.length)
        for (let offset = 0; offset < rows.length; offset += 200) {
          const batch = rows.slice(offset, offset + 200),
            params = batch.flatMap((row) =>
              columns.map((column) =>
                row[column.name] == null
                  ? null
                  : column.type === 'JSON'
                    ? JSON.stringify(row[column.name])
                    : row[column.name],
              ),
            );
          await connection.query(
            `INSERT INTO ${quote(physical)} (${columns.map((column) => quote(column.name)).join(', ')}) VALUES ${batch.map(() => '(' + columns.map(() => '?').join(', ') + ')').join(', ')}`,
            params,
          );
        }
      const replacements = { response: physical, [logical]: physical };
      return await run({
        adapter,
        connection,
        scope: 'configured-response',
        columns: async (table) => {
          if (!Object.hasOwn(replacements, table))
            throw new BadRequestException('接口模型只提供当前响应表');
          return columns;
        },
        prepare: (sql) =>
          restrictLocalSql(
            sql,
            new Set([...Object.keys(replacements), physical]),
            database,
            replacements,
          ),
      });
    } finally {
      try {
        await connection.query(
          `DROP TEMPORARY TABLE IF EXISTS ${quote(physical)}`,
        );
      } finally {
        await connection.close();
      }
    }
  }
}
