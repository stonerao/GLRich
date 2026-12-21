import { Injectable } from '@nestjs/common';
import { cliFileSourceMappingSchema, type cliFileSourceUpdateSchema } from '@w3d/contracts/schemas';
import { randomUUID } from 'node:crypto';
import type { EntityManager } from 'typeorm';
import type { z } from 'zod';
import type { UpdateFileSourceDataDto } from '../data-access/dto/file-source.dto';
import { FileSourceTable } from '../data-access/entities/file-source-table.entity';
import { FileSourceService } from '../data-access/file-source.service';
import type { NormalizedColumn } from '../data-access/file-source.service';
import type { FileUpdatePlan } from '../data-access/files/types';
import { FileSourceLifecycleService } from '../data-access/files/service';
import type { FileUpdateReceipt } from '../data-access/files/types';
import { projectRequestHash } from '../projects/project-creation-requests';
import { CliCredentials } from './credentials';
import { CliOperation, CliReleaseApproval, type CliCredential, type CliFileSourceUpdateReceipt, type FileSchemaChange } from './entities';
import { CliApprovals } from './approvals';
import { assertFileSchemaBaseline, fileSchemaDependencies } from './file-schema-dependencies';
import { fileSourceParseOptions, requireFileSourceUpload } from './file-source-input';
import { CliProjectAccess } from './project-access';
import { cliError, cliInput } from './protocol';

const action = 'data-source.update-file';
const scope = 'data:source-update';
const schemaScope = 'data:source-schema';
type Input = z.infer<typeof cliFileSourceUpdateSchema>;
type Mapping = z.infer<typeof cliFileSourceMappingSchema>['sheets'];
type Parsed = ReturnType<FileSourceService['prepareCliFile']>['sheets'];
type OperationKey = Pick<CliOperation, 'familyId' | 'operationId'>;

function readMapping(value?: string): Mapping | undefined {
  if (value === undefined) return undefined;
  let data: unknown;
  try { data = JSON.parse(value); } catch { throw cliError(400, 'INVALID_ARGUMENT', '字段映射须是 JSON 对象'); }
  return cliInput(cliFileSourceMappingSchema, data).sheets;
}

function requireTable(tables: FileSourceTable[], name: string | number) {
  const table = tables.find(row => typeof name === 'number' ? row.sheetIndex === name : row.tableName === name);
  if (!table) throw cliError(400, 'FILE_SOURCE_TABLE_NOT_FOUND', '目标工作表不属于此文件来源');
  return table;
}

function storedColumns(table: FileSourceTable) {
  return (table.columns ?? []) as NormalizedColumn[];
}

function autoMap(tables: FileSourceTable[], parsed: Parsed): Mapping {
  return parsed.map(sheet => {
    const table = requireTable(tables, sheet.sheetIndex);
    const columns = storedColumns(table);
    if (sheet.headers.length !== columns.length) throw cliError(400, 'FILE_SOURCE_MAPPING_REQUIRED', '文件列数与目标不同，请提供明确映射');
    const mapping = columns.map(column => {
      const labels = new Set([column.dbColumnName, column.originalColumnName, column.columnAlias]);
      const indexes = sheet.headers.flatMap((header, index) => labels.has(header) ? [index] : []);
      if (indexes.length !== 1) throw cliError(400, 'FILE_SOURCE_MAPPING_REQUIRED', '表头无法唯一对应来源字段，请提供明确映射');
      return { field: column.dbColumnName, columnIndex: indexes[0] };
    });
    return { sheetIndex: sheet.sheetIndex, tableName: table.tableName, columns: mapping };
  });
}

