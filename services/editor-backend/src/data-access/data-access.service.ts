import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import axios, { AxiosRequestConfig } from 'axios';
import { lookup } from 'dns/promises';
import { isIP } from 'net';
import { DataSource, In, IsNull, Repository, type EntityManager } from 'typeorm';
import { DataAccess } from './entities/data-access.entity';
import { DataAccessGroup } from './entities/data-access-group.entity';
import {
  BatchExportDataAccessDto,
  BatchImportDataAccessDto,
  CreateDataAccessDto,
  ExecuteDataAccessDto,
  type ResultBlueprintDraftDto,
  UpdateDataAccessFolderDto,
  UpdateDataAccessDto,
} from './dto/data-access.dto';
import { DataAccessUserContext, DbSourceService } from './db-source.service';
import { EditableDatasetService } from './dataset/service';
import { primaryField } from './dataset/rows';
import type { DatasetRow } from './dataset/rows';
import type { DatasetDraftDto } from './dataset/draft.dto';
import { blueprintOutputCatalog, mergeResultBlueprintDraft, resolveBlueprintOutput, validateDataBlueprints } from './blueprint';
import { FileSourceService } from './file-source.service';
import { getDatabaseAdapter } from './adapters/database-adapter.registry';
import {
  DatabaseAdapter,
  DatabaseConnection,
} from './adapters/database-adapter.interface';
import {
  assertAllowedHttpTemplateEnvironment,
  assertHttpTemplateEnvironmentValuesAvailable,
  assertSafeHttpTemplateStructure,
  buildHttpTemplateEnvironment,
  hasHttpTemplateEnvironmentReferences,
} from './http-template-environment';
import { PermissionsService } from '../permissions/permissions.service';
import type { AnalysisSource } from './analysis/source';
import { withFileAnalysisQuery } from './analysis/source';
import { compileAnalysisSql } from './analysis/sql';
import { analysisIdentifier } from './analysis/columns';
import { HttpSourceService } from './http/service';
import type { SourceAuthDto } from './http/dto';
import { redactAuth } from './http/types';
import { UsersService } from '../users/users.service';
import { DataAccessShareService } from './data-access-share.service';
import {
  assertShareableAccess,
  sharedAccessParameterDefinitions,
  sharedAccessParameters,
} from './data-access-share-policy';
import {
  FIXED_TABLE_COMPLETE_RESULT_LIMIT, missingFixedDataAccessParameter, supportsCompleteFixedTable, supportsFixedDataAccess,
} from './runtime-reference';
import { compileManagedAccessSql, isManagedQueryAccess, managedQueryParameters, projectManagedHttpRows } from './managed-query';

type TableQueryResult = {
  sql: string;
  params: any[];
  countSql: string;
  countParams: any[];
  resolvedParams: Record<string, any>;
};

type DataAccessExecuteDebug = {
  accessCode: string;
  dbCode: string;
  sourceType?: string;
  mode: 'table' | 'sql' | 'pipeline';
  tableName?: string;
  resultType: 'list' | 'object';
  outputTemplate?: string;
  preview: boolean;
  executedAt: string;
  executionTimeMs: number;
  rowCount: number;
  total?: number;
  requestedParams?: Record<string, any>;
  resolvedParams?: Record<string, any>;
  executedSql?: string;
  executedParams?: any[];
  countSql?: string;
  countParams?: any[];
  requestMethod?: string;
  requestUrl?: string;
  requestHeaders?: Record<string, any>;
  requestBody?: any;
  responseStatus?: number;
  errorMessage?: string;
};

type HttpKeyValueItem = {
  key?: string;
  value?: any;
  enabled?: boolean;
  secret?: boolean;
  omitEmpty?: boolean;
};

type HttpConfig = {
  sourceId?: string;
  method?: string;
  url?: string;
  headers?: HttpKeyValueItem[];
  queryParams?: HttpKeyValueItem[];
  bodyType?: 'none' | 'json' | 'form-urlencoded' | 'multipart' | 'raw';
  bodyText?: string;
  bodyParams?: HttpKeyValueItem[];
  responsePath?: string;
  timeoutMs?: number;
  maxResponseBytes?: number;
};

type HttpRuntimeParam = {
  name?: string;
  builtin?: boolean;
};

type HttpExecutionDebug = {
  requestMethod?: string;
  requestUrl?: string;
  requestHeaders?: Record<string, any>;
  requestBody?: any;
  responseStatus?: number;
};

type HttpPrivateTargetRule = {
  hostname: string;
  port?: string;
};

type PipelineSourceType = 'db' | 'file' | 'http' | 'webhook';

type PipelineNode =
  | PipelineSourceNode
  | PipelineJoinNode
  | PipelineUnionNode
  | PipelineFilterNode
  | PipelineMapNode
  | PipelineSortLimitNode
  | PipelineAggregateNode;

type PipelineBaseNode = {
  id?: string;
  type?: string;
};

type PipelineSourceNode = PipelineBaseNode & {
  type: 'source';
  sourceType?: PipelineSourceType;
  dbCode?: string;
  fileSourceId?: string;
  tableName?: string;
  physicalTableName?: string;
  httpConfig?: HttpConfig;
  webhookConfig?: { responsePath?: string; primaryKey?: string };
  inputParams?: Record<string, any>[];
  outputFields?: Record<string, any>[];
  rowLimit?: number;
};

type PipelineJoinNode = PipelineBaseNode & {
  type: 'join';
  left?: string;
  right?: string;
  joinType?: 'inner' | 'left' | 'right' | 'full';
  conditions?: Array<{
    leftField?: string;
    operator?: '=' | '!=' | '>' | '>=' | '<' | '<=';
    rightField?: string;
  }>;
};

type JoinObservation = {
  unmatchedLeft: number;
  unmatchedRight: number;
  multipleMatches: number;
  conflictingFields: string[];
};

type PipelineObservation = {
  nodeId: string;
  inputs?: { nodeId: string; total: number; rows: Record<string, unknown>[] }[];
  sample?: unknown;
  join?: JoinObservation;
};

type PipelineUnionNode = PipelineBaseNode & {
  type: 'union';
  inputs?: string[];
  alignFields?: boolean;
};

type PipelineFilterNode = PipelineBaseNode & {
  type: 'filter';
  input?: string;
  conditions?: Array<{
    field?: string;
    operator?:
      '=' | '!=' | '>' | '>=' | '<' | '<=' | 'contains' | 'in' | 'not-empty';
    value?: any;
    valueParam?: string;
  }>;
};

type PipelineMapNode = PipelineBaseNode & {
  type: 'map';
  input?: string;
  fields?: Array<{
    source?: string;
    target?: string;
    defaultValue?: any;
    transformType?: string;
    transformConfig?: Record<string, any>;
  }>;
};

type PipelineSortLimitNode = PipelineBaseNode & {
  type: 'sortLimit';
  input?: string;
  sortBy?: string;
  order?: 'asc' | 'desc';
  offset?: number;
  limit?: number;
};

type PipelineAggregateNode = PipelineBaseNode & {
  type: 'aggregate';
  input?: string;
  groupFields?: string[];
  metrics?: Array<{
    source?: string;
    target?: string;
    func?: 'count' | 'sum' | 'avg' | 'min' | 'max';
  }>;
};

type PipelineConfig = {
  version?: number;
  rowLimit?: number;
  nodes?: PipelineNode[];
  edges?: Array<{ source?: string; target?: string }>;
  outputNode?: string;
};

const DATA_ACCESS_EXPORT_SCHEMA_VERSION = 'glrich-data-access-export/v2';

type DataAccessBatchImportAction = 'create' | 'overwrite' | 'skip' | 'invalid';

type DataAccessBatchImportRow = {
  accessCode: string;
  accessName: string;
  action: DataAccessBatchImportAction;
  reason: string;
  existingId?: string;
};

type DataAccessBatchTarget = {
  sourceType: 'db' | 'file' | 'http';
  dbCode?: string;
  fileSourceId?: string;
  httpSourceId?: string;
  label: string;
};

@Injectable()
export class DataAccessService {
  constructor(
    @InjectRepository(DataAccess)
    private readonly accessRepo: Repository<DataAccess>,
    @InjectRepository(DataAccessGroup)
    private readonly groupRepo: Repository<DataAccessGroup>,
    private readonly dbSourceService: DbSourceService,
    private readonly fileSourceService: FileSourceService,
    private readonly dataSource: DataSource,
    private readonly permissionsService: PermissionsService,
    private readonly httpSources: HttpSourceService,
    private readonly users: UsersService,
    private readonly shares: DataAccessShareService,
    private readonly datasets: EditableDatasetService,
  ) {}

  async create(
    dto: CreateDataAccessDto,
    user: DataAccessUserContext,
    manager?: EntityManager,
  ): Promise<DataAccess> {
    const { datasetDraft, ...definition } = dto;
    if (datasetDraft && !manager) {
      return this.dataSource.transaction(transaction => this.create(dto, user, transaction));
    }
    const accesses = manager?.getRepository(DataAccess) ?? this.accessRepo;
    const existing = await accesses.findOne({
      where: { ownerId: user.id, accessCode: dto.accessCode },
    });
    if (existing) {
      throw new ConflictException(`数据接入编码 ${dto.accessCode} 已存在`);
    }
    await this.validateSourceConfig(definition, user);
    const entity = accesses.create({
      ...definition,
      ownerId: user.id,
      sourceType: dto.sourceType || 'db',
      dbCode: dto.dbCode || '',
    });
    const saved = await accesses.save(entity);
    if (datasetDraft && manager) await this.publishDatasetDraft(manager, saved, null, user.id, datasetDraft);
    return saved;
  }

  async update(
    id: string,
    dto: UpdateDataAccessDto,
    user: DataAccessUserContext,
  ): Promise<DataAccess> {
    return this.dataSource.transaction(async manager => this.saveUpdate(await this.findById(id, user, manager), dto, user, manager));
  }

  async updateResultBlueprint(id: string, dto: ResultBlueprintDraftDto, user: DataAccessUserContext) {
    return this.dataSource.transaction(async manager => {
      const entity = await this.findById(id, user, manager);
      entity.blueprintData = mergeResultBlueprintDraft(entity.blueprintData, dto);
      return manager.save(DataAccess, entity);
    });
  }

  async saveUpdate(entity: DataAccess, dto: UpdateDataAccessDto, user: DataAccessUserContext, manager: EntityManager) {
    this.assertReadable(entity, user);
    const { datasetDraft, ...definition } = dto;
    const payload = this.removeUndefinedFields(definition);
    if (this.shouldValidateSourceConfig(payload)) {
      await this.validateSourceConfig(
        { ...entity, ...payload } as UpdateDataAccessDto,
        user,
      );
    }
    const previous = payload.blueprintData ? Object.assign(new DataAccess(), entity) : null;
    Object.assign(entity, payload);
    const saved = await manager.save(DataAccess, entity);
    if (previous) await this.datasets.pruneWebhooks(manager, previous, saved);
    if (datasetDraft) await this.publishDatasetDraft(manager, saved, saved.id, user.id, datasetDraft);
    return saved;
  }

  private publishDatasetDraft(manager: EntityManager, access: DataAccess, previewId: string | null, actorId: string, draft: DatasetDraftDto) {
    if (this.resolveAccessMode(access) !== 'pipeline') {
      throw new BadRequestException('仅多源管道支持保存编辑后的结果');
    }
    return this.datasets.publishDraft(manager, access, previewId, actorId, draft);
  }

  async updateFolder(
    id: string,
    dto: UpdateDataAccessFolderDto,
    user: DataAccessUserContext,
  ): Promise<DataAccess> {
    const entity = await this.findById(id, user);
    const folderId = dto.folderId || null;
    if (folderId) {
      const folder = await this.findReadableFolderById(folderId, user);
      this.assertFolderMatchesAccess(folder, entity);
    }
    await this.accessRepo.update({ id: entity.id }, { folderId });
    return this.findById(id, user);
  }

  async findAll(user: DataAccessUserContext): Promise<DataAccess[]> {
    return this.accessRepo.find({
      where: this.isSuperAdmin(user) ? {} : { ownerId: user.id },
      order: { sortOrder: 'ASC', createdAt: 'DESC' },
    });
  }

  async listForModel(user: DataAccessUserContext) {
    const owned = await this.findAll(user);
    if (this.isSuperAdmin(user)) return { owned, shared: [] as DataAccess[] };
    const ids = await this.shares.grantedSourceIds(user);
    const known = new Set(owned.map((item) => item.id));
    const remaining = ids.filter((id) => !known.has(id));
    const shared = remaining.length
      ? await this.accessRepo.findBy({ id: In(remaining) })
      : [];
    return { owned, shared };
  }

  async forModel(id: string, user: DataAccessUserContext) {
    const access = await this.accessRepo.findOneBy({ id });
    if (!access) throw new NotFoundException('数据接入不存在');
    if (this.isSuperAdmin(user) || access.ownerId === user.id)
      return { access, actor: user, shared: false };
    return this.forGrantedAccess(access, user);
  }

  private async forGrantedAccess(
    access: DataAccess,
    user: DataAccessUserContext,
  ) {
    if (
      access.ownerId === user.id ||
      !(await this.shares.canUse(access.id, user))
    )
      throw new ForbiddenException('无权限使用该数据接入');
    assertShareableAccess(access);
    const owner = access.ownerId
      ? await this.users.findById(access.ownerId)
      : null;
    if (!owner || owner.status !== 1)
      throw new ForbiddenException('数据接入所有者当前不可用');
    const actor = { id: owner.id, isSuperAdmin: owner.isSuperAdmin };
    await this.runSharedAccess(access, () => this.assertSharedDependencies(access, actor));
    return {
      access,
      actor,
      shared: true,
    };
  }

  private async assertSharedDependencies(
    access: DataAccess,
    actor: DataAccessUserContext,
  ) {
    const nodes: Array<Record<string, any>> = this.resolveAccessMode(access) === 'pipeline'
      ? (access.blueprintData?.pipeline?.nodes || []).filter((node: any) => node?.type === 'source')
      : [access];
    for (const node of nodes) {
      const type = node.sourceType || 'db';
      if (type === 'db') {
        const db = await this.dbSourceService.findByDbCodeForOwner(String(node.dbCode || ''), access.ownerId);
        if (db.status !== 1) throw new BadRequestException('数据库源已停用');
      } else if (type === 'file') {
        if (!node.fileSourceId || !(node.physicalTableName || node.tableName))
          throw new BadRequestException('文件接入来源不完整');
        await this.fileSourceService.getTableColumns(
          String(node.physicalTableName || node.tableName), actor,
          { enabledOnly: true, sourceId: String(node.fileSourceId) },
        );
      }
    }
  }

