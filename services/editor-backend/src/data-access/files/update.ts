import { BadRequestException, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { QueryRunner } from 'typeorm';
import type { UpdateFileSourceDataDto } from '../dto/file-source.dto';
import { FileSource } from '../entities/file-source.entity';
import { FileSourceTable } from '../entities/file-source-table.entity';
import { FileSourceVersion } from '../entities/file-source-version.entity';
import type {
  FileSourceService,
  NormalizedColumn,
} from '../file-source.service';
import { FileJournals } from './journal';
import { insertFrom, managedTable, quote } from './sql';
import type { FileJournal, FileUpdatePlan, FileUpdateReceipt, SheetUpdate } from './types';
import { sourceFileType } from './read';
import {
  applySchema,
  assertChangedColumnValues,
  assertNoConversionWarnings,
  planSchema,
} from './schema';

export class FileDataWriter {
  private readonly logger = new Logger(FileDataWriter.name);
  constructor(
    private readonly files: FileSourceService,
    private readonly journals: FileJournals,
  ) {}

  async plan(
    runner: QueryRunner,
    source: FileSource,
    dto: UpdateFileSourceDataDto,
    userId: string,
    preparedInput?: { sheetName: string; columns: NormalizedColumn[]; rows: unknown[][] }[],
  ): Promise<FileUpdatePlan> {
    if (!dto.sheets?.length)
      throw new BadRequestException('至少选择一个目标工作表');
    const tables = await runner.manager.find(FileSourceTable, {
      where: { sourceId: source.id },
      order: { sheetIndex: 'ASC' },
    });
    const used = new Set<string>();
    for (const sheet of dto.sheets) {
      if (used.has(sheet.tableName))
        throw new BadRequestException('同一目标工作表只能更新一次');
      used.add(sheet.tableName);
      if (
        !Array.isArray(sheet.columns) ||
        new Set(
          sheet.columns.map((column) =>
            String(column.dbColumnName).toLowerCase(),
          ),
        ).size !== sheet.columns.length
      )
        throw new BadRequestException('字段映射的目标名称不能重复');
    }
    const prepared = preparedInput ?? this.files.prepareSheets(dto, userId),
      sheets: SheetUpdate[] = dto.sheets.map((config, index) => {
        const table = tables.find(
          (table) => table.tableName === config.tableName,
        );
        if (!table) throw new BadRequestException('目标工作表不属于此文件来源');
        managedTable(source.id, table.tableName);
        const schema = planSchema(
          this.files,
          (table.columns || []) as NormalizedColumn[],
          prepared[index].columns,
          config,
          dto,
          table.primaryKey || '',
        );
        const sheet = {
          table,
          ...schema,
          rows: prepared[index].rows,
          incomingSheet: prepared[index].sheetName,
        };
        assertChangedColumnValues(sheet, preparedInput !== undefined);
        return sheet;
      });
    return { source, sheets };
  }

  preview(plan: FileUpdatePlan, dto: UpdateFileSourceDataDto) {
    return {
      sourceId: plan.source.id,
      expectedVersion: plan.source.currentVersion,
      updateMode: dto.updateMode,
      backupBeforeUpdate: dto.backupBeforeUpdate === true,
      sheets: plan.sheets.map((sheet) => ({
        tableName: sheet.table.tableName,
        sheetName: sheet.table.sheetName,
        incomingSheet: sheet.incomingSheet,
        rowsBefore: sheet.table.rowCount,
        inputRows: sheet.rows.length,
        primaryKey: sheet.primaryKey,
        addedFields: sheet.added.map((column) => column.dbColumnName),
        removedFields: sheet.removed.map((column) => column.dbColumnName),
        typeChanges: sheet.modified.map(({ before, after }) => ({
          name: after.dbColumnName,
          before: this.files.toSqlType(before),
          after: this.files.toSqlType(after),
        })),
        clearsPrimaryKey: Boolean(sheet.table.primaryKey && !sheet.primaryKey),
        columns: sheet.input,
        unmappedFields: sheet.columns
          .filter(
            (column) =>
              !sheet.input.some(
                (input) => input.dbColumnName === column.dbColumnName,
              ),
          )
          .map((column) => column.dbColumnName),
      })),
    };
  }

  async apply(
    runner: QueryRunner,
    plan: FileUpdatePlan,
    dto: UpdateFileSourceDataDto,
    operator: string,
    commit?: { beforeSwap?: () => Promise<void>; authorize: () => Promise<void>; register: (receipt: FileUpdateReceipt) => Promise<void> },
  ) {
    const start = Date.now(),
      source = plan.source,
      nextVersion = source.currentVersion + 1,
      id = randomUUID(),
      suffix = id.replace(/-/g, '').slice(0, 8);
    const tables = await runner.manager.find(FileSourceTable, {
      where: { sourceId: source.id },
      order: { sheetIndex: 'ASC' },
    });
    const journal: FileJournal = {
      id,
      sourceId: source.id,
      baseVersion: source.currentVersion,
      nextVersion,
      operator,
      action: 'UPDATE',
      entries: plan.sheets.map((sheet) => ({
        table: sheet.table.tableName,
        stage: sheet.table.tableName + '_tmp_' + suffix,
        previous: sheet.table.tableName + '_old_' + suffix,
        incoming: sheet.table.tableName + '_in_' + suffix,
      })),
      backups: dto.backupBeforeUpdate
        ? tables.map((table) => ({
            table: table.tableName + '_bak_v' + source.currentVersion,
            sheetName: table.sheetName,
            columns: table.columns as NormalizedColumn[],
          }))
        : [],
    };
    this.journals.save(journal);
    try {
      let before = 0,
        after = 0,
        added = 0,
        duplicated = 0;
      for (const [index, table] of tables.entries()) {
        const rows = await runner.query(
          `SELECT COUNT(*) AS count FROM ${managedTable(source.id, table.tableName)}`,
        );
        table.rowCount = Number(rows[0].count);
        before += table.rowCount;
        if (dto.backupBeforeUpdate) {
          const backup = journal.backups[index].table;
          await runner.query(
            `CREATE TABLE ${managedTable(source.id, backup)} LIKE ${managedTable(source.id, table.tableName)}`,
          );
          await runner.query(
            `INSERT INTO ${quote(backup)} SELECT * FROM ${quote(table.tableName)}`,
          );
        }
      }
      for (const [index, sheet] of plan.sheets.entries()) {
        const entry = journal.entries[index],
          table = tables.find((table) => table.id === sheet.table.id)!;
        await runner.query(
          `CREATE TABLE ${managedTable(source.id, entry.stage)} LIKE ${managedTable(source.id, entry.table)}`,
        );
        if (dto.updateMode === 'APPEND')
          await runner.query(
            `INSERT INTO ${quote(entry.stage)} SELECT * FROM ${quote(entry.table)}`,
          );
        await applySchema(runner, this.files, entry.stage, sheet);
        await runner.query(
          `CREATE TABLE ${managedTable(source.id, entry.incoming)} LIKE ${quote(entry.stage)}`,
        );
        await this.files.insertRows(
          entry.incoming,
          sheet.input,
          sheet.rows,
          nextVersion,
          async (sql, params) => {
            const result = await runner.query(sql, params);
            if (commit || sheet.modified.length) await assertNoConversionWarnings(runner);
            return result;
          },
        );
        const offset =
          dto.updateMode === 'APPEND'
            ? Number(
                (
                  await runner.query(
                    `SELECT COALESCE(MAX(_row_index), 0) AS value FROM ${quote(entry.table)}`,
                  )
                )[0].value,
              )
            : 0;
        const inserted = await insertFrom(
          runner,
          entry.stage,
          entry.incoming,
          entry.stage,
          sheet.columns,
          offset,
          dto.updateMode === 'APPEND' ? sheet.primaryKey : undefined,
        );
        added += inserted;
        duplicated += sheet.rows.length - inserted;
        table.rowCount =
          (dto.updateMode === 'APPEND' ? table.rowCount : 0) + inserted;
        table.columns = sheet.columns;
        table.columnCount = sheet.columns.length;
        table.primaryKey = sheet.primaryKey;
      }
      after = tables.reduce((total, table) => total + table.rowCount, 0);
      journal.receipt = {
        sourceId: source.id,
        versionNumber: nextVersion,
        operationType: dto.updateMode,
        rowsBefore: before,
        rowsAdded: added,
        rowsAfter: after,
        rowsDuplicated: duplicated,
        durationMs: Date.now() - start,
      };
      this.journals.save(journal);
      if (commit?.beforeSwap) await commit.beforeSwap();
      await runner.query(
        'RENAME TABLE ' +
          journal.entries
            .flatMap((entry) => [
              `${managedTable(source.id, entry.table)} TO ${managedTable(source.id, entry.previous)}`,
              `${managedTable(source.id, entry.stage)} TO ${managedTable(source.id, entry.table)}`,
            ])
            .join(', '),
      );
      await runner.startTransaction();
      if (commit) await commit.authorize();
      await runner.manager.save(FileSourceTable, tables);
      await runner.manager.update(FileSource, source.id, {
        currentVersion: nextVersion,
        rowCount: after,
        fileName: dto.fileName,
        fileSize: dto.fileSize,
        filePath: dto.filePath,
        fileType: sourceFileType(dto.filePath),
      });
      const savedSource = await runner.manager.findOneByOrFail(FileSource, { id: source.id });
      await runner.manager.save(
        FileSourceVersion,
        runner.manager.create(FileSourceVersion, {
          sourceId: source.id,
          versionNumber: nextVersion,
          operationType: dto.updateMode,
          fileName: dto.fileName,
          fileSize: dto.fileSize,
          rowsAffected: added,
          operationStatus: 'SUCCESS',
          errorMessage: '',
        }),
      );
      journal.receipt.durationMs = Date.now() - start;
      if (commit) await commit.register(journal.receipt);
      await runner.commitTransaction();
      try {
        this.journals.save(journal);
        await this.journals.finish(runner, journal);
      } catch (error) {
        this.logger.error('文件更新已提交，临时表清理将在恢复时继续', error);
      }
      return { source: savedSource, tables, ...journal.receipt };
    } catch (error) {
      try {
        if (runner.isTransactionActive) await runner.rollbackTransaction();
        // COMMIT 异常也可能已经提交，恢复决策必须从库里读取版本。
        await this.journals.recover(runner, journal);
      } catch (recoveryError) {
        this.logger.error('文件更新恢复留待下次取得来源锁后执行', recoveryError);
      }
      if (commit) throw error;
      throw this.files.toFileImportException(error, {
        sourceName: source.sourceName,
        fileName: dto.fileName,
      });
    }
  }
}