function prepareMapping(tables: FileSourceTable[], parsed: Parsed, mapping: Mapping, allowEmpty: boolean) {
  const targets = new Set<string>(), inputs = new Set<number>();
  return mapping.map(entry => {
    const table = requireTable(tables, entry.tableName);
    const incoming = parsed.find(sheet => sheet.sheetIndex === entry.sheetIndex);
    if (!incoming || targets.has(entry.tableName) || inputs.has(entry.sheetIndex)) {
      throw cliError(400, 'INVALID_ARGUMENT', '输入和目标工作表必须一一对应');
    }
    targets.add(entry.tableName);
    inputs.add(entry.sheetIndex);
    if (!allowEmpty && !incoming.rows.length) throw cliError(400, 'FILE_SOURCE_EMPTY', '追加的工作表至少需要一行数据');
    const stored = storedColumns(table);
    const drops = new Set(entry.dropFields);
    if (drops.size !== (entry.dropFields?.length ?? 0) || [...drops].some(name => !stored.some(column => column.dbColumnName === name))) {
      throw cliError(400, 'INVALID_ARGUMENT', '删除项必须是唯一的现有字段');
    }
    const mapped = new Set(entry.columns.map(column => column.field));
    if (new Set(entry.columns.map(column => column.field.toLowerCase())).size !== entry.columns.length ||
        new Set(entry.columns.map(column => column.columnIndex)).size !== entry.columns.length ||
        stored.some(column => !drops.has(column.dbColumnName) && !mapped.has(column.dbColumnName))) {
      throw cliError(400, 'INVALID_ARGUMENT', '映射须为每个保留字段指定唯一输入列');
    }
    const columns = entry.columns.map(({ field, columnIndex, type }) => {
      const column = stored.find(item => item.dbColumnName === field);
      if (columnIndex >= incoming.headers.length || drops.has(field)) {
        throw cliError(400, 'INVALID_ARGUMENT', '字段映射包含不存在的输入列或已删除字段');
      }
      if (type?.dataType === 'DECIMAL' && type.scale >= type.precision) {
        throw cliError(400, 'INVALID_ARGUMENT', '小数位须小于 DECIMAL 总精度');
      }
      if (column) return { ...column, columnIndex, ...type };
      if (!type || !/^[a-z][a-z0-9_]{0,47}$/.test(field) || field === 'created_at' ||
          stored.some(item => item.dbColumnName.toLowerCase() === field)) {
        throw cliError(400, 'INVALID_ARGUMENT', '新增字段须明确指定 SQL 类型与可用的物理字段名');
      }
      return { columnIndex, dbColumnName: field, originalColumnName: incoming.headers[columnIndex], columnAlias: incoming.headers[columnIndex], ...type };
    });
    const config = {
      tableName: table.tableName, originalName: incoming.originalName, sheetIndex: incoming.sheetIndex, columns,
      dropColumns: entry.dropFields, changeColumnTypes: entry.columns.filter(item => item.type && stored.some(column => column.dbColumnName === item.field)).map(item => item.field),
    };
    const prepared = { sheetIndex: incoming.sheetIndex, sheetName: incoming.originalName, columns, rows: incoming.rows };
    return { config, prepared };
  });
}

function describeSchema(plan: FileUpdatePlan, files: FileSourceService): FileSchemaChange[] {
  return plan.sheets.filter(sheet => sheet.added.length || sheet.removed.length || sheet.modified.length).map(sheet => ({
    tableName: sheet.table.tableName, sheetName: sheet.table.sheetName, rowsBefore: sheet.table.rowCount, inputRows: sheet.rows.length,
    added: sheet.added.map(column => ({ field: column.dbColumnName, type: files.toSqlType(column) })),
    removed: sheet.removed.map(column => ({ field: column.dbColumnName, type: files.toSqlType(column) })),
    changed: sheet.modified.map(({ before, after }) => ({ field: after.dbColumnName, before: files.toSqlType(before), after: files.toSqlType(after) })),
  }));
}

@Injectable()
export class CliFileSourceUpdates {
  constructor(
    private readonly lifecycle: FileSourceLifecycleService,
    private readonly files: FileSourceService,
    private readonly access: CliProjectAccess,
    private readonly credentials: CliCredentials,
    private readonly approvals: CliApprovals,
  ) {}

