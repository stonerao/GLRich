import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  type OnModuleDestroy,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import type { DataAccessUserContext } from '../../data-access/db-source.service';
import {
  analysisColumns,
  analysisIdentifier,
  scalar,
} from '../../data-access/analysis/columns';
import type { AnalysisSource } from '../../data-access/analysis/source';
import { DataModelService } from '../service';
import { ModelSourceService, type ResolvedSource } from '../source';
import type { DataModel } from '../entities/model';
import {
  jsonValue,
  modelDefinitionSchema,
  modelFields,
  modelQuerySchema,
  parse,
  record,
  type ModelDefinition,
  type ModelQuery,
} from '../types';
import { compileModelSql } from '../sql';
import { resolveQueryParameters } from '../parameters';
import { modelBase } from './base';
import { compileModelQuery } from './compile';

@Injectable()
export class DataModelQueryService implements OnModuleDestroy {
  private readonly cache = new Map<
    string,
    { until: number; value: Awaited<ReturnType<DataModelQueryService['execute']>> }
  >();
  constructor(
    private readonly models: DataModelService,
    private readonly sources: ModelSourceService,
  ) {}
  onModuleDestroy() {
    this.cache.clear();
  }
  async config(id: string, user: DataAccessUserContext) {
    const model = await this.models.detail(id, user);
    const configured = jsonValue(model.sqlParameters, '模型参数');
    if (configured !== undefined && !Array.isArray(configured))
      throw new BadRequestException('模型参数配置需要数组');
    const parameters = (configured || [])
      .map(record)
      .filter(
        (parameter) =>
          typeof parameter.name === 'string' && parameter.name.length > 0,
      )
      .map(({ name, type, required, description, defaultValue }) => ({
        name,
        type,
        required,
        description,
        defaultValue,
      }));
    return {
      modelId: model.id,
      modelName: model.modelName,
      modelType: model.modelType,
      fields: modelFields(parse(modelDefinitionSchema, model)),
      hasParameters: parameters.length > 0,
      parameters,
    };
  }
  static resolveParameters(definition: ModelDefinition, input: Record<string, unknown> = {}) {
    return resolveQueryParameters(definition.sqlParameters, input);
  }
  async query(id: string, input: unknown, user: DataAccessUserContext, forbiddenAccessCodes?: ReadonlySet<string>) {
    const model = await this.models.entity(id, user);
    return this.queryModel(model, input, user, forbiddenAccessCodes);
  }

  async readOnlyContext(model: DataModel, user: DataAccessUserContext) {
    if (model.status !== 1) throw new BadRequestException('数据模型已禁用');
    const actor = await this.models.actor(model, user);
    const source = await this.sources.resolve(model.definition, actor);
    if (source.source.status !== 1) throw new BadRequestException('模型数据源已禁用');
    this.sources.assertReadOnlySource(model.definition, source);
    return { actor, source };
  }

  async queryReadOnly(model: DataModel, input: unknown, user: DataAccessUserContext) {
    return this.queryModel(model, input, user, undefined, await this.readOnlyContext(model, user));
  }