  async listReceived(user: DataAccessUserContext) {
    const ids = await this.shares.grantedSourceIds(user);
    if (!ids.length) return [];
    const accesses = await this.accessRepo.find({
      where: { id: In(ids) },
      order: { sortOrder: 'ASC', createdAt: 'DESC' },
    });
    return accesses
      .filter((access) => access.ownerId !== user.id)
      .map((access) => {
        const mode = this.resolveAccessMode(access);
        const nodes =
          mode === 'pipeline' && Array.isArray(access.blueprintData?.pipeline?.nodes)
            ? access.blueprintData.pipeline.nodes
            : [];
        const configs =
          mode === 'pipeline'
            ? nodes
                .filter((node: any) => node?.type === 'source' && node.sourceType === 'http')
                .map((node: any) => node.httpConfig)
            : access.sourceType === 'http' ? [access.httpConfig] : [];
        const methods = [...new Set(configs.map((config: any) => {
          const method = String(config?.method || 'GET').toUpperCase();
          return ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].includes(method)
            ? method : 'UNKNOWN';
        }))];
        return {
          id: access.id,
          name: access.accessName,
          sourceType: access.sourceType,
          mode,
          status: access.status,
          updatedAt: access.updatedAt,
          parameters: sharedAccessParameterDefinitions(access),
          methods,
        };
      });
  }

  async executeReceived(
    id: string,
    parameters: Record<string, unknown>,
    user: DataAccessUserContext,
  ) {
    const access = await this.accessRepo.findOneBy({ id });
    if (!access) throw new NotFoundException('数据接入不存在');
    const { actor } = await this.forGrantedAccess(access, user);
    if (access.status !== 1) throw new BadRequestException('该接入已停用');
    const params = sharedAccessParameters(access, parameters);
    const result = await this.runSharedAccess(access, () =>
      this.executeSavedAccess(
        { accessCode: access.accessCode, params: this.resolveInputParams(access, params) },
        actor,
        access,
        true,
      ),
    );
    return {
      data: result.data,
      ...(result.total !== undefined ? { total: result.total } : {}),
    };
  }

  private async runSharedAccess<T>(
    access: DataAccess,
    run: () => Promise<T>,
  ): Promise<T> {
    try {
      return await run();
    } catch (error) {
      const message = error instanceof BadRequestException ? error.message : '';
      const missing = /^缺少必填参数: (.+)$/.exec(message)?.[1];
      if (
        missing &&
        sharedAccessParameterDefinitions(access).some((item) => item.name === missing)
      )
        throw new BadRequestException(`缺少必填参数: ${missing}`);
      throw new BadRequestException('共享接入执行失败，请检查参数或联系接入所有者');
    }
  }

  async executeForModel(
    id: string,
    parameters: Record<string, unknown>,
    user: DataAccessUserContext,
  ) {
    const { access, actor, shared } = await this.forModel(id, user);
    const params = shared
      ? sharedAccessParameters(access, parameters)
      : parameters;
    const run = () =>
      this.executeSavedAccess({ accessCode: access.accessCode, params }, actor, access);
    return shared ? this.runSharedAccess(access, run) : run();
  }

  async withAnalysisSourceForModel<T>(
    id: string,
    parameters: Record<string, unknown>,
    user: DataAccessUserContext,
    run: (source: AnalysisSource) => Promise<T>,
  ): Promise<T> {
    const { access, actor, shared } = await this.forModel(id, user);
    const params = shared
      ? sharedAccessParameters(access, parameters)
      : parameters;
    const execute = () =>
      this.withSavedAnalysisSource(access, params, actor, run);
    return shared ? this.runSharedAccess(access, execute) : execute();
  }

  async findByDbCode(
    dbCode: string,
    user: DataAccessUserContext,
  ): Promise<DataAccess[]> {
    return this.accessRepo.find({
      where: this.isSuperAdmin(user)
        ? { dbCode }
        : { dbCode, ownerId: user.id },
      order: { sortOrder: 'ASC', createdAt: 'DESC' },
    });
  }

  async findBySource(params: {
    sourceType?: string;
    fileSourceId?: string;
    httpSourceId?: string;
    user: DataAccessUserContext;
  }): Promise<DataAccess[]> {
    const where: Record<string, any> = {};
    if (params.httpSourceId) {
      if (params.sourceType !== 'http')
        throw new BadRequestException('HTTP来源筛选必须指定HTTP类型');
      await this.httpSources.find(params.httpSourceId, params.user);
    }
    if (params.sourceType) {
      where.sourceType = params.sourceType;
    }
    if (params.fileSourceId) {
      where.fileSourceId = params.fileSourceId;
    }
    if (!this.isSuperAdmin(params.user)) {
      where.ownerId = params.user.id;
    }
    const list = await this.accessRepo.find({
      where,
      order: { sortOrder: 'ASC', createdAt: 'DESC' },
    });
    return params.httpSourceId
      ? list.filter((access) => access.httpConfig?.sourceId === params.httpSourceId)
      : list;
  }

  async batchExport(
    dto: BatchExportDataAccessDto,
    user: DataAccessUserContext,
  ) {
    const target = await this.resolveBatchTarget(dto, user);
    const accessList = await this.findAccessListByBatchTarget(target, user);
    const accessIds = dto.accessIds ? new Set(dto.accessIds) : undefined;
    const accessCodeSet = new Set((dto.accessCodes || []).filter(Boolean));
    const filteredList = accessList.filter((access) =>
      accessIds
        ? accessIds.has(access.id)
        : !accessCodeSet.size || accessCodeSet.has(access.accessCode),
    );

    return {
      schemaVersion: DATA_ACCESS_EXPORT_SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      source: target,
      dependencies:
        dto.includeDependencies === false
          ? undefined
          : await this.buildExportDependencies(target, user),
      items: filteredList.map((access) => this.sanitizeAccessForExport(access)),
    };
  }

  async batchImport(
    dto: BatchImportDataAccessDto,
    user: DataAccessUserContext,
  ) {
    const target = await this.resolveBatchTarget(dto, user);
    const items = Array.isArray(dto.items) ? dto.items : [];
    if (!items.length) {
      throw new BadRequestException('导入配置不能为空');
    }
    if (items.length > 1000) {
      throw new BadRequestException('单次最多导入 1000 个数据接入配置');
    }

    const normalizedItems = items.map((item) =>
      this.normalizeBatchImportItem(item, target),
    );
    const rows = await this.buildBatchImportRows(
      normalizedItems,
      target,
      !!dto.overwrite,
      user,
    );
    const summary = this.summarizeBatchImportRows(rows);

    if (dto.dryRun) {
      return { dryRun: true, target, summary, rows };
    }

    if (summary.invalid > 0) {
      throw new BadRequestException({
        message: '导入配置存在无效项，请先处理后再导入',
        target,
        summary,
        rows,
      });
    }

    const executableRows = rows.filter(
      (row) => row.action === 'create' || row.action === 'overwrite',
    );
    if (!executableRows.length) {
      return { dryRun: false, target, summary, rows };
    }

    await this.dataSource.transaction(async (manager) => {
      for (const row of executableRows) {
        const item = normalizedItems.find(
          (current) => current.accessCode === row.accessCode,
        );
        if (!item) continue;

        if (row.action === 'overwrite' && row.existingId) {
          const entity = await manager.findOne(DataAccess, {
            where: {
              id: row.existingId,
              ownerId: user.id,
              accessCode: row.accessCode,
            },
            lock: { mode: 'pessimistic_write' },
          });
          if (!entity || !this.matchesBatchTarget(entity, target)) {
            throw new ConflictException(
              `数据接入 ${row.accessCode} 的归属或来源已变化，请重新预检查`,
            );
          }
          Object.assign(entity, this.buildBatchUpdatePayload(item));
          await manager.save(DataAccess, entity);
          continue;
        }

        const { importSourceType, ...createItem } = item;
        const entity = manager.create(DataAccess, {
          ...createItem,
          ownerId: user.id,
          sourceType: target.sourceType,
          dbCode: target.sourceType === 'db' ? target.dbCode || '' : '',
          fileSourceId:
            target.sourceType === 'file'
              ? target.fileSourceId || undefined
              : undefined,
          status: item.status === 0 ? 0 : 1,
        });
        await manager.save(DataAccess, entity);
      }
    });

    return { dryRun: false, target, summary, rows };
  }

  async findById(id: string, user: DataAccessUserContext, manager?: EntityManager): Promise<DataAccess> {
    const entity = await (manager?.getRepository(DataAccess) ?? this.accessRepo).findOne({
      where: { id }, ...(manager ? { lock: { mode: 'pessimistic_write' as const } } : {}),
    });
    if (!entity) {
      throw new NotFoundException(`数据接入 ${id} 不存在`);
    }
    this.assertReadable(entity, user);
    return entity;
  }

  async findByAccessCode(
    accessCode: string,
    user: DataAccessUserContext,
  ): Promise<DataAccess> {
    const entity = this.isSuperAdmin(user)
      ? await this.accessRepo.findOne({
          where: [{ accessCode, ownerId: user.id }, { accessCode }],
          order: { ownerId: 'DESC', createdAt: 'DESC' },
        })
      : await this.accessRepo.findOne({
          where: { accessCode, ownerId: user.id },
        });
    if (!entity) {
      throw new NotFoundException(`数据接入 ${accessCode} 不存在`);
    }
    return entity;
  }

  async remove(id: string, user: DataAccessUserContext): Promise<void> {
    const entity = await this.findById(id, user);
    await this.accessRepo.remove(entity);
  }

  async outputCatalog(accessCode: string, user: DataAccessUserContext, accessId?: string) {
    const access = await this.findBlueprintAccess(accessCode, user, accessId);
    return blueprintOutputCatalog(access.blueprintData);
  }

  private async findBlueprintAccess(accessCode: string, user: DataAccessUserContext, accessId?: string) {
    const access = accessId
      ? await this.findById(accessId, user)
      : await this.findByAccessCode(accessCode, user);
    if (access.accessCode !== accessCode)
      throw new NotFoundException('数据接入不存在');
    return access;
  }

  async blueprintSample(
    accessCode: string,
    { accessId, params, interactive }: { accessId?: string; params?: Record<string, unknown>; interactive?: boolean },
    user: DataAccessUserContext,
  ) {
    const access = await this.findBlueprintAccess(accessCode, user, accessId);
    const mode = this.resolveAccessMode(access);
    const canReadOnOpen = this.resolveSourceType(access) === 'http'
      ? mode !== 'pipeline' && String(access.httpConfig?.method || 'GET').toUpperCase() === 'GET'
      : mode === 'table';
    if (!interactive && !canReadOnOpen) return { kind: 'manual' as const };

    const request: ExecuteDataAccessDto = { accessCode, accessId, params, blueprintOutput: { kind: 'field', path: [] } };
    const result = accessId ? await this.execute(request, user, access) : await this.executeSavedAccess(request, user, access);
    return { kind: 'ready' as const, value: result.data };
  }

  private async resolveBatchTarget(
    dto: Partial<BatchExportDataAccessDto & BatchImportDataAccessDto>,
    user: DataAccessUserContext,
  ): Promise<DataAccessBatchTarget> {
    const sourceType = this.normalizeSourceType(dto.sourceType);

    if (sourceType === 'http') {
      if (dto.httpSourceId) {
        const source = await this.httpSources.find(dto.httpSourceId, user);
        return { sourceType, httpSourceId: source.id, label: `HTTP来源 ${source.sourceName}` };
      }
      return { sourceType: 'http', label: 'HTTP 后端代理' };
    }

    if (sourceType === 'file') {
      if (!dto.fileSourceId) {
        throw new BadRequestException('目标文件数据源不能为空');
      }
      const source = await this.fileSourceService.findById(
        dto.fileSourceId,
        user,
      );
      return {
        sourceType: 'file',
        fileSourceId: source.id,
        label: `文件源 ${source.sourceName}`,
      };
    }

    if (!dto.dbCode) {
      throw new BadRequestException('目标数据库编码不能为空');
    }
    const db = await this.dbSourceService.findByDbCode(dto.dbCode, user);
    return {
      sourceType: 'db',
      dbCode: db.dbCode,
      label: `数据库 ${db.dbName}`,
    };
  }

  private normalizeSourceType(
    value?: string,
  ): DataAccessBatchTarget['sourceType'] {
    return value === 'file' || value === 'http' ? value : 'db';
  }

  private async findAccessListByBatchTarget(
    target: DataAccessBatchTarget,
    user: DataAccessUserContext,
  ): Promise<DataAccess[]> {
    if (target.sourceType === 'http') {
      return this.findBySource({ sourceType: 'http', httpSourceId: target.httpSourceId, user });
    }
    if (target.sourceType === 'file') {
      return this.findBySource({
        sourceType: 'file',
        fileSourceId: target.fileSourceId,
        user,
      });
    }
    return this.findByDbCode(target.dbCode || '', user);
  }

  private async buildExportDependencies(
    target: DataAccessBatchTarget,
    user: DataAccessUserContext,
  ) {
    if (target.sourceType === 'http') return undefined;
    if (target.sourceType === 'file' && target.fileSourceId) {
      const source = await this.fileSourceService.findById(
        target.fileSourceId,
        user,
      );
      return { fileSources: [this.sanitizeFileSourceForExport(source)] };
    }
    if (target.sourceType === 'db' && target.dbCode) {
      const db = await this.dbSourceService.findByDbCode(target.dbCode, user);
      return { dbSources: [this.sanitizeDbSourceForExport(db)] };
    }
    return undefined;
  }

  private sanitizeAccessForExport(access: DataAccess) {
    const { id, ownerId, categoryId, createdAt, updatedAt, ...exportItem } = access as any;
    return exportItem;
  }

  private sanitizeDbSourceForExport(db: any) {
    const { ownerId, password, createdAt, updatedAt, ...exportItem } = db;
    return exportItem;
  }

  private sanitizeFileSourceForExport(source: any) {
    const { ownerId, filePath, createdAt, updatedAt, ...exportItem } = source;
    return exportItem;
  }

  private normalizeBatchImportItem(
    raw: Record<string, any>,
    target: DataAccessBatchTarget,
  ) {
    return {
      accessCode: String(raw?.accessCode || '').trim(),
      accessName: String(raw?.accessName || raw?.accessCode || '').trim(),
      sourceType: target.sourceType,
      dbCode: target.sourceType === 'db' ? target.dbCode || '' : '',
      fileSourceId:
        target.sourceType === 'file'
          ? target.fileSourceId || undefined
          : undefined,
      physicalTableName: raw?.physicalTableName || undefined,
      httpConfig:
        target.sourceType === 'http'
          ? target.httpSourceId
            ? { ...raw?.httpConfig, sourceId: target.httpSourceId }
            : raw?.httpConfig || undefined
          : undefined,
      mode: this.normalizeAccessModeValue(raw?.mode),
      tableName: raw?.tableName || '',
      sqlText: raw?.sqlText || '',
      inputParams: Array.isArray(raw?.inputParams) ? raw.inputParams : [],
      outputFields: Array.isArray(raw?.outputFields) ? raw.outputFields : [],
      resultType: raw?.resultType === 'object' ? 'object' : 'list',
      remark: raw?.remark || '',
      status: Number(raw?.status) === 0 ? 0 : 1,
      sortOrder: Number.isFinite(Number(raw?.sortOrder))
        ? Number(raw.sortOrder)
        : 0,
      blueprintData:
        raw?.blueprintData && typeof raw.blueprintData === 'object'
          ? raw.blueprintData
          : {},
      importSourceType: raw?.sourceType,
    };
  }

  private normalizeAccessModeValue(value: unknown) {
    return value === 'sql' || value === 'pipeline' ? value : 'table';
  }

  private matchesBatchTarget(access: DataAccess, target: DataAccessBatchTarget) {
    if (access.sourceType !== target.sourceType) return false;
    if (target.sourceType === 'db') return access.dbCode === target.dbCode;
    if (target.sourceType === 'file') return access.fileSourceId === target.fileSourceId;
    return !target.httpSourceId || access.httpConfig?.sourceId === target.httpSourceId;
  }

  private async buildBatchImportRows(
    items: ReturnType<DataAccessService['normalizeBatchImportItem']>[],
    target: DataAccessBatchTarget,
    overwrite: boolean,
    user: DataAccessUserContext,
  ): Promise<DataAccessBatchImportRow[]> {
    const existingMap = await this.findBatchExistingAccessMap(
      items.map((item) => item.accessCode).filter(Boolean),
      user,
    );
    const seenCodes = new Set<string>();
    const rows: DataAccessBatchImportRow[] = [];

    for (const item of items) {
      const existing = existingMap.get(item.accessCode);
      if (!item.accessCode || !item.accessName) {
        rows.push({
          accessCode: item.accessCode,
          accessName: item.accessName,
          action: 'invalid',
          reason: '缺少编码或名称',
          existingId: existing?.id,
        });
        continue;
      }
      if (seenCodes.has(item.accessCode)) {
        rows.push({
          accessCode: item.accessCode,
          accessName: item.accessName,
          action: 'invalid',
          reason: '导入文件内存在重复编码',
          existingId: existing?.id,
        });
        continue;
      }
      seenCodes.add(item.accessCode);

      if (
        item.importSourceType &&
        item.importSourceType !== target.sourceType
      ) {
        rows.push({
          accessCode: item.accessCode,
          accessName: item.accessName,
          action: 'invalid',
          reason: `来源类型不匹配：${item.importSourceType}`,
          existingId: existing?.id,
        });
        continue;
      }

      if (existing && !this.matchesBatchTarget(existing, target)) {
        rows.push({
          accessCode: item.accessCode,
          accessName: item.accessName,
          action: 'invalid',
          reason: '同编码接入属于其它来源，请使用新编码或先在编辑器调整来源',
          existingId: existing.id,
        });
        continue;
      }

      try {
        await this.validateSourceConfig({ ...existing, ...item }, user);
      } catch (error) {
        rows.push({
          accessCode: item.accessCode,
          accessName: item.accessName,
          action: 'invalid',
          reason: error instanceof Error ? error.message : '来源配置无效',
          existingId: existing?.id,
        });
        continue;
      }

      if (existing) {
        rows.push({
          accessCode: item.accessCode,
          accessName: item.accessName,
          action: overwrite ? 'overwrite' : 'skip',
          reason: overwrite ? '同编码接入将被覆盖' : '同编码接入已存在',
          existingId: existing.id,
        });
        continue;
      }

      rows.push({
        accessCode: item.accessCode,
        accessName: item.accessName,
        action: 'create',
        reason: '新增接入',
      });
    }

    return rows;
  }

  private async findBatchExistingAccessMap(
    accessCodes: string[],
    user: DataAccessUserContext,
  ) {
    const uniqueCodes = Array.from(new Set(accessCodes));
    if (!uniqueCodes.length) return new Map<string, DataAccess>();

    const list = await this.accessRepo.find({
      where: {
        ownerId: user.id,
        accessCode: In(uniqueCodes),
      },
    });
    return new Map(list.map((item) => [item.accessCode, item]));
  }

  private summarizeBatchImportRows(rows: DataAccessBatchImportRow[]) {
    return rows.reduce(
      (summary, row) => {
        summary[row.action] += 1;
        return summary;
      },
      { create: 0, overwrite: 0, skip: 0, invalid: 0 },
    );
  }

  private buildBatchUpdatePayload(
    item: ReturnType<DataAccessService['normalizeBatchImportItem']>,
  ) {
    const { accessCode, importSourceType, ...payload } = item;
    return payload;
  }

  private async findReadableFolderById(
    folderId: string,
    user: DataAccessUserContext,
  ) {
    const where = this.isSuperAdmin(user)
      ? { id: folderId }
      : [
          { id: folderId, ownerId: user.id },
          { id: folderId, ownerId: IsNull() },
        ];
    const folder = await this.groupRepo.findOne({ where });
    if (!folder) {
      throw new NotFoundException(`数据接入文件夹 ${folderId} 不存在`);
    }
    return folder;
  }

  private assertFolderMatchesAccess(
    folder: DataAccessGroup,
    access: Partial<CreateDataAccessDto & UpdateDataAccessDto>,
  ) {
    const accessSourceType = this.resolveSourceType(access);
    if (folder.sourceType !== accessSourceType) {
      throw new BadRequestException('文件夹与数据接入来源类型不一致');
    }
    if (accessSourceType === 'db' && folder.dbCode !== access.dbCode) {
      throw new BadRequestException('文件夹不属于当前数据库来源');
    }
    if (
      accessSourceType === 'file' &&
      folder.fileSourceId !== access.fileSourceId
    ) {
      throw new BadRequestException('文件夹不属于当前文件来源');
    }
    if (
      accessSourceType === 'http' && folder.httpSourceId &&
      folder.httpSourceId !== access.httpConfig?.sourceId
    ) {
      throw new BadRequestException('文件夹不属于当前HTTP来源');
    }
  }

  private shouldValidateSourceConfig(dto: UpdateDataAccessDto) {
    const sourceConfigKeys: Array<keyof UpdateDataAccessDto> = [
      'folderId',
      'dbCode',
      'sourceType',
      'fileSourceId',
      'physicalTableName',
      'httpConfig',
      'mode',
      'tableName',
      'sqlText',
      'inputParams',
      'outputFields',
      'resultType',
      'blueprintData',
    ];
    return sourceConfigKeys.some((key) => dto[key] !== undefined);
  }

  private removeUndefinedFields<T extends Record<string, any>>(
    value: T,
  ): Partial<T> {
    return Object.fromEntries(
      Object.entries(value).filter(([, item]) => item !== undefined),
    ) as Partial<T>;
  }

  private async validateSourceConfig(
    dto: Partial<CreateDataAccessDto & UpdateDataAccessDto>,
    user: DataAccessUserContext,
    validateOutput = true,
  ) {
    if (validateOutput && dto.blueprintData?.resultBlueprintPrograms !== undefined)
      validateDataBlueprints(dto.blueprintData.resultBlueprintPrograms);
    if (dto.folderId) {
      const folder = await this.findReadableFolderById(dto.folderId, user);
      this.assertFolderMatchesAccess(folder, dto);
    }
    if (dto.sourceType === 'http' && dto.httpConfig?.sourceId)
      await this.httpSources.find(dto.httpConfig.sourceId, user);
    if (this.isPipelineAccessConfig(dto)) {
      await this.validatePipelineConfig(
        dto.blueprintData?.pipeline as PipelineConfig | undefined,
        user,
      );
      return;
    }

    const sourceType = dto.sourceType || 'db';
    if (sourceType === 'http') {
      const config = dto.httpConfig as HttpConfig | undefined;
      if (!config?.method || !config?.url) {
        throw new BadRequestException('HTTP 数据源请求方法和地址不能为空');
      }
      this.normalizeHttpConfig(config);
      assertSafeHttpTemplateStructure(config, dto.inputParams);
      await this.assertCanUseHttpTemplateEnvironment(
        { httpConfig: config, inputParams: dto.inputParams },
        user,
      );
      return;
    }

    if (sourceType === 'file') {
      if (!dto.fileSourceId) {
        throw new BadRequestException('文件数据源不能为空');
      }
      await this.fileSourceService.findById(dto.fileSourceId, user);
      if (dto.physicalTableName) {
        const table = await this.fileSourceService.findTableByPhysicalName(
          dto.physicalTableName,
          user,
        );
        if (table.sourceId !== dto.fileSourceId) {
          throw new BadRequestException('文件数据表不属于当前文件数据源');
        }
      }
      return;
    }

    if (!dto.dbCode) {
      throw new BadRequestException('数据库编码不能为空');
    }
    await this.dbSourceService.findByDbCode(dto.dbCode, user);
  }

  async withAnalysisSource<T>(
    accessCode: string,
    params: Record<string, any>,
    user: DataAccessUserContext,
    run: (source: AnalysisSource) => Promise<T>,
    accessId?: string,
  ): Promise<T> {
    const access = accessId
      ? await this.accessRepo.findOneBy({ id: accessId, accessCode, ownerId: user.id })
      : await this.findByAccessCode(accessCode, user);
    if (!access) throw new NotFoundException('固定分析数据接入不存在或不可用');
    return this.withSavedAnalysisSource(access, params, user, run);
  }

  private async withSavedAnalysisSource<T>(
    access: DataAccess,
    params: Record<string, any>,
    user: DataAccessUserContext,
    run: (source: AnalysisSource) => Promise<T>,
  ): Promise<T> {
    params = Object.assign(Object.create(null), params);
    if (access.status !== 1) throw new BadRequestException('该数据接入已禁用');
    const sourceType = this.resolveSourceType(access);
    const mode = this.resolveAccessMode(access);
    if (mode === 'pipeline' || sourceType === 'http')
      throw new BadRequestException(
        '完整分析当前支持数据库表／只读 SQL 和文件表，不能把 HTTP 分页或管道片段当作全量',
      );
    if (mode === 'sql' && sourceType === 'file')
      throw new BadRequestException('文件数据源暂不支持 SQL 模式');
    for (const parameter of access.inputParams || []) {
      if (!parameter.required || ['page', 'pageSize'].includes(parameter.name))
        continue;
      const raw = params[parameter.name],
        value =
          raw !== undefined && raw !== null && raw !== ''
            ? raw
            : parameter.defaultValue;
      if (
        value === undefined ||
        value === null ||
        value === '' ||
        (Array.isArray(value) && !value.length)
      )
        throw new BadRequestException(
          `分析来源必填参数「${parameter.name}」尚未提供`,
        );
      params[parameter.name] = value;
    }
    const table = this.resolveQueryTableName(access);
    const project = (columns: AnalysisSource['columns']) => {
      const selected = access.outputFields?.length
        ? access.outputFields.map((field) => {
            if (
              typeof field.name !== 'string' ||
              (field.alias != null && typeof field.alias !== 'string')
            )
              throw new BadRequestException('接入输出字段名称／别名无效');
            const original = columns.find(
              (column) => column.name === field.name,
            );
            if (!original)
              throw new BadRequestException('接入输出字段不在真实表结构中');
            return {
              ...original,
              name: field.alias || original.name,
              comment: field.description || original.comment,
            };
          })
        : columns;
      if (
        new Set(selected.map((column) => column.name)).size !== selected.length
      )
        throw new BadRequestException('接入输出字段别名重复');
      return selected;
    };
    if (sourceType === 'file') {
      if (!access.fileSourceId)
        throw new BadRequestException('文件数据源未配置');
      const columns = project(
        await this.fileSourceService.getTableColumns(table, user, {
          enabledOnly: true,
          sourceId: access.fileSourceId,
        }),
      );
      const adapter = getDatabaseAdapter('mysql'),
        base = this.buildTableQuery(access, params, adapter, false);
      return withFileAnalysisQuery(this.dataSource, (query) =>
        run({
          sql: base.sql,
          params: base.params,
          columns,
          adapter,
          query,
          dateZone: 'UTC',
        }),
      );
    }
    if (!access.dbCode) throw new BadRequestException('数据库源未配置');
    const db = await this.dbSourceService.findByDbCodeForOwner(
        access.dbCode,
        access.ownerId,
      ),
      adapter = getDatabaseAdapter(db.dbType);
    if (db.status !== 1) throw new BadRequestException('数据库源已禁用');
    const managed = mode === 'sql' && Boolean(access.blueprintData?.cliQueryAuthority);
    if (managed && !isManagedQueryAccess(access)) {
      throw new BadRequestException('受管接入配置已变化，请重新申请审批');
    }
    const base =
      mode === 'sql'
        ? managed
          ? compileManagedAccessSql(access.sqlText, managedQueryParameters(access, params), adapter)
          : compileAnalysisSql(access.sqlText || '', params, adapter)
        : this.buildTableQuery(access, params, adapter, false);
    const connection = await adapter.connect(db, { analysis: true });
    try {
      let columns: AnalysisSource['columns'];
      let sql = base.sql;
      if (mode === 'sql') {
        if (!connection.describeQuery)
          throw new BadRequestException('当前数据库连接未支持 SQL 输出元数据');
        let raw: AnalysisSource['columns'];
        const quote = (name: string) => analysisIdentifier(adapter.type, name);
        try {
          raw = await connection.describeQuery(
            `SELECT * FROM (${base.sql}\n) ${quote('__bi_sql_shape')} WHERE 1 = 0`,
            base.params,
          );
        } catch (error) {
          throw new BadRequestException(
            '无法读取已保存 SQL 的输出结构，请检查参数、字段别名和当前数据库的子查询支持',
            { cause: error },
          );
        }
        if (
          !raw.length ||
          new Set(raw.map((column) => column.name)).size !== raw.length
        )
          throw new BadRequestException(
            'SQL 必须返回可识别且名称唯一的字段，请为同名字段显式设置别名',
          );
        columns = project(raw);
        const projection = access.outputFields?.length
          ? access.outputFields
              .map(
                (field) =>
                  `${quote(field.name)}${field.alias ? ` AS ${quote(field.alias)}` : ''}`,
              )
              .join(', ')
          : '*';
        sql = `SELECT ${projection} FROM (${base.sql}\n) ${quote('__bi_saved_sql')}`;
      } else columns = project(await adapter.getTableColumns(db, table));
      return await run({
        sql,
        params: base.params,
        columns,
        adapter,
        query: (sql, values) => connection.query(sql, values),
        dateZone: ['mysql', 'gbase', 'mssql'].includes(adapter.type)
          ? 'UTC'
          : Intl.DateTimeFormat().resolvedOptions().timeZone,
      });
    } finally {
      await connection.close();
    }
  }

  async execute(
    dto: ExecuteDataAccessDto,
    user: DataAccessUserContext,
    fixedSnapshot?: DataAccess,
  ): Promise<{
    data: any;
    rawData?: any;
    previewResponse?: unknown;
    total?: number;
    complete?: boolean;
    completeLimit?: number;
    blueprintOutputApplied?: true;
    debug?: DataAccessExecuteDebug;
  }> {
    const readComplete = dto.completeResult === true;
    if (dto.accessId) {
      const access = fixedSnapshot ?? await this.accessRepo.findOneBy({
        id: dto.accessId, accessCode: dto.accessCode, ownerId: user.id, status: 1,
      });
      if (!access || access.id !== dto.accessId || access.accessCode !== dto.accessCode ||
          access.ownerId !== user.id || access.status !== 1 || !supportsFixedDataAccess(access)) {
        throw new NotFoundException('固定数据接入不存在或不可用');
      }
      if (dto.previewConfig) throw new BadRequestException('固定数据接入不允许覆盖配置');
      if (missingFixedDataAccessParameter(access, dto.params ?? {})) {
        throw new BadRequestException('缺少固定数据接入所需参数');
      }
      const countedTable = supportsCompleteFixedTable(access);
      if (readComplete && !countedTable) {
        throw new BadRequestException('完整结果查询仅支持固定表列表接入');
      }
      try {
        const result = await this.executeSavedAccess(dto, user, access);
        const limit = FIXED_TABLE_COMPLETE_RESULT_LIMIT;
        const rowCount = Array.isArray(result.rawData) ? result.rawData.length : 0;
        if (readComplete && (rowCount > limit || (Array.isArray(result.data) && result.data.length > limit))) {
          return { data: [], complete: false, completeLimit: limit };
        }
        return { data: result.data, total: result.total, blueprintOutputApplied: result.blueprintOutputApplied,
          ...(countedTable ? { complete: rowCount === result.total } : {}),
          ...(readComplete ? { completeLimit: limit } : {}) };
      } catch {
        throw new BadRequestException('固定数据接入执行失败');
      }
    }
    if (readComplete) throw new BadRequestException('完整结果查询需要固定表接入 ID');
    if (dto.previewConfig) {
      await this.assertUserPermission(user, 'datamanagement:manage');
    }
    const persistedAccess = await this.findByAccessCode(dto.accessCode, user);
    return this.executeSavedAccess(dto, user, persistedAccess);
  }

  private async executeSavedAccess(
    dto: ExecuteDataAccessDto,
    user: DataAccessUserContext,
    persistedAccess: DataAccess,
    readOnlyShared = false,
    preparingResult = false,
    previewBlueprintInput = false,
  ): Promise<{
    data: any;
    rawData?: any;
    previewResponse?: unknown;
    total?: number;
    blueprintOutputApplied?: true;
    debug?: DataAccessExecuteDebug;
  }> {
    const access = this.createPreviewAccess(persistedAccess, dto.previewConfig);
    const projection = previewBlueprintInput ? undefined : resolveBlueprintOutput(access.blueprintData, dto.blueprintOutput);
    const output = (data: unknown) => projection ? { data: projection(data), blueprintOutputApplied: true as const } : { data };
    if (dto.previewConfig) {
      await this.validateSourceConfig(access, user, !previewBlueprintInput);
    }
    if (access.status !== 1) {
      throw new BadRequestException(`数据接入 ${dto.accessCode} 已禁用`);
    }

    if (!dto.previewConfig && this.resolveAccessMode(access) === 'pipeline') {
      const snapshot = await this.datasets.read(access.id);
      if (snapshot) {
        const result = this.datasetResult(access, this.datasets.output(snapshot));
        return { ...result, ...output(result.data) };
      }
    }

    if (!dto.previewConfig && access.blueprintData?.cliQueryAuthority) {
      if (!isManagedQueryAccess(access) || !supportsFixedDataAccess(access)) {
        throw new BadRequestException('受管接入配置已变化，请重新申请审批');
      }
      const result = await this.executeManagedAccess(access, dto.params ?? {}, user);
      return { ...result, ...output(result.data) };
    }
    let connection: DatabaseConnection | null = null;
    const startedAt = Date.now();
    const executedAt = new Date().toISOString();
    const readComplete = dto.completeResult === true;
    const suppliedParams = this.normalizeObject(dto.params);
    // 超出上限时多取一条用于判断完整性，避免计数和取数分两次查询。
    const requestedParams = readComplete
      ? { ...suppliedParams, page: 1, pageSize: FIXED_TABLE_COMPLETE_RESULT_LIMIT + 1 }
      : suppliedParams;
    let sql = '';
    let queryParams: any[] = [];
    let countSql = '';
    let countParams: any[] = [];
    let resolvedParams: Record<string, any> = {};
    let httpDebug: HttpExecutionDebug | undefined;
    let total = 0;

    try {
      const sourceType = this.resolveSourceType(access);
      const accessMode = this.resolveAccessMode(access);
      let normalizedRows: Record<string, any>[] = [];
      let previewResponse: unknown;

      if (accessMode === 'pipeline') {
        const result = await this.executePipelineAccess(
          access,
          requestedParams,
          user,
          { refreshing: preparingResult },
        );
        normalizedRows = this.applyOutputFieldsToRows(access, result.rows);
        resolvedParams = result.resolvedParams;
        total = normalizedRows.length;
        sql = result.executedSql;
      } else if (sourceType === 'http') {
        const result = await this.executeHttpAccess(
          access,
          requestedParams,
          user,
          !!dto.previewConfig,
        );
        normalizedRows = this.applyOutputFieldsToRows(access, result.rows);
        resolvedParams = result.resolvedParams;
        httpDebug = result.debug;
        previewResponse = result.previewResponse;
        total = normalizedRows.length;
      } else if (sourceType === 'file') {
        if (accessMode === 'sql') {
          throw new BadRequestException('文件数据源暂不支持 SQL 模式');
        }
        if (!this.resolveQueryTableName(access)) {
          throw new BadRequestException('文件数据源未配置目标表');
        }
        const result = this.buildTableQuery(access, requestedParams);
        sql = result.sql;
        queryParams = result.params;
        countSql = result.countSql;
        countParams = result.countParams;
        resolvedParams = result.resolvedParams;

        if (!readComplete) {
          const countRows = await this.dataSource.query(result.countSql, result.countParams);
          total = this.readCountTotal(countRows);
        }
        const rows = await this.dataSource.query(sql, queryParams);
        normalizedRows = Array.isArray(rows)
          ? (rows as Record<string, any>[])
          : [rows as Record<string, any>];
      } else {
        const dbSource = await this.dbSourceService.findByDbCodeForOwner(
          access.dbCode,
          access.ownerId,
        );
        const adapter = getDatabaseAdapter(dbSource.dbType);
        const sharedSql =
          readOnlyShared && accessMode === 'sql'
            ? compileAnalysisSql(access.sqlText || '', requestedParams, adapter, {
                allowPaginationParameters: true,
              })
            : null;
        connection = await adapter.connect(dbSource);

        if (accessMode === 'sql') {
          if (!access.sqlText) {
            throw new BadRequestException('SQL 模式下未配置 SQL 语句');
          }
          const result = sharedSql || this.buildSqlQuery(
            access.sqlText,
            requestedParams,
            adapter,
          );
          sql = result.sql;
          queryParams = result.params;
          resolvedParams = requestedParams;
        } else {
          if (!access.tableName) {
            throw new BadRequestException('Table 模式下未配置目标表');
          }
          const result = this.buildTableQuery(access, requestedParams, adapter);
          sql = result.sql;
          queryParams = result.params;
          countSql = result.countSql;
          countParams = result.countParams;
          resolvedParams = result.resolvedParams;

          if (!readComplete) {
            const countRows = await connection.query(result.countSql, result.countParams);
            total = this.readCountTotal(countRows);
          }
        }

        const rows = await connection.query(sql, queryParams);
        normalizedRows = Array.isArray(rows)
          ? (rows as Record<string, any>[])
          : [rows as Record<string, any>];
        if (readOnlyShared && accessMode === 'sql')
          normalizedRows = this.applyOutputFieldsToRows(access, normalizedRows);
      }

      const transformedData = this.transformOutputStructure(
        access,
        normalizedRows,
      );
      const fallbackTotal = normalizedRows.length;
      const finalTotal = total || fallbackTotal;
      const debug = this.buildDebugInfo({
        access,
        dto,
        executedAt,
        executionTimeMs: Date.now() - startedAt,
        rowCount: normalizedRows.length,
        total: finalTotal,
        requestedParams,
        resolvedParams,
        executedSql: sql,
        executedParams: queryParams,
        countSql,
        countParams,
        httpDebug,
      });
      const responsePreview =
        dto.previewConfig &&
        sourceType === 'http' &&
        accessMode !== 'pipeline'
          ? { previewResponse }
          : {};

      return {
        ...output(transformedData),
        rawData: normalizedRows,
        ...responsePreview,
        total: finalTotal,
        debug,
      };
    } catch (error) {
      httpDebug =
        ((error as any)?.httpDebug as HttpExecutionDebug | undefined) ||
        httpDebug;
      if (
        error instanceof BadRequestException ||
        error instanceof NotFoundException
      ) {
        (error as any).debug = this.buildDebugInfo({
          access,
          dto,
          executedAt,
          executionTimeMs: Date.now() - startedAt,
          rowCount: 0,
          total: 0,
          requestedParams,
          resolvedParams,
          executedSql: sql,
          executedParams: queryParams,
          countSql,
          countParams,
          httpDebug,
          errorMessage: this.pickExceptionMessage(error),
        });
        throw error;
      }

      const errorMessage = `执行查询失败: ${(error as Error).message || String(error)}`;
      const wrappedError = new BadRequestException(errorMessage);
      (wrappedError as any).debug = this.buildDebugInfo({
        access,
        dto,
        executedAt,
        executionTimeMs: Date.now() - startedAt,
        rowCount: 0,
        total: 0,
        requestedParams,
        resolvedParams,
        executedSql: sql,
        executedParams: queryParams,
        countSql,
        countParams,
        httpDebug,
        errorMessage,
      });
      throw wrappedError;
    } finally {
      if (connection) {
        await connection.close().catch(() => {});
      }
    }
  }

  private createPreviewAccess(
    access: DataAccess,
    previewConfig?: Record<string, any>,
  ): DataAccess {
    if (!previewConfig || typeof previewConfig !== 'object') {
      return access;
    }

    const previewMode =
      previewConfig.mode ??
      (this.isPipelineAccessConfig(previewConfig) ? 'pipeline' : access.mode);
    return Object.assign(new DataAccess(), access, {
      dbCode: previewConfig.dbCode ?? access.dbCode,
      sourceType: previewConfig.sourceType ?? access.sourceType,
      fileSourceId: previewConfig.fileSourceId ?? access.fileSourceId,
      physicalTableName:
        previewConfig.physicalTableName ?? access.physicalTableName,
      mode: previewMode,
      tableName: previewConfig.tableName ?? access.tableName,
      sqlText: previewConfig.sqlText ?? access.sqlText,
      httpConfig: previewConfig.httpConfig ?? access.httpConfig,
      inputParams: previewConfig.inputParams ?? access.inputParams,
      outputFields: previewConfig.outputFields ?? access.outputFields,
      resultType: previewConfig.resultType ?? access.resultType,
      remark: previewConfig.remark ?? access.remark,
      blueprintData: previewConfig.blueprintData ?? access.blueprintData,
    });
  }

  private isPipelineAccessConfig(input?: {
    mode?: string;
    blueprintData?: Record<string, any> | null;
  }) {
    return (
      input?.mode === 'pipeline' ||
      !!input?.blueprintData?.pipeline ||
      input?.blueprintData?.pipelineDesigner?.enabled === true
    );
  }

  async refreshDataset(
    id: string,
    primaryKey: string,
    params: Record<string, unknown>,
    user: DataAccessUserContext,
  ) {
    const access = await this.findById(id, user);
    if (access.status !== 1 || this.resolveAccessMode(access) !== 'pipeline') {
      throw new BadRequestException('请启用数据接入并保存管道后刷新结果');
    }
    return this.datasets.refresh(access, primaryKey, async () => {
      const result = await this.executePipelineAccess(access, params, user, { refreshing: true });
      return this.applyOutputFieldsToRows(access, result.rows);
    });
  }

  async runAccessDraft(
    dto: {
      accessId?: string;
      configuration: Record<string, unknown>;
      params?: Record<string, unknown>;
    },
    user: DataAccessUserContext,
  ) {
    const persisted = dto.accessId
      ? await this.findById(dto.accessId, user)
      : Object.assign(new DataAccess(), { ownerId: user.id, status: 1, resultType: 'list' });
    const access = this.createPreviewAccess(persisted, dto.configuration);
    const pipeline = this.resolveAccessMode(access) === 'pipeline';
    const snapshot = pipeline && persisted.id ? await this.datasets.read(persisted.id) : null;
    const result = await this.executeSavedAccess({
      accessCode: persisted.accessCode || '草稿',
      params: dto.params,
      previewConfig: dto.configuration,
    }, user, persisted, false, pipeline, true);
    if (!pipeline) return { result };
    try {
      const prepared = this.datasets.prepareRun(access, user.id, snapshot, result.rawData);
      return {
        prepared,
        result: { ...result, ...this.datasetResult(access, prepared.rows) },
      };
    } catch (error) {
      if (!(error instanceof BadRequestException)) throw error;
      return { result, editingError: error.message };
    }
  }

  datasetResult(access: DataAccess, rows: DatasetRow[]) {
    const data = access.resultType === 'object' && !this.shouldUseStructuredResult(access)
      ? rows[0] || null : this.transformOutputStructure(access, rows);
    return { data, rawData: rows, total: rows.length };
  }

  async previewDatasetNode(
    dto: {
      accessId?: string;
      nodeId: string;
      configuration: Record<string, unknown>;
      params?: Record<string, unknown>;
    },
    user: DataAccessUserContext,
  ) {
    const saved = dto.accessId
      ? await this.findById(dto.accessId, user)
      : Object.assign(new DataAccess(), { ownerId: user.id });
    const access = this.createPreviewAccess(saved, dto.configuration);
    const observation: PipelineObservation = { nodeId: dto.nodeId };
    const result = await this.executePipelineAccess(access, dto.params || {}, user, { observation });
    return {
      rows: result.rows.slice(0, 50),
      total: result.rows.length,
      sample: observation.sample,
      inputs: observation.inputs || [],
      join: observation.join,
    };
  }

  private pipelineInputs(node: PipelineNode): string[] {
    if (node.type === 'source') return [];
    if (node.type === 'join') {
      const join = node as PipelineJoinNode;
      return [String(join.left || ''), String(join.right || '')];
    }
    if (node.type === 'union') return (node as PipelineUnionNode).inputs || [];
    return [String((node as PipelineFilterNode).input || '')];
  }

  private async validatePipelineConfig(
    config: PipelineConfig | undefined,
    user: DataAccessUserContext,
  ) {
    const pipeline = this.normalizePipelineConfig(config);
    const ids = new Set<string>();

    for (const node of pipeline.nodes || []) {
      const id = String(node.id || '').trim();
      if (!id) {
        throw new BadRequestException('Pipeline 节点缺少 id');
      }
      if (ids.has(id)) {
        throw new BadRequestException(`Pipeline 节点 id 重复: ${id}`);
      }
      const previousIds = new Set(ids);

      switch (node.type) {
        case 'source':
          await this.validatePipelineSourceNode(
            node as PipelineSourceNode,
            user,
          );
          break;
        case 'join': {
          this.assertPipelineNodeExists(
            previousIds,
            (node as PipelineJoinNode).left,
            'Join 左输入',
          );
          this.assertPipelineNodeExists(
            previousIds,
            (node as PipelineJoinNode).right,
            'Join 右输入',
          );
          const conditions = (node as PipelineJoinNode).conditions || [];
          if (!conditions.length || conditions.some(condition => !condition.leftField?.trim() || !condition.rightField?.trim())) {
            throw new BadRequestException('请为关联的两侧选择匹配字段');
          }
          break;
        }
        case 'union':
          ((node as PipelineUnionNode).inputs || []).forEach((input) =>
            this.assertPipelineNodeExists(previousIds, input, 'Union 输入'),
          );
          break;
        case 'filter':
        case 'map':
        case 'sortLimit':
        case 'aggregate':
          this.assertPipelineNodeExists(
            previousIds,
            (
              node as
                | PipelineFilterNode
                | PipelineMapNode
                | PipelineSortLimitNode
                | PipelineAggregateNode
            ).input,
            `${node.type} 输入`,
          );
          break;
        default:
          throw new BadRequestException(
            `不支持的 Pipeline 节点类型: ${(node as PipelineBaseNode).type}`,
          );
      }

      ids.add(id);
    }

    if (pipeline.outputNode) {
      this.assertPipelineNodeExists(
        ids,
        pipeline.outputNode,
        'Pipeline 输出节点',
      );
    }
  }

  private normalizePipelineConfig(
    config?: PipelineConfig,
  ): Required<Pick<PipelineConfig, 'version' | 'rowLimit' | 'nodes'>> &
    PipelineConfig {
    if (!config || typeof config !== 'object') {
      throw new BadRequestException('Pipeline 配置不能为空');
    }
    if (!Array.isArray(config.nodes) || config.nodes.length === 0) {
      throw new BadRequestException('Pipeline 至少需要一个节点');
    }

    return {
      ...config,
      version: Number(config.version || 1),
      rowLimit: this.normalizePipelineLimit(config.rowLimit),
      nodes: config.nodes,
    };
  }

  private async validatePipelineSourceNode(
    node: PipelineSourceNode,
    user: DataAccessUserContext,
  ) {
    const sourceType = node.sourceType || 'db';
    if (sourceType === 'webhook') {
      if (!/^[a-zA-Z0-9_-]{1,100}$/.test(node.id || '')) {
        throw new BadRequestException('Webhook 来源标识无效');
      }
      const path = node.webhookConfig?.responsePath;
      if (path !== undefined && (typeof path !== 'string' || path.length > 500)) {
        throw new BadRequestException('Webhook 数据路径无效');
      }
      if (node.webhookConfig?.primaryKey) primaryField(node.webhookConfig.primaryKey);
      return;
    }
    if (sourceType === 'http') {
      this.normalizeHttpConfig(node.httpConfig as HttpConfig);
      if (node.httpConfig?.sourceId)
        await this.httpSources.find(node.httpConfig.sourceId, user);
      assertSafeHttpTemplateStructure(node.httpConfig, node.inputParams);
      await this.assertCanUseHttpTemplateEnvironment(
        { httpConfig: node.httpConfig, inputParams: node.inputParams },
        user,
      );
      return;
    }

    if (sourceType === 'file') {
      if (!node.fileSourceId) {
        throw new BadRequestException(
          `Pipeline 源 ${node.id} 未选择文件数据源`,
        );
      }
      if (!node.tableName && !node.physicalTableName) {
        throw new BadRequestException(`Pipeline 源 ${node.id} 未选择文件表`);
      }
      await this.fileSourceService.findById(node.fileSourceId, user);
      if (node.tableName || node.physicalTableName) {
        const table = await this.fileSourceService.findTableByPhysicalName(
          String(node.physicalTableName || node.tableName),
          user,
        );
        if (table.sourceId !== node.fileSourceId) {
          throw new BadRequestException(
            `Pipeline 源 ${node.id} 的文件表不属于当前文件数据源`,
          );
        }
      }
      return;
    }

    if (!node.dbCode) {
      throw new BadRequestException(`Pipeline 源 ${node.id} 未选择数据库`);
    }
    if (!node.tableName) {
      throw new BadRequestException(`Pipeline 源 ${node.id} 未选择数据表`);
    }
    await this.dbSourceService.findByDbCode(node.dbCode, user);
  }

  private assertPipelineNodeExists(
    ids: Set<string>,
    nodeId: string | undefined,
    label: string,
  ) {
    const id = String(nodeId || '').trim();
    if (!id || !ids.has(id)) {
      throw new BadRequestException(`${label} 无效: ${id || '-'}`);
    }
  }

  private async executePipelineAccess(
    access: DataAccess,
    requestedParams: Record<string, any>,
    user: DataAccessUserContext,
    { observation, refreshing }: { observation?: PipelineObservation; refreshing?: boolean } = {},
  ): Promise<{
    rows: Record<string, any>[];
    resolvedParams: Record<string, any>;
    executedSql: string;
  }> {
    const pipeline = this.normalizePipelineConfig(
      access.blueprintData?.pipeline as PipelineConfig | undefined,
    );
    const nodeMap = new Map<string, PipelineNode>();
    pipeline.nodes.forEach((node) => nodeMap.set(String(node.id), node));
    if (observation) {
      const ancestors = new Set<string>();
      const visit = (id: string) => {
        if (ancestors.has(id)) return;
        const node = nodeMap.get(id);
        if (!node) throw new BadRequestException('管道节点未连接或不存在');
        ancestors.add(id);
        this.pipelineInputs(node).forEach(visit);
      };
      visit(observation.nodeId);
      await this.validatePipelineConfig({
        ...pipeline,
        nodes: pipeline.nodes.filter(node => ancestors.has(String(node.id))),
        outputNode: observation.nodeId,
      }, user);
    } else {
      await this.validatePipelineConfig(pipeline, user);
    }

    const cache = new Map<string, Record<string, any>[]>();
    const visiting = new Set<string>();
    const executedSqlParts: string[] = [];
    const evaluateNode = async (
      nodeId: string,
    ): Promise<Record<string, any>[]> => {
      if (cache.has(nodeId)) {
        return cache.get(nodeId) || [];
      }
      if (visiting.has(nodeId)) {
        throw new BadRequestException(`Pipeline 存在循环依赖: ${nodeId}`);
      }

      const node = nodeMap.get(nodeId);
      if (!node) {
        throw new BadRequestException(`Pipeline 节点不存在: ${nodeId}`);
      }

      visiting.add(nodeId);
      const nodeObservation = observation?.nodeId === nodeId ? observation : undefined;
      let rows: Record<string, any>[];

      switch (node.type) {
        case 'source':
          rows = await this.executePipelineSourceNode(
            access,
            node as PipelineSourceNode,
            requestedParams,
            pipeline,
            executedSqlParts,
            user,
            { observation: nodeObservation, refreshing },
          );
          break;
        case 'join': {
          const joinNode = node as PipelineJoinNode;
          const leftRows = await evaluateNode(String(joinNode.left));
          const rightRows = await evaluateNode(String(joinNode.right));
          rows = this.joinPipelineRows(leftRows, rightRows, joinNode, pipeline.rowLimit, nodeObservation);
          break;
        }
        case 'union': {
          const union = node as PipelineUnionNode;
          rows = [];
          const prefixes = union.alignFields
            ? pipeline.nodes.filter(item => item.type === 'source').map(item => String(item.id) + '.')
            : [];
          for (const input of union.inputs || []) {
            const inputRows = await evaluateNode(String(input));
            rows.push(...(union.alignFields ? this.alignPipelineRows(inputRows, prefixes) : inputRows));
          }
          break;
        }
        case 'filter':
          rows = this.filterPipelineRows(
            await evaluateNode(String((node as PipelineFilterNode).input)),
            node as PipelineFilterNode,
            requestedParams,
          );
          break;
        case 'map':
          rows = this.mapPipelineRows(
            await evaluateNode(String((node as PipelineMapNode).input)),
            node as PipelineMapNode,
          );
          break;
        case 'sortLimit':
          rows = this.sortLimitPipelineRows(
            await evaluateNode(String((node as PipelineSortLimitNode).input)),
            node as PipelineSortLimitNode,
          );
          break;
        case 'aggregate':
          rows = this.aggregatePipelineRows(
            await evaluateNode(String((node as PipelineAggregateNode).input)),
            node as PipelineAggregateNode,
          );
          break;
        default:
          throw new BadRequestException(
            `不支持的 Pipeline 节点类型: ${(node as PipelineBaseNode).type}`,
          );
      }

      const limitedRows = this.limitPipelineRows(rows, pipeline.rowLimit);
      cache.set(nodeId, limitedRows);
      visiting.delete(nodeId);
      return limitedRows;
    };

    const outputNode =
      observation?.nodeId || pipeline.outputNode || pipeline.nodes[pipeline.nodes.length - 1]?.id;
    if (!outputNode) {
      throw new BadRequestException('Pipeline 未配置输出节点');
    }

    const rows = await evaluateNode(String(outputNode));
    if (observation) {
      observation.inputs = this.pipelineInputs(nodeMap.get(outputNode)!).map(nodeId => {
        const input = cache.get(nodeId) || [];
        return { nodeId, total: input.length, rows: input.slice(0, 50) };
      });
    }
    return {
      rows,
      resolvedParams: requestedParams,
      executedSql: executedSqlParts.join('\n\n-- pipeline source --\n\n'),
    };
  }

  private async executePipelineSourceNode(
    access: DataAccess,
    node: PipelineSourceNode,
    requestedParams: Record<string, any>,
    pipeline: PipelineConfig,
    executedSqlParts: string[],
    user: DataAccessUserContext,
    { observation, refreshing }: { observation?: PipelineObservation; refreshing?: boolean },
  ) {
    const sourceType = node.sourceType || 'db';
    const rowLimit = this.normalizePipelineLimit(
      node.rowLimit || pipeline.rowLimit,
    );
    const sourceAccess = Object.assign(new DataAccess(), access, {
      sourceType,
      dbCode: sourceType === 'db' ? node.dbCode : '',
      fileSourceId: sourceType === 'file' ? node.fileSourceId : undefined,
      physicalTableName:
        sourceType === 'file'
          ? node.physicalTableName || node.tableName
          : undefined,
      mode: 'table',
      tableName: sourceType === 'http' ? '' : node.tableName,
      httpConfig: sourceType === 'http' ? node.httpConfig : undefined,
      inputParams: node.inputParams || access.inputParams || [],
      outputFields: node.outputFields || [],
    });

    if (sourceType === 'webhook') {
      const id = String(node.id);
      const result = access.id
        ? await this.datasets.webhookSource(
          access.id, id, node.webhookConfig || {},
        )
        : { rows: [], sample: null };
      if (observation) observation.sample = result.sample;
      return this.qualifyPipelineRows(
        id, this.applyOutputFieldsToRows(sourceAccess, result.rows),
      );
    }

    if (sourceType === 'http') {
      const result = await this.executeHttpAccess(
        sourceAccess,
        requestedParams,
        user,
        Boolean(observation),
        refreshing,
      );
      if (observation) observation.sample = result.previewResponse;
      return this.qualifyPipelineRows(
        String(node.id),
        this.applyOutputFieldsToRows(sourceAccess, result.rows),
      );
    }

    const params = {
      ...requestedParams,
      page: 1,
      pageSize: rowLimit,
    };
    const result = this.buildTableQuery(sourceAccess, params);
    executedSqlParts.push(`[${node.id}] ${result.sql}`);

    if (sourceType === 'file') {
      const rows = await this.dataSource.query(result.sql, result.params);
      return this.qualifyPipelineRows(
        String(node.id),
        Array.isArray(rows) ? rows : [rows as Record<string, any>],
      );
    }

    const dbSource = await this.dbSourceService.findByDbCodeForOwner(
      String(node.dbCode),
      access.ownerId,
    );
    const connection = await getDatabaseAdapter(dbSource.dbType).connect(
      dbSource,
    );
    try {
      const rows = await connection.query(result.sql, result.params);
      return this.qualifyPipelineRows(
        String(node.id),
        Array.isArray(rows) ? rows : [rows as Record<string, any>],
      );
    } finally {
      await connection.close().catch(() => {});
    }
  }

  private qualifyPipelineRows(sourceId: string, rows: Record<string, any>[]) {
    return rows.map((row) =>
      Object.entries(row || {}).reduce<Record<string, any>>(
        (result, [key, value]) => {
          result[`${sourceId}.${key}`] = value;
          return result;
        },
        {},
      ),
    );
  }

  private alignPipelineRows(rows: Record<string, unknown>[], prefixes: string[]) {
    return rows.map(row => {
      const fields = Object.entries(row).map(([field, value]) => {
        const prefix = prefixes.find(prefix => field.startsWith(prefix));
        return [field.slice(prefix?.length ?? 0), value] as const;
      });
      const result = Object.fromEntries(fields);
      if (Object.keys(result).length !== fields.length) {
        throw new BadRequestException('合并输入含同名字段，请先映射为不同列名');
      }
      return result;
    });
  }

  private joinPipelineRows(
    leftRows: Record<string, any>[],
    rightRows: Record<string, any>[],
    node: PipelineJoinNode,
    limit: number,
    observation?: PipelineObservation,
  ) {
    const joinType = node.joinType || 'inner';
    const conditions = node.conditions || [];
    const result: Record<string, any>[] = [];
    const matchedRightIndexes = new Set<number>();
    const rightCounts = observation ? new Map<number, number>() : undefined;
    const conflicts = observation ? new Set<string>() : undefined;
    let unmatchedLeft = 0;
    let multipleMatches = 0;

    leftRows.forEach((leftRow) => {
      let matches = 0;
      rightRows.forEach((rightRow, rightIndex) => {
        if (this.matchPipelineJoin(leftRow, rightRow, conditions)) {
          matches++;
          matchedRightIndexes.add(rightIndex);
          if (rightCounts && conflicts) {
            rightCounts.set(rightIndex, (rightCounts.get(rightIndex) || 0) + 1);
            for (const field of Object.keys(rightRow)) {
              if (Object.hasOwn(leftRow, field) && !Object.is(leftRow[field], rightRow[field])) {
                conflicts.add(field);
              }
            }
          }
          if (result.length < limit) result.push({ ...leftRow, ...rightRow });
        }
      });

      if (matches === 0) unmatchedLeft++;
      if (matches > 1) multipleMatches++;
      if (!matches && result.length < limit && (joinType === 'left' || joinType === 'full')) {
        result.push({ ...leftRow });
      }
    });

    if (joinType === 'right' || joinType === 'full') {
      rightRows.forEach((rightRow, rightIndex) => {
        if (result.length < limit && !matchedRightIndexes.has(rightIndex)) {
          result.push({ ...rightRow });
        }
      });
    }

    if (observation && rightCounts && conflicts) {
      observation.join = {
        unmatchedLeft,
        unmatchedRight: rightRows.length - matchedRightIndexes.size,
        multipleMatches: multipleMatches + [...rightCounts.values()].filter(count => count > 1).length,
        conflictingFields: [...conflicts],
      };
    }
    return result;
  }

  private matchPipelineJoin(
    leftRow: Record<string, any>,
    rightRow: Record<string, any>,
    conditions: NonNullable<PipelineJoinNode['conditions']>,
  ) {
    return conditions.every((condition) =>
      this.comparePipelineValues(
        this.readPipelineValue(leftRow, condition.leftField),
        this.readPipelineValue(rightRow, condition.rightField),
        condition.operator || '=',
      ),
    );
  }

  private filterPipelineRows(
    rows: Record<string, any>[],
    node: PipelineFilterNode,
    requestedParams: Record<string, any>,
  ) {
    const conditions = node.conditions || [];
    if (!conditions.length) return rows;
    return rows.filter((row) =>
      conditions.every((condition) => {
        const expected = condition.valueParam
          ? requestedParams[condition.valueParam]
          : condition.value;
        return this.comparePipelineValues(
          this.readPipelineValue(row, condition.field),
          expected,
          condition.operator || '=',
        );
      }),
    );
  }

  private mapPipelineRows(rows: Record<string, any>[], node: PipelineMapNode) {
    const fields = node.fields || [];
    if (!fields.length) return rows;

    return rows.map((row) =>
      fields.reduce<Record<string, any>>((result, field) => {
        const target = String(field.target || field.source || '').trim();
        if (!target) return result;
        const rawValue = field.source
          ? this.readPipelineValue(row, field.source)
          : undefined;
        const value = rawValue === undefined ? field.defaultValue : rawValue;
        result[target] = this.applyFieldTransform(
          value,
          field.transformType,
          field.transformConfig,
        );
        return result;
      }, {}),
    );
  }

  private sortLimitPipelineRows(
    rows: Record<string, any>[],
    node: PipelineSortLimitNode,
  ) {
    const nextRows = [...rows];
    if (node.sortBy) {
      const order = node.order === 'desc' ? -1 : 1;
      nextRows.sort((a, b) => {
        const left = this.readPipelineValue(a, node.sortBy);
        const right = this.readPipelineValue(b, node.sortBy);
        if (left === right) return 0;
        if (left === undefined || left === null) return 1;
        if (right === undefined || right === null) return -1;
        return left > right ? order : -order;
      });
    }
    const offset = Math.max(0, Number(node.offset || 0));
    const limit = node.limit
      ? this.normalizePipelineLimit(node.limit)
      : nextRows.length;
    return nextRows.slice(offset, offset + limit);
  }

  private aggregatePipelineRows(
    rows: Record<string, any>[],
    node: PipelineAggregateNode,
  ) {
    const groupFields = node.groupFields || [];
    const metrics = node.metrics || [];
    const groups = new Map<
      string,
      { row: Record<string, any>; rows: Record<string, any>[] }
    >();

    rows.forEach((row) => {
      const groupValues = groupFields.map((field) =>
        this.readPipelineValue(row, field),
      );
      const key = JSON.stringify(groupValues);
      if (!groups.has(key)) {
        groups.set(key, {
          row: groupFields.reduce<Record<string, any>>(
            (result, field, index) => {
              result[field] = groupValues[index];
              return result;
            },
            {},
          ),
          rows: [],
        });
      }
      groups.get(key)?.rows.push(row);
    });

    return Array.from(groups.values()).map((group) => {
      const result = { ...group.row };
      metrics.forEach((metric) => {
        const target =
          metric.target ||
          `${metric.func || 'count'}_${metric.source || 'rows'}`;
        const values = group.rows
          .map((row) => this.readPipelineValue(row, metric.source))
          .filter(
            (value) => value !== undefined && value !== null && value !== '',
          );
        result[target] = this.calculatePipelineMetric(
          values,
          metric.func || 'count',
        );
      });
      return result;
    });
  }

  private calculatePipelineMetric(values: any[], func: string) {
    if (func === 'count') return values.length;
    const numbers = values
      .map((value) => Number(value))
      .filter((value) => !Number.isNaN(value));
    if (!numbers.length) return 0;
    if (func === 'sum') return numbers.reduce((sum, value) => sum + value, 0);
    if (func === 'avg')
      return numbers.reduce((sum, value) => sum + value, 0) / numbers.length;
    if (func === 'min') return Math.min(...numbers);
    if (func === 'max') return Math.max(...numbers);
    return values[0];
  }

  private readPipelineValue(row: Record<string, any>, field?: string) {
    const key = String(field || '').trim();
    if (!key) return undefined;
    if (Object.prototype.hasOwnProperty.call(row, key)) {
      return row[key];
    }
    const suffix = `.${key}`;
    const matches = Object.keys(row).filter((item) => item.endsWith(suffix));
    return matches.length === 1 ? row[matches[0]] : undefined;
  }

  private comparePipelineValues(left: any, right: any, operator: string) {
    if (operator === 'not-empty') {
      return left !== undefined && left !== null && left !== '';
    }
    if (operator === 'contains') {
      return String(left ?? '').includes(String(right ?? ''));
    }
    if (operator === 'in') {
      const list = Array.isArray(right)
        ? right
        : String(right ?? '').split(',');
      return list.map((item) => String(item).trim()).includes(String(left));
    }

    const leftNumber = Number(left);
    const rightNumber = Number(right);
    const useNumber = !Number.isNaN(leftNumber) && !Number.isNaN(rightNumber);
    const comparableLeft = useNumber ? leftNumber : left;
    const comparableRight = useNumber ? rightNumber : right;

    switch (operator) {
      case '!=':
        return comparableLeft !== comparableRight;
      case '>':
        return comparableLeft > comparableRight;
      case '>=':
        return comparableLeft >= comparableRight;
      case '<':
        return comparableLeft < comparableRight;
      case '<=':
        return comparableLeft <= comparableRight;
      case '=':
      default:
        return comparableLeft === comparableRight;
    }
  }

  private limitPipelineRows(rows: Record<string, any>[], limit?: number) {
    return rows.slice(0, this.normalizePipelineLimit(limit));
  }

  private normalizePipelineLimit(limit?: any) {
    const value = Number(limit || 5000);
    if (Number.isNaN(value)) return 5000;
    return Math.min(50000, Math.max(1, Math.floor(value)));
  }

  async httpSourceRevisions(config: unknown, user: DataAccessUserContext) {
    return this.httpSources.revisions(config, user);
  }

  private async httpAuthPolicy(config: unknown, user: DataAccessUserContext) {
    assertAllowedHttpTemplateEnvironment(config);
    await this.assertCanUseHttpTemplateEnvironment(config, user);
    assertHttpTemplateEnvironmentValuesAvailable(config);
    const environment = buildHttpTemplateEnvironment();
    return {
      validateUrl: (url: URL) => this.assertSafeHttpUrl(url),
      renderValue: (value: string) =>
        value.replace(
          /\{\{\s*env\.([A-Z_][A-Z0-9_]*)\s*\}\}/g,
          (_, name: string) => environment[name] ?? '',
        ),
    };
  }

  async saveHttpSourceAuth(
    id: string,
    dto: SourceAuthDto,
    user: DataAccessUserContext,
  ) {
    assertAllowedHttpTemplateEnvironment(dto);
    await this.assertCanUseHttpTemplateEnvironment(dto, user);
    return this.httpSources.saveAuth(id, dto, user);
  }

  async testHttpSourceAuth(
    id: string,
    dto: SourceAuthDto,
    user: DataAccessUserContext,
  ) {
    const config = await this.httpSources.authConfig(id, user, dto),
      start = Date.now();
    const token = await this.httpSources.token(
      id,
      config,
      await this.httpAuthPolicy(config, user),
      true,
    );
    return {
      success: true,
      tokenAvailable: Boolean(token),
      expiresInSeconds:
        config.mode === 'exchange' ? config.tokenExpiry * 60 : null,
      durationMs: Date.now() - start,
    };
  }

  async executeHttpModel(
    config: Record<string, any>,
    inputParams: Record<string, any>[],
    parameters: Record<string, unknown>,
    user: DataAccessUserContext,
    includePreviewResponse = false,
  ) {
    const authority = String(config.url || '').match(
      /^https?:\/\/([^/?#]+)/i,
    )?.[1];
    if (!authority || /\{\{|\}\}|\$\{|【apiKey】/i.test(authority))
      throw new BadRequestException('API 模型请求地址的协议和主机必须固定');
    const access = Object.assign(new DataAccess(), {
      httpConfig: config,
      inputParams,
    });
    return this.executeHttpAccess(access, parameters, user, includePreviewResponse);
  }

  private async executeHttpAccess(
    access: DataAccess,
    requestedParams: Record<string, any>,
    user: DataAccessUserContext,
    includePreviewResponse = false,
    requireResponsePath = false,
  ): Promise<{
    rows: Record<string, any>[];
    rawData: any;
    previewResponse?: unknown;
    resolvedParams: Record<string, any>;
    debug: HttpExecutionDebug;
  }> {
    const config = this.normalizeHttpConfig(access.httpConfig as HttpConfig);
    assertSafeHttpTemplateStructure(config, access.inputParams ?? undefined);
    await this.assertCanUseHttpTemplateEnvironment(
      { httpConfig: config, inputParams: access.inputParams },
      user,
    );
    assertHttpTemplateEnvironmentValuesAvailable(config);
    const resolvedParams = this.resolveInputParams(access, requestedParams);
    const context = {
      params: resolvedParams,
      system: this.buildSystemTemplateValues(),
      env: buildHttpTemplateEnvironment(),
      auth: { apiKey: '' },
    };
    const url = await this.buildSafeHttpUrl(
      this.renderTemplate(config.url, context),
      [],
      context,
    );
    const authConfig = config.sourceId
      ? await this.httpSources.authConfig(config.sourceId, user)
      : undefined;
    const authToken = authConfig
      ? await this.httpSources.token(
          config.sourceId!,
          authConfig,
          await this.httpAuthPolicy(authConfig, user),
        )
      : '';
    if (
      /\{\{\s*auth\.apiKey\s*\}\}|【apiKey】/.test(JSON.stringify(config)) &&
      !authToken
    )
      throw new BadRequestException('认证信息不可用，请配置HTTP来源认证');
    context.auth.apiKey = authToken;
    this.appendHttpQuery(
      url,
      this.buildHttpQueryParams(
        config,
        access.inputParams || [],
        resolvedParams,
      ),
      context,
    );
    const headers = this.buildHttpHeaders(config.headers || [], context);
    const body = this.buildHttpBody(config, context);
    const method = String(config.method || 'GET').toUpperCase();
    const timeout = Math.max(1, Number(config.timeoutMs || 10000));

    if (
      body !== undefined &&
      config.bodyType === 'json' &&
      !this.hasHttpHeader(headers, 'content-type')
    ) {
      headers['Content-Type'] = 'application/json';
    }
    if (
      body !== undefined &&
      config.bodyType === 'form-urlencoded' &&
      !this.hasHttpHeader(headers, 'content-type')
    ) {
      headers['Content-Type'] = 'application/x-www-form-urlencoded';
    }

    const axiosConfig: AxiosRequestConfig = {
      url: url.toString(),
      method: method as AxiosRequestConfig['method'],
      headers,
      timeout,
      maxRedirects: 0,
      maxContentLength: config.maxResponseBytes,
      proxy: false,
      validateStatus: () => true,
    };

    if (body !== undefined && method !== 'GET' && method !== 'DELETE') {
      axiosConfig.data = body;
    }

    const requestDebug: HttpExecutionDebug = redactAuth(
      {
        requestMethod: method,
        requestUrl: this.maskUrl(url.toString()),
        requestHeaders: this.maskSensitiveObject(headers),
        requestBody: this.maskSensitiveValue(body),
      },
      authToken,
    );

    let response: any;
    try {
      response = await axios(axiosConfig);
    } catch (error) {
      const wrappedError = new BadRequestException(
        redactAuth(this.buildHttpRequestErrorMessage(error), authToken),
      );
      (wrappedError as any).httpDebug = requestDebug;
      throw wrappedError;
    }

    const debug: HttpExecutionDebug = {
      ...requestDebug,
      responseStatus: response.status,
    };

    if (response.status < 200 || response.status >= 300) {
      const error = new BadRequestException(
        `HTTP 请求失败: ${response.status}`,
      );
      (error as any).httpDebug = debug;
      throw error;
    }

    const value = this.pickByPath(response.data, config.responsePath || '');
    if (requireResponsePath && config.responsePath && value === undefined) {
      throw new BadRequestException('响应中找不到路径「' + config.responsePath + '」');
    }
    const extracted = this.maskKnownEnvironmentSecretsDeep(redactAuth(value, authToken));
    return {
      rows: this.normalizeHttpRows(extracted),
      rawData: extracted,
      ...(includePreviewResponse
        ? {
            previewResponse: config.responsePath
              ? this.maskKnownEnvironmentSecretsDeep(
                  redactAuth(response.data, authToken),
                )
              : extracted,
          }
        : {}),
      resolvedParams,
      debug,
    };
  }

  private normalizeHttpConfig(
    config?: HttpConfig,
  ): Required<
    Pick<
      HttpConfig,
      'method' | 'url' | 'bodyType' | 'responsePath' | 'timeoutMs'
    >
  > &
    HttpConfig {
    if (!config || typeof config !== 'object') {
      throw new BadRequestException('HTTP 数据源配置不能为空');
    }

    const method = String(config.method || 'GET').toUpperCase();
    if (!['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
      throw new BadRequestException(`不支持的 HTTP 方法: ${method}`);
    }

    const url = String(config.url || '').trim();
    if (!url) {
      throw new BadRequestException('HTTP 请求地址不能为空');
    }
    if (config.sourceId !== undefined && typeof config.sourceId !== 'string')
      throw new BadRequestException('HTTP来源标识无效');
    if (
      !config.sourceId &&
      /\{\{\s*auth\.apiKey\s*\}\}|【apiKey】/.test(JSON.stringify(config))
    )
      throw new BadRequestException('使用认证变量前请选择HTTP来源');

    const bodyType = config.bodyType || 'none';
    if (
      !['none', 'json', 'form-urlencoded', 'multipart', 'raw'].includes(bodyType)
    ) {
      throw new BadRequestException(`不支持的请求体类型: ${bodyType}`);
    }
    assertAllowedHttpTemplateEnvironment(config);

    return {
      ...config,
      method,
      url,
      bodyType,
      responsePath: config.responsePath || '',
      timeoutMs: Number(config.timeoutMs || 10000),
    };
  }

  private async assertCanUseHttpTemplateEnvironment(
    config: unknown,
    user: DataAccessUserContext,
  ): Promise<void> {
    if (!hasHttpTemplateEnvironmentReferences(config)) return;
    await this.assertUserPermission(
      user,
      'dataaccess:http-secret',
      '当前用户无权在 HTTP 数据接入中引用服务端密钥，请改用非敏感参数或联系管理员',
    );
  }

  private async assertUserPermission(
    user: DataAccessUserContext,
    permissionCode: string,
    message = '当前用户无权执行该数据接入管理操作',
  ): Promise<void> {
    if (user.isSuperAdmin === true || user.isSuperAdmin === 1) return;
    const permissionCodes =
      await this.permissionsService.getUserPermissionCodes(user.id);
    if (!permissionCodes.includes(permissionCode)) {
      throw new ForbiddenException(message);
    }
  }

  private resolveInputParams(
    access: DataAccess,
    requestedParams: Record<string, any>,
  ) {
    return (access.inputParams || []).reduce<Record<string, any>>(
      (result, param) => {
        const name = String(param?.name || '').trim();
        if (!name) return result;

        const rawValue = requestedParams[name];
        const value =
          rawValue !== undefined && rawValue !== null && rawValue !== ''
            ? rawValue
            : param.defaultValue;

        if (
          (value === undefined || value === null || value === '') &&
          param.required
        ) {
          throw new BadRequestException(`缺少必填参数: ${name}`);
        }

        result[name] = value;
        return result;
      },
      { ...requestedParams },
    );
  }

  private buildSystemTemplateValues() {
    const now = new Date();
    return {
      currentTime: now.toISOString(),
      today: now.toISOString().slice(0, 10),
      currentYear: now.getFullYear(),
      currentMonth: `${now.getMonth() + 1}`.padStart(2, '0'),
    };
  }

  private renderTemplate(value: any, context: Record<string, any>) {
    if (value === undefined || value === null) return '';
    return String(value)
      .replace(/【apiKey】/g, '{{auth.apiKey}}')
      .replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_, path: string) => {
        const resolved = this.pickByPath(context, path);
        if (resolved === undefined || resolved === null) return '';
        if (typeof resolved === 'object') return JSON.stringify(resolved);
        return String(resolved);
      });
  }

  private buildHttpQueryParams(
    config: HttpConfig,
    inputParams: HttpRuntimeParam[],
    resolvedParams: Record<string, any>,
  ) {
    const queryParams = [...(config.queryParams || [])];
    if (String(config.method || 'GET').toUpperCase() !== 'GET')
      return queryParams;

    const implicitSkipNames = new Set(['page', 'pagesize']);
    const candidateNames = new Set<string>();

    inputParams
      .filter((param) => String(param?.name || '').trim() && !param.builtin)
      .forEach((param) => {
        candidateNames.add(String(param.name || '').trim());
      });

    Object.keys(resolvedParams || {}).forEach((name) => {
      const normalizedName = String(name || '').trim();
      if (normalizedName) candidateNames.add(normalizedName);
    });

    candidateNames.forEach((name) => {
      const value = resolvedParams[name];
      if (
        !name ||
        implicitSkipNames.has(name.toLowerCase()) ||
        value === undefined ||
        value === null ||
        value === '' ||
        !this.isHttpQueryScalarValue(value) ||
        this.isHttpRuntimeParamBound(config, name)
      ) {
        return;
      }

      queryParams.push({
        key: name,
        value: `{{params.${name}}}`,
        enabled: true,
        secret: false,
      });
    });

    return queryParams;
  }

  private isHttpQueryScalarValue(value: any) {
    return ['string', 'number', 'boolean'].includes(typeof value);
  }

  private isHttpRuntimeParamBound(config: HttpConfig, name: string) {
    if (
      this.templateIncludesRuntimeParam(config.url, name) ||
      this.templateIncludesRuntimeParam(config.bodyText, name)
    ) {
      return true;
    }

    return [
      ...(config.queryParams || []),
      ...(config.headers || []),
      ...(config.bodyParams || []),
    ].some((item) => {
      const key = String(item?.key || '').trim();
      return (
        key === name ||
        this.templateIncludesRuntimeParam(item?.key, name) ||
        this.templateIncludesRuntimeParam(item?.value, name)
      );
    });
  }

  private templateIncludesRuntimeParam(value: any, name: string) {
    const escapedName = String(name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`\\{\\{\\s*params\\.${escapedName}\\s*\\}\\}`).test(
      String(value || ''),
    );
  }

  private async buildSafeHttpUrl(
    renderedUrl: string,
    queryParams: HttpKeyValueItem[],
    context: Record<string, any>,
  ) {
    let url: URL;
    try {
      url = new URL(renderedUrl);
    } catch {
      throw new BadRequestException('HTTP 请求地址格式不正确');
    }

    await this.assertSafeHttpUrl(url);
    return this.appendHttpQuery(url, queryParams, context);
  }

  private appendHttpQuery(
    url: URL,
    queryParams: HttpKeyValueItem[],
    context: Record<string, any>,
  ) {
    queryParams
      .filter(
        (item) => item?.enabled !== false && String(item?.key || '').trim(),
      )
      .forEach((item) => {
        const value = this.renderTemplate(item.value, context);
        if (!item.omitEmpty || value !== '') {
          url.searchParams.set(this.renderTemplate(item.key, context), value);
        }
      });
    return url;
  }

  private async assertSafeHttpUrl(url: URL) {
    if (!['http:', 'https:'].includes(url.protocol)) {
      throw new BadRequestException('HTTP 数据源仅支持 http/https 协议');
    }

    const hostname = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    const port = this.normalizeUrlPort(url);
    if (this.isBlockedHostName(hostname)) {
      this.assertAllowedPrivateHttpTarget(hostname, port);
      return;
    }

    if (isIP(hostname)) {
      if (this.isBlockedIp(hostname)) {
        this.assertAllowedPrivateHttpTarget(hostname, port);
      }
      return;
    }

    const records: Array<{ address: string }> = await lookup(hostname, {
      all: true,
    }).catch(() => [] as Array<{ address: string }>);
    if (records.some((record) => this.isBlockedIp(record.address))) {
      this.assertAllowedPrivateHttpTarget(hostname, port);
    }
  }

  private assertAllowedPrivateHttpTarget(hostname: string, port?: string) {
    if (this.isPrivateNetworkProxyEnabled()) {
      return;
    }

    const allowedTargets = this.getAllowedPrivateHttpTargets();
    const allowed = allowedTargets.some(
      (target) =>
        target.hostname === hostname && (!target.port || target.port === port),
    );
    if (!allowed) {
      throw new BadRequestException('HTTP 数据源不允许访问本机或内网地址');
    }
  }

  private isPrivateNetworkProxyEnabled() {
    return ['true', '1', 'yes', 'on'].includes(
      String(process.env.DATA_ACCESS_HTTP_ALLOW_PRIVATE_NETWORK || '')
        .trim()
        .toLowerCase(),
    );
  }

  private getAllowedPrivateHttpTargets(): HttpPrivateTargetRule[] {
    const rawValue =
      process.env.DATA_ACCESS_HTTP_ALLOWED_PRIVATE_TARGETS ||
      process.env.DATA_ACCESS_HTTP_ALLOWED_PRIVATE_HOSTS ||
      '';
    return String(rawValue)
      .split(',')
      .map((item) => this.parsePrivateHttpTarget(item))
      .filter((item): item is HttpPrivateTargetRule => !!item);
  }

  private parsePrivateHttpTarget(
    rawValue: string,
  ): HttpPrivateTargetRule | null {
    const value = String(rawValue || '').trim();
    if (!value) return null;

    try {
      const parsed = value.includes('://')
        ? new URL(value)
        : new URL(`http://${value}`);
      return {
        hostname: parsed.hostname.toLowerCase().replace(/^\[|\]$/g, ''),
        port: parsed.port || undefined,
      };
    } catch {
      return {
        hostname: value.toLowerCase().replace(/^\[|\]$/g, ''),
      };
    }
  }

  private normalizeUrlPort(url: URL) {
    if (url.port) return url.port;
    if (url.protocol === 'http:') return '80';
    if (url.protocol === 'https:') return '443';
    return '';
  }

  private isBlockedHostName(hostname: string) {
    return hostname === 'localhost' || hostname.endsWith('.localhost');
  }

  private isBlockedIp(address: string) {
    const normalized = address.toLowerCase();
    if (
      normalized === '::1' ||
      normalized.startsWith('fe80:') ||
      normalized.startsWith('fc') ||
      normalized.startsWith('fd')
    ) {
      return true;
    }

    const ipv4 = normalized.startsWith('::ffff:')
      ? normalized.replace('::ffff:', '')
      : normalized;
    const parts = ipv4.split('.').map((part) => Number(part));
    if (parts.length !== 4 || parts.some((part) => Number.isNaN(part))) {
      return false;
    }

    const [a, b] = parts;
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)
    );
  }

  private buildHttpHeaders(
    headers: HttpKeyValueItem[],
    context: Record<string, any>,
  ) {
    return headers.reduce<Record<string, string>>((result, item) => {
      const key = this.renderTemplate(item?.key, context).trim();
      if (!key || item?.enabled === false) return result;
      const value = this.renderTemplate(item.value, context);
      if (!item.omitEmpty || value !== '') result[key] = value;
      return result;
    }, {});
  }

  private hasHttpHeader(headers: Record<string, string>, name: string) {
    return Object.keys(headers).some(
      (key) => key.toLowerCase() === name.toLowerCase(),
    );
  }

  private buildHttpBody(config: HttpConfig, context: Record<string, any>) {
    if (config.bodyType === 'none') return undefined;

    if (config.bodyType === 'form-urlencoded') {
      const body = new URLSearchParams();
      (config.bodyParams || [])
        .filter(
          (item) => item?.enabled !== false && String(item?.key || '').trim(),
        )
        .forEach((item) => {
          const value = this.renderTemplate(item.value, context);
          if (!item.omitEmpty || value !== '') body.set(this.renderTemplate(item.key, context), value);
        });
      return body.toString();
    }

    if (config.bodyType === 'multipart') {
      const body = new FormData();
      (config.bodyParams || [])
        .filter(
          (item) => item?.enabled !== false && String(item?.key || '').trim(),
        )
        .forEach((item) => {
          const value = this.renderTemplate(item.value, context);
          if (!item.omitEmpty || value !== '') body.set(this.renderTemplate(item.key, context), value);
        });
      return body;
    }

    const renderedText = this.renderTemplate(config.bodyText || '', context);
    if (config.bodyType === 'json') {
      if (!renderedText.trim()) return {};
      try {
        return JSON.parse(renderedText);
      } catch {
        throw new BadRequestException('HTTP 请求 JSON Body 格式不正确');
      }
    }

    return renderedText;
  }

  private pickByPath(source: any, path: string) {
    const normalizedPath = String(path || '').trim();
    if (!normalizedPath) return source;
    return normalizedPath.split('.').reduce((current, key) => {
      if (current === undefined || current === null) return undefined;
      return current[key];
    }, source);
  }

  private normalizeHttpRows(value: any): Record<string, any>[] {
    if (value === undefined || value === null) {
      return [];
    }
    if (Array.isArray(value)) {
      return value.map((item) => this.normalizeHttpRow(item));
    }
    if (value && typeof value === 'object') {
      return [value as Record<string, any>];
    }
    return [{ value }];
  }

  private normalizeHttpRow(value: any): Record<string, any> {
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      return value as Record<string, any>;
    }
    return { value };
  }

  private applyOutputFieldsToRows(
    access: DataAccess,
    rows: Record<string, any>[],
  ) {
    const fields = access.outputFields || [];
    if (!fields.length) return rows;
    return rows.map((row) =>
      fields.reduce(
        (result, field) => {
          const name = field?.name;
          if (!name) return result;
          result[field.alias || name] = row?.[name];
          return result;
        },
        {} as Record<string, any>,
      ),
    );
  }

  private maskUrl(url: string) {
    try {
      const parsed = new URL(url);
      return this.maskKnownEnvironmentSecrets(parsed.origin);
    } catch {
      return '[INVALID_URL]';
    }
  }

  private maskSensitiveObject(value: Record<string, any>) {
    return Object.keys(value || {}).reduce<Record<string, any>>(
      (result, key) => {
        result[key] = '******';
        return result;
      },
      {},
    );
  }

  private maskSensitiveValue(value: any): any {
    if (value === undefined || value === null) return value;
    if (Array.isArray(value)) return { type: 'array', length: value.length };
    if (value && typeof value === 'object') {
      return { type: 'object', keyCount: Object.keys(value).length };
    }
    return { type: typeof value, length: String(value).length };
  }

  private maskKnownEnvironmentSecrets(value: string): string {
    return Object.values(buildHttpTemplateEnvironment()).reduce(
      (masked, secret) => {
        if (!secret) return masked;
        return [secret, encodeURIComponent(secret)].reduce(
          (current, candidate) =>
            candidate ? current.split(candidate).join('******') : current,
          masked,
        );
      },
      String(value || ''),
    );
  }

  private maskKnownEnvironmentSecretsDeep(value: any): any {
    if (typeof value === 'string') {
      return this.maskKnownEnvironmentSecrets(value);
    }
    if (Array.isArray(value)) {
      return value.map((item) => this.maskKnownEnvironmentSecretsDeep(item));
    }
    if (!value || typeof value !== 'object') return value;
    return Object.entries(value).reduce<Record<string, any>>(
      (result, [key, child]) => {
        result[this.maskKnownEnvironmentSecrets(key)] =
          this.maskKnownEnvironmentSecretsDeep(child);
        return result;
      },
      {},
    );
  }

  private buildHttpRequestErrorMessage(error: any) {
    if (error?.code === 'ECONNABORTED') {
      return 'HTTP 请求超时';
    }
    return `HTTP 请求失败: ${error?.message || String(error)}`;
  }

  private buildSqlQuery(
    sqlText: string,
    params: Record<string, any>,
    adapter: DatabaseAdapter = getDatabaseAdapter('mysql'),
  ): { sql: string; params: any[] } {
    const queryParams: any[] = [];
    const sql = sqlText.replace(/:(\w+)/g, (_, paramName) => {
      queryParams.push(
        params[paramName] !== undefined ? params[paramName] : null,
      );
      return adapter.createPlaceholder(queryParams.length);
    });
    return { sql, params: queryParams };
  }

  private buildTableQuery(
    access: DataAccess,
    params: Record<string, any>,
    adapter: DatabaseAdapter = getDatabaseAdapter('mysql'),
    paginate = true,
  ): TableQueryResult {
    const tableName = this.resolveQueryTableName(access);
    if (!tableName) {
      throw new BadRequestException('未配置目标表');
    }

    let selectFields = '*';
    if (access.outputFields && access.outputFields.length > 0) {
      selectFields = access.outputFields
        .map((field) => {
          const name = field.name;
          return field.alias
            ? `${adapter.quoteIdentifier(name)} AS ${adapter.quoteIdentifier(field.alias)}`
            : adapter.quoteIdentifier(name);
        })
        .join(', ');
    }

    const conditions: string[] = [];
    const queryParams: any[] = [];
    const resolvedParams: Record<string, any> = {};

    if (access.inputParams && access.inputParams.length > 0) {
      for (const param of access.inputParams) {
        if (param.name === 'page' || param.name === 'pageSize') {
          continue;
        }

        const rawValue = Object.hasOwn(params, param.name) ? params[param.name] : undefined;
        const value =
          rawValue !== undefined && rawValue !== null && rawValue !== ''
            ? rawValue
            : param.required
              ? param.defaultValue
              : undefined;

        if (value === undefined || value === null || value === '') {
          continue;
        }

        if (
          param.controlType === 'date-range' &&
          Array.isArray(value) &&
          value.length >= 2
        ) {
          const startPlaceholder = adapter.createPlaceholder(
            queryParams.length + 1,
          );
          queryParams.push(value[0], value[1]);
          const endPlaceholder = adapter.createPlaceholder(queryParams.length);
          conditions.push(
            `${adapter.quoteIdentifier(param.name)} BETWEEN ${startPlaceholder} AND ${endPlaceholder}`,
          );
          resolvedParams[param.name] = [value[0], value[1]];
          continue;
        }

        if (Array.isArray(value)) {
          const normalizedList = value.filter(
            (item) => item !== undefined && item !== null && item !== '',
          );
          if (!normalizedList.length) {
            continue;
          }
          const placeholders = normalizedList
            .map((_, index) =>
              adapter.createPlaceholder(queryParams.length + index + 1),
            )
            .join(', ');
          conditions.push(
            `${adapter.quoteIdentifier(param.name)} IN (${placeholders})`,
          );
          queryParams.push(...normalizedList);
          resolvedParams[param.name] = normalizedList;
          continue;
        }

        conditions.push(
          `${adapter.quoteIdentifier(param.name)} = ${adapter.createPlaceholder(queryParams.length + 1)}`,
        );
        queryParams.push(value);
        resolvedParams[param.name] = value;
      }
    }

    let sql = `SELECT ${selectFields} FROM ${adapter.quoteIdentifier(tableName)}`;
    let countSql = `SELECT COUNT(*) AS total FROM ${adapter.quoteIdentifier(tableName)}`;

    if (conditions.length > 0) {
      const whereClause = ` WHERE ${conditions.join(' AND ')}`;
      sql += whereClause;
      countSql += whereClause;
    }

    const page = Math.max(1, Number(params.page || 1));
    const pageSize = Math.max(1, Number(params.pageSize || 20));
    resolvedParams.page = page;
    resolvedParams.pageSize = pageSize;
    if (paginate) sql = adapter.applyPagination(sql, page, pageSize);

    return {
      sql,
      params: queryParams,
      countSql,
      countParams: queryParams,
      resolvedParams,
    };
  }

  private readCountTotal(rows: any): number {
    if (!Array.isArray(rows) || rows.length === 0) return 0;
    const firstRow = rows[0] as Record<string, any>;
    const value =
      firstRow.total ?? firstRow.TOTAL ?? Object.values(firstRow)[0];
    return Number(value || 0);
  }

  private buildDebugInfo(input: {
    access: DataAccess;
    dto: ExecuteDataAccessDto;
    executedAt: string;
    executionTimeMs: number;
    rowCount: number;
    total?: number;
    requestedParams?: Record<string, any>;
    resolvedParams?: Record<string, any>;
    executedSql?: string;
    executedParams?: any[];
    countSql?: string;
    countParams?: any[];
    httpDebug?: HttpExecutionDebug;
    errorMessage?: string;
  }): DataAccessExecuteDebug {
    return {
      accessCode: input.access.accessCode,
      dbCode: input.access.dbCode,
      sourceType: this.resolveSourceType(input.access),
      mode: this.resolveAccessMode(input.access),
      tableName: input.access.tableName,
      resultType: (input.access.resultType || 'list') as 'list' | 'object',
      outputTemplate: input.access.blueprintData?.outputStructure?.template,
      preview: !!input.dto.previewConfig,
      executedAt: input.executedAt,
      executionTimeMs: input.executionTimeMs,
      rowCount: input.rowCount,
      total: input.total,
      requestedParams: this.maskSensitiveObject(input.requestedParams || {}),
      resolvedParams: this.maskSensitiveObject(input.resolvedParams || {}),
      executedSql: input.executedSql,
      executedParams: input.executedParams || [],
      countSql: input.countSql || '',
      countParams: input.countParams || [],
      requestMethod: input.httpDebug?.requestMethod,
      requestUrl: input.httpDebug?.requestUrl,
      requestHeaders: input.httpDebug?.requestHeaders,
      requestBody: input.httpDebug?.requestBody,
      responseStatus: input.httpDebug?.responseStatus,
      errorMessage: input.errorMessage,
    };
  }

  private normalizeObject(value?: Record<string, any>): Record<string, any> {
    return value && typeof value === 'object' ? { ...value } : {};
  }

  private async executeManagedAccess(access: DataAccess, supplied: Record<string, unknown>, user: DataAccessUserContext) {
    const parameters = managedQueryParameters(access, supplied);
    let rows: Record<string, unknown>[];
    if (access.sourceType === 'http') {
      const result = await this.executeHttpAccess(access, parameters, user);
      rows = projectManagedHttpRows(access, result.rows);
    } else {
      const source = await this.dbSourceService.findByDbCodeForOwner(access.dbCode, access.ownerId);
      if (source.status !== 1) throw new BadRequestException('数据库源已禁用');
      const adapter = getDatabaseAdapter(source.dbType);
      const { table, params } = compileManagedAccessSql(access.sqlText, parameters, adapter);
      const quote = (name: string) => analysisIdentifier(adapter.type, name);
      const projection = access.outputFields.map(({ name, alias }) => quote(name) + (alias ? ' AS ' + quote(alias) : '')).join(', ');
      const sql = adapter.applyPagination('SELECT ' + projection + ' FROM ' + table, 1, access.resultType === 'object' ? 1 : 1000);
      const connection = await adapter.connect(source, { analysis: true });
      try {
        rows = await connection.query(sql, params);
      } finally {
        await connection.close();
      }
    }
    return { data: access.resultType === 'object' ? rows[0] ?? null : rows, total: rows.length };
  }

  private resolveSourceType(access: { sourceType?: string; fileSourceId?: string }) {
    return access.sourceType || (access.fileSourceId ? 'file' : 'db');
  }

  private resolveAccessMode(access: DataAccess) {
    return (
      this.isPipelineAccessConfig(access) ? 'pipeline' : access.mode || 'table'
    ) as 'table' | 'sql' | 'pipeline';
  }

  private resolveQueryTableName(access: DataAccess) {
    if (this.resolveSourceType(access) === 'file') {
      return access.physicalTableName || access.tableName;
    }
    return access.tableName;
  }

  private pickExceptionMessage(
    error: BadRequestException | NotFoundException,
  ): string {
    const response = error.getResponse() as
      string | { message?: string | string[] };
    if (typeof response === 'string') {
      return response;
    }
    if (Array.isArray(response?.message)) {
      return response.message.join('; ');
    }
    return response?.message || error.message;
  }

  private shouldUseStructuredResult(access: DataAccess): boolean {
    return !!access.blueprintData?.outputStructure?.template;
  }

  private transformOutputStructure(
    access: DataAccess,
    rows: Record<string, any>[],
  ) {
    const structure = access.blueprintData?.outputStructure;
    if (!structure?.template) {
      return access.resultType === 'object' ? rows[0] || null : rows;
    }

    const dimensions = Array.isArray(structure.dimensions)
      ? structure.dimensions
      : [];
    const sourceFields = Array.isArray(structure.sourceFields)
      ? structure.sourceFields
      : [];
    const mappedRows = rows.map((row) =>
      this.mapOutputFields(row, sourceFields),
    );

    switch (structure.template) {
      case 'echarts-dataset':
        return {
          dimensions,
          source: mappedRows,
        };
      case 'table-list':
        return mappedRows;
      case 'single-value': {
        const firstRow = rows[0] || {};
        const firstMappedRow = mappedRows[0] || firstRow;
        const firstField = sourceFields[0];
        return {
          label: dimensions[0] ? firstMappedRow[dimensions[0]] : undefined,
          value: firstField
            ? firstMappedRow[firstField?.resultKey || firstField?.sourceKey]
            : undefined,
          field: firstField?.resultKey || firstField?.sourceKey || 'value',
          raw: firstMappedRow,
        };
      }
      case 'tree':
        return this.buildTreeResult(mappedRows, dimensions);
      default:
        return structure.format === 'dataset'
          ? { dimensions, source: mappedRows }
          : mappedRows;
    }
  }

  private mapOutputFields(
    row: Record<string, any>,
    sourceFields: Array<{
      sourceKey?: string;
      resultKey?: string;
      transformType?: string;
      transformConfig?: Record<string, any>;
    }>,
  ) {
    if (!sourceFields.length) {
      return row;
    }

    return sourceFields.reduce(
      (result, field) => {
        const sourceKey = field?.sourceKey;
        const resultKey = field?.resultKey || sourceKey;
        if (!sourceKey || !resultKey) {
          return result;
        }
        result[resultKey] = this.applyFieldTransform(
          row?.[sourceKey],
          field?.transformType,
          field?.transformConfig,
        );
        return result;
      },
      {} as Record<string, any>,
    );
  }

  private applyFieldTransform(
    value: any,
    transformType?: string,
    transformConfig?: Record<string, any>,
  ) {
    if (transformType === 'none' || !transformType) {
      return value;
    }

    switch (transformType) {
      case 'date-format':
        return this.formatDateValue(value, transformConfig?.format);
      case 'number-precision': {
        const numericValue = Number(value);
        if (Number.isNaN(numericValue)) {
          return value;
        }
        const precision = Math.max(0, Number(transformConfig?.precision ?? 2));
        return Number(numericValue.toFixed(precision));
      }
      case 'multiply': {
        const numericValue = Number(value);
        if (Number.isNaN(numericValue)) {
          return value;
        }
        const factor = Number(transformConfig?.factor ?? 1);
        return Number((numericValue * factor).toFixed(6));
      }
      default:
        return value;
    }
  }

  private formatDateValue(value: any, format = 'YYYY-MM-DD') {
    if (value === null || value === undefined || value === '') {
      return value;
    }

    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
      return value;
    }

    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    const hours = String(date.getHours()).padStart(2, '0');
    const minutes = String(date.getMinutes()).padStart(2, '0');
    const seconds = String(date.getSeconds()).padStart(2, '0');

    return format
      .replace('YYYY', String(year))
      .replace('MM', month)
      .replace('DD', day)
      .replace('HH', hours)
      .replace('mm', minutes)
      .replace('ss', seconds);
  }

  private buildTreeResult(rows: Record<string, any>[], dimensions: string[]) {
    if (!dimensions.length) {
      return rows;
    }

    const root: Array<Record<string, any>> = [];

    rows.forEach((row) => {
      let currentLevel = root;
      dimensions.forEach((dimension, index) => {
        const key = row?.[dimension];
        const isLeaf = index === dimensions.length - 1;
        let node = currentLevel.find((item) => item.key === key);

        if (!node) {
          node = {
            key,
            label: key,
            children: [],
          };
          currentLevel.push(node);
        }

        if (isLeaf) {
          Object.assign(node, row);
        }

        currentLevel = node.children;
      });
    });

    return root;
  }

  private assertReadable(entity: DataAccess, user: DataAccessUserContext) {
    if (this.isSuperAdmin(user) || entity.ownerId === user.id) {
      return;
    }
    throw new ForbiddenException('无权限访问该数据接入');
  }

  private isSuperAdmin(user: DataAccessUserContext) {
    return user?.isSuperAdmin === true || Number(user?.isSuperAdmin || 0) === 1;
  }
}