  async state(key: CliCredential, projectId: string, sourceId: string) {
    await this.access.require(key, projectId, scope);
    return this.lifecycle.withOwnedSource(sourceId, key.userId, async (runner, source) => ({
      sourceId, name: source.sourceName, version: source.currentVersion, rowCount: source.rowCount,
      tables: (await runner.manager.find(FileSourceTable, { where: { sourceId }, order: { sheetIndex: 'ASC' } })).map(table => ({
        tableName: table.tableName, sheetIndex: table.sheetIndex, sheetName: table.sheetName, rowCount: table.rowCount,
        fields: storedColumns(table).map(column => ({ field: column.dbColumnName, title: column.columnAlias || column.originalColumnName, type: this.files.toSqlType(column) })),
      })),
    }));
  }

  async update(key: CliCredential, projectId: string, sourceId: string, input: Input, upload?: Express.Multer.File) {
    const file = requireFileSourceUpload(input, upload);
    const mapping = readMapping(input.mapping);
    const options = fileSourceParseOptions(input);
    const replace = input.mode === 'replace';
    const schemaRequested = mapping?.some(sheet => sheet.dropFields?.length || sheet.columns.some(column => column.type)) === true;
    const backup = replace || input.backup === 'true' || schemaRequested;
    if (schemaRequested) await this.access.require(key, projectId, schemaScope);
    const spec = { action, projectId, sourceId, mode: input.mode, expectedVersion: input.expectedVersion,
      fileName: input.fileName, sha256: input.sha256, options, mapping, backup };
    const request = input.intent === 'apply' ? {
      operation: { familyId: key.familyId, operationId: input.operationId },
      hash: projectRequestHash({ spec, planHash: input.planHash, approvalId: input.approvalId }),
    } : undefined;
    return this.lifecycle.withOwnedSource(sourceId, key.userId, async (runner, source, writer) => {
      const manager = runner.manager;
      const previous = request && await this.readOperation(manager, request.operation, request.hash);
      if (previous?.status === 'succeeded') return previous;
      if (source.currentVersion !== input.expectedVersion) {
        throw cliError(409, 'FILE_SOURCE_VERSION_CONFLICT', '文件版本已变化，请重新读取和预检', {
          expectedVersion: input.expectedVersion, currentVersion: source.currentVersion,
        });
      }
      const { sheets } = this.files.prepareCliFile(input.fileName, file.buffer, options, replace);
      const tables = await manager.find(FileSourceTable, { where: { sourceId }, order: { sheetIndex: 'ASC' } });
      const prepared = prepareMapping(tables, sheets, mapping ?? autoMap(tables, sheets), replace);
      const dto: UpdateFileSourceDataDto = {
        ...options, fileName: input.fileName, fileSize: file.size, fileId: '', filePath: '', expectedVersion: input.expectedVersion,
        updateMode: replace ? 'REPLACE' : 'APPEND', backupBeforeUpdate: backup, autoAdaptSchema: schemaRequested, sheets: prepared.map(entry => entry.config),
      };
      const plan = await writer.plan(runner, source, dto, key.userId, prepared.map(entry => entry.prepared));
      const preview = writer.preview(plan, dto);
      const changes = describeSchema(plan, this.files);
      const impact = changes.length ? await fileSchemaDependencies(manager, key.userId, sourceId, changes) : undefined;
      const planHash = projectRequestHash({ spec, preview, familyId: key.familyId, dependencies: impact?.baselineHash });
      if (input.intent === 'plan') {
        const approval = impact && await this.approvals.planFileSchema(manager, key, projectId, {
          action: 'file-source.schema-update', sourceId, sourceName: source.sourceName, expectedVersion: source.currentVersion,
          planHash, mode: input.mode, sheets: changes, ...impact,
        });
        return {
          status: 'planned', planHash, sourceId, version: source.currentVersion, mode: input.mode, backup,
          ...(impact && approval && { approvalPlanId: approval.planId, approvalPlanExpiresAt: approval.expiresAt, schemaChanges: changes, dependencies: impact.dependencies }),
          sheets: preview.sheets.map(({ columns, ...sheet }) => ({
            ...sheet, columns: columns.map(column => ({ field: column.dbColumnName, columnIndex: column.columnIndex })),
          })),
        };
      }
      if (input.planHash !== planHash || !request) throw cliError(409, 'FILE_SOURCE_PLAN_CHANGED', '文件、字段映射或预检状态已变化，请重新预检');
      if (!impact && input.approvalId) throw cliError(400, 'INVALID_ARGUMENT', '此计划无需结构审批');
      const assertApproval = (tx: EntityManager) => this.assertSchemaApproval(tx, key, projectId, sourceId, input.approvalId, planHash);
      if (impact) await assertApproval(manager);
      const base = { action, projectId, operationId: input.operationId, kind: 'file', sourceId, mode: input.mode, sha256: input.sha256, planHash } as const;
      const pending = await manager.transaction('READ COMMITTED', async tx => {
        const active = await this.credentials.lockActive(key, tx);
        await this.access.require(active, projectId, impact ? schemaScope : scope, tx);
        const stored = await this.readOperation(tx, request.operation, request.hash);
        if (stored) return stored;
        const receipt = { ...base, status: 'running', uploadId: randomUUID() } as const;
        await tx.insert(CliOperation, { ...request.operation, keyId: active.id, planId: null, requestHash: request.hash, receipt });
        return receipt;
      });
      if (pending.status === 'succeeded') return pending;
      const savedUpload = await this.files.saveUpload(key.userId, file, pending.uploadId);
      const complete = ({ versionNumber, rowsBefore, rowsAdded, rowsAfter, rowsDuplicated }: FileUpdateReceipt) =>
        ({ ...base, status: 'succeeded', version: versionNumber, rowsBefore, rowsAdded, rowsAfter, rowsDuplicated } as const);
      const result = await writer.apply(runner, plan, { ...dto, fileId: savedUpload.fileId, filePath: savedUpload.filePath }, key.userId, {
        ...(impact && { beforeSwap: () => manager.transaction('READ COMMITTED', async tx => {
          const active = await this.credentials.lockActive(key, tx);
          await this.access.require(active, projectId, schemaScope, tx);
          await assertApproval(tx);
        }) }),
        authorize: async () => {
          const active = await this.credentials.lockActive(key, manager);
          await this.access.require(active, projectId, impact ? schemaScope : scope, manager, true);
          if (impact) await assertApproval(manager);
        },
        register: async receipt => { await manager.update(CliOperation, request.operation, { receipt: complete(receipt) }); },
      });
      return complete(result);
    });
  }