  private async queryModel(
    model: DataModel, input: unknown, user: DataAccessUserContext, forbiddenAccessCodes?: ReadonlySet<string>,
    context?: { actor: DataAccessUserContext; source: ResolvedSource },
  ) {
    const { id } = model;
    if (model.status !== 1) throw new BadRequestException('数据模型已禁用');
    const actor = context?.actor ?? await this.models.actor(model, user);
    const source = context?.source ?? await this.sources.resolve(model.definition, actor);
    if (source.kind === 'access' && forbiddenAccessCodes?.has(source.source.accessCode.trim()))
      throw new ForbiddenException('摄像头接入不能通过公开数据模型查询访问');
    if (source.source.status !== 1)
      throw new BadRequestException('模型数据源已禁用');
    const request = parse(modelQuerySchema, input);
    const cacheEnabled =
      model.definition.enableCache === 1 &&
      request.useCache !== false &&
      model.definition.cacheDuration > 0;
    const key = cacheEnabled
      ? createHash('sha256')
          .update(
            JSON.stringify([
              id,
              model.version,
              user.id,
              await this.sources.cacheRevision(source, actor),
              request,
            ]),
          )
          .digest('hex')
      : '';
    for (const [cacheKey, entry] of this.cache)
      if (entry.until <= Date.now()) this.cache.delete(cacheKey);
    const cached = cacheEnabled ? this.cache.get(key) : undefined;
    if (cached)
      return {
        ...structuredClone(cached.value),
        cached: true,
        cacheExpiresAt: new Date(cached.until).toISOString(),
      };
    const result = await this.execute(model.definition, request, actor, id, '', context?.source);
    if (cacheEnabled) {
      if (this.cache.size >= 128)
        this.cache.delete(this.cache.keys().next().value!);
      this.cache.set(key, {
        until: Date.now() + model.definition.cacheDuration * 1000,
        value: structuredClone(result),
      });
    }
    return result;
  }
  async previewDefinition(
    definition: ModelDefinition,
    input: unknown,
    user: DataAccessUserContext,
  ) {
    return this.execute(
      definition,
      parse(modelQuerySchema, input),
      user,
      definition.id || 'preview',
    );
  }
  async preview(
    id: string,
    input: {
      limit?: unknown;
      filterCondition?: unknown;
      parameters?: unknown;
    },
    user: DataAccessUserContext,
  ) {
    const model = await this.models.entity(id, user);
    if (model.status !== 1) throw new BadRequestException('数据模型已禁用');
    const condition = String(input.filterCondition || '').trim();
    if (condition) this.models.assertWritable(model, user);
    const request = parse(modelQuerySchema, {
      parameters: input.parameters || {},
      pagination: {
        page: 1,
        pageSize: Number(input.limit ?? 100),
        countTotal: false,
      },
      useCache: false,
    });
    return this.execute(
      model.definition,
      request,
      await this.models.actor(model, user),
      id,
      condition,
    );
  }
  async describeSql(input: Record<string, any>, user: DataAccessUserContext) {
    const definition = parse(modelDefinitionSchema, {
      ...input,
      modelName: 'SQL 元数据',
      modelType: 'SQL',
    });
    return this.sources.withConnection(
      definition,
      input.parameters || {},
      user,
      async (source) => {
        const compiled = compileModelSql(
          String(input.sql || input.sqlContent || ''),
          input.parameters || {},
          source.adapter,
          { allowMissingModelParameters: true },
        );
        const sql = source.prepare(compiled.sql),
          alias = analysisIdentifier(source.adapter.type, '__model_metadata');
        if (!source.connection.describeQuery)
          throw new BadRequestException('当前连接没有查询字段元数据');
        return source.connection.describeQuery(
          `SELECT * FROM (${sql}\n) ${alias} WHERE 1 = 0`,
          compiled.params,
        );
      },
    );
  }
  private async execute(
    definition: ModelDefinition,
    request: ModelQuery,
    actor: DataAccessUserContext,
    id: string,
    rawCondition = '',
    resolvedSource?: ResolvedSource,
  ) {
    const started = Date.now(),
      parameters = DataModelQueryService.resolveParameters(definition, request.parameters);
    return this.sources.withConnection(
      definition,
      parameters,
      actor,
      async (source) => {
        const base = await modelBase(definition, parameters, source);
        if (rawCondition) {
          const prefix = 'SELECT 1 WHERE ',
            condition = compileModelSql(
              prefix + '(' + rawCondition + ')',
              parameters,
              source.adapter,
              { parameterOffset: base.params.length },
            );
          base.sql = source.prepare(
            `SELECT * FROM (${base.sql}\n) ${analysisIdentifier(source.adapter.type, '__model_preview')} WHERE ${condition.sql.slice(prefix.length)}`,
          );
          base.params.push(...condition.params);
        }
        const query = compileModelQuery(base, source, definition, request);
        const raw = await source.connection.query(query.sql, query.params),
          hasMore = raw.length > query.limit,
          pageRows = raw.slice(0, query.limit);
        const total = query.countTotal
          ? Number(
              (await source.connection.query(query.countSql, query.params))[0]
                ?.__total || 0,
            )
          : null;
        const normalizedColumns = query.outputs.map((output) => ({
          ...output.column,
          name: output.alias,
        }));
        const analysis = {
          adapter: source.adapter,
          columns: normalizedColumns,
          dateZone: 'UTC',
        } as AnalysisSource;
        const typed = analysisColumns(analysis),
          types = new Map(typed.map((column) => [column.name, column]));
        const rows = pageRows.map((row) =>
          Object.fromEntries(
            query.outputs.map((output) => {
              const value: unknown = row[output.alias],
                type = types.get(output.alias)!;
              return [
                output.alias,
                /^jsonb?$/i.test(output.column.type)
                  ? typeof value === 'string'
                    ? JSON.parse(value)
                    : (value ?? null)
                  : scalar(value, type, analysis),
              ];
            }),
          ),
        );
        const fieldMetadata = Object.fromEntries(
          query.outputs.map((output) => {
            const type = types.get(output.alias)!.type,
              field = base.fields.get(output.field);
            return [
              output.alias,
              {
                originalField: output.field,
                alias: output.alias,
                type: ['number', 'boolean'].includes(type)
                  ? type
                  : ['date', 'datetime', 'timestamp'].includes(type)
                    ? 'date'
                    : 'string',
                format: field?.formatPattern || null,
                aggregation: output.aggregate || null,
              },
            ];
          }),
        );
        return {
          modelId: id,
          modelName: definition.modelName,
          dataset: {
            dimensions: query.outputs.map((output) => output.alias),
            source: rows,
          },
          fieldMetadata,
          columns: query.outputs.map((output) => ({
            field: output.field,
            alias: output.alias,
            rowKey: output.alias,
            dataType: output.column.type.toUpperCase(),
            fieldType:
              base.fields.get(output.field)?.fieldType ||
              (types.get(output.alias)!.type === 'number'
                ? 'MEASURE'
                : 'DIMENSION'),
            formatPattern: base.fields.get(output.field)?.formatPattern,
            aggregationType: output.aggregate,
            sortable: true,
            filterable: true,
          })),
          rows,
          pagination: {
            page: query.pagination.page,
            pageSize: query.limit,
            total,
            totalPages: total === null ? null : Math.ceil(total / query.limit),
            hasPrevious: query.offset > 0,
            hasNext:
              total === null ? hasMore : query.offset + rows.length < total,
          },
          scope: source.scope,
          executeTime: Date.now() - started,
          updatedAt: new Date().toISOString(),
          cached: false,
        };
      },
      resolvedSource,
    );
  }
}