  private async assertSchemaApproval(manager: EntityManager, key: CliCredential, projectId: string, sourceId: string, id: string | undefined, planHash: string) {
    const rejected = () => cliError(409, 'FILE_SOURCE_SCHEMA_APPROVAL_REQUIRED', '请提供仍有效且与本次文件结构预检匹配的批准记录');
    if (!id) throw rejected();
    const row = await manager.findOneBy(CliReleaseApproval, { id, projectId, familyId: key.familyId, requesterId: key.userId });
    if (!row?.operationId || row.effect.action !== 'file-source.schema-update' || row.effect.sourceId !== sourceId ||
        row.effect.planHash !== planHash || row.expiresAt.getTime() <= Date.now()) throw rejected();
    const approval = await manager.findOneBy(CliOperation, { familyId: key.familyId, operationId: row.operationId });
    if (!approval || !('approvalId' in approval.receipt) || approval.receipt.approvalId !== id || approval.receipt.status !== 'succeeded' ||
        !approval.receipt.result || !('authorizedPlanHash' in approval.receipt.result) || approval.receipt.result.authorizedPlanHash !== planHash) throw rejected();
    await assertFileSchemaBaseline(manager, key.userId, row.effect);
  }

  private async readOperation(manager: EntityManager, operation: OperationKey, requestHash: string): Promise<CliFileSourceUpdateReceipt | undefined> {
    const saved = await manager.findOneBy(CliOperation, operation);
    if (!saved) return undefined;
    if (saved.requestHash !== requestHash || !('action' in saved.receipt) || saved.receipt.action !== action) {
      throw cliError(409, 'OPERATION_ID_REUSED', '操作 ID 已用于其他文件或请求');
    }
    return saved.receipt;
  }
}
