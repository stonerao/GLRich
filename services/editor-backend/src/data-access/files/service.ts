import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  type OnModuleInit,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DataSource, type EntityManager, type QueryRunner } from 'typeorm';
import * as XLSX from 'xlsx';
import type { DataAccessUserContext } from '../db-source.service';
import type {
  DeleteFileSourceDto,
  UpdateFileSourceDataDto,
  UpdateFileSourceInfoDto,
} from '../dto/file-source.dto';
import { FileSource } from '../entities/file-source.entity';
import { FileSourceTable } from '../entities/file-source-table.entity';
import { FileSourceVersion } from '../entities/file-source-version.entity';
import {
  FileSourceService,
  type NormalizedColumn,
} from '../file-source.service';
import { FileJournals } from './journal';
import { managedTable, quote } from './sql';
import type { FileJournal } from './types';
import { FileDataWriter } from './update';

export async function updateFileSourceInfo(manager: EntityManager, source: FileSource, dto: UpdateFileSourceInfoDto) {
  const patch: UpdateFileSourceInfoDto = {};
  if (dto.sourceName !== undefined) {
    const name = dto.sourceName.trim();
    if (!name) throw new BadRequestException('来源名称不能为空');
    patch.sourceName = name;
  }
  if (dto.remark !== undefined) patch.remark = dto.remark;
  if (dto.status !== undefined) patch.status = dto.status;
  if (!Object.keys(patch).length) return source;
  await manager.update(FileSource, source.id, patch);
  return manager.findOneByOrFail(FileSource, { id: source.id });
}

@Injectable()
export class FileSourceLifecycleService implements OnModuleInit {
  private readonly journals = new FileJournals();
  private readonly writer: FileDataWriter;
  constructor(
    private readonly dataSource: DataSource,
    private readonly files: FileSourceService,
  ) {
    this.writer = new FileDataWriter(files, this.journals);
  }
  async onModuleInit() {
    for (const sourceId of new Set(
      this.journals.listPending().map((journal) => journal.sourceId),
    ))
      await this.lock(sourceId, async () => undefined);
  }
  private async recover(runner: QueryRunner, sourceId: string) {
    for (const journal of this.journals
      .listPending()
      .filter((journal) => journal.sourceId === sourceId)) {
      await this.journals.recover(runner, journal);
    }
  }
  private async lock<T>(
    sourceId: string,
    action: (runner: QueryRunner) => Promise<T>,
  ) {
    const runner = this.dataSource.createQueryRunner(),
      key = 'file-source:' + sourceId;
    let acquired = false;
    await runner.connect();
    try {
      const result = await runner.query('SELECT GET_LOCK(?, 10) AS acquired', [
        key,
      ]);
      acquired = Number(result[0].acquired) === 1;
      if (!acquired)
        throw new ConflictException('文件来源正在更新，请稍后重试');
      await this.recover(runner, sourceId);
      return await action(runner);
    } finally {
      try {
        if (acquired) await runner.query('SELECT RELEASE_LOCK(?)', [key]);
      } finally {
        await runner.release();
      }
    }
  }
  private async source(
    runner: QueryRunner,
    id: string,
    user: DataAccessUserContext,
  ) {
    const source = await runner.manager.findOneBy(FileSource, { id });
    if (!source) throw new NotFoundException('文件来源不存在');
    this.files.assertReadable(source, user);
    return source;
  }
  private version(source: FileSource, expected: number) {
    if (source.currentVersion !== expected)
      throw new ConflictException('文件版本已变化，请重新读取后提交');
  }
  async updateInfo(
    id: string,
    dto: UpdateFileSourceInfoDto,
    user: DataAccessUserContext,
  ) {
    return this.lock(id, async (runner) => {
      const source = await this.source(runner, id, user);
      return updateFileSourceInfo(runner.manager, source, dto);
    });
  }
  async updateData(
    id: string,
    dto: UpdateFileSourceDataDto,
    user: DataAccessUserContext,
    dryRun: boolean,
  ) {
    return this.lock(id, async (runner) => {
      const source = await this.source(runner, id, user);
      this.version(source, dto.expectedVersion);
      const plan = await this.writer.plan(runner, source, dto, user.id);
      return dryRun
        ? this.writer.preview(plan, dto)
        : this.writer.apply(runner, plan, dto, user.id);
    });
  }
  async withOwnedSource<T>(
    id: string,
    userId: string,
    action: (runner: QueryRunner, source: FileSource, writer: FileDataWriter) => Promise<T>,
  ) {
    return this.lock(id, async (runner) => {
      const source = await runner.manager.findOneBy(FileSource, { id, ownerId: userId });
      if (!source) throw new NotFoundException('文件来源不存在');
      return action(runner, source, this.writer);
    });
  }
  async versions(id: string, user: DataAccessUserContext) {
    return this.lock(id, async (runner) => {
      await this.source(runner, id, user);
      const history = this.journals.historyFor(id),
        versions = await runner.manager.find(FileSourceVersion, {
          where: { sourceId: id },
          order: { versionNumber: 'DESC' },
        });
      return versions.map((version) => {
        const details = history.find(
            (journal) => journal.nextVersion === version.versionNumber,
          ),
          backup = history.find(
            (journal) =>
              journal.baseVersion === version.versionNumber &&
              journal.backups.length,
          );
        return {
          ...version,
          ...details?.receipt,
          rowsBefore:
            details?.receipt?.rowsBefore ??
            (version.operationType === 'IMPORT' ? 0 : null),
          rowsAfter:
            details?.receipt?.rowsAfter ??
            (version.operationType === 'IMPORT' ? version.rowsAffected : null),
          rowsDuplicated: details?.receipt?.rowsDuplicated ?? null,
          durationMs: details?.receipt?.durationMs ?? null,
          operator: details?.operator || null,
          backupAvailable: Boolean(backup),
        };
      });
    });
  }
  private async usage(runner: QueryRunner, id: string) {
    const access = await runner.query(
      `SELECT COUNT(*) AS count FROM data_access WHERE fileSourceId = ? OR JSON_SEARCH(blueprintData, 'one', ?, NULL, '$.pipeline.nodes[*].fileSourceId', '$.pipelineDormant.nodes[*].fileSourceId', '$.pipelineDesigner.sources[*].fileSourceId') IS NOT NULL`,
      [id, id],
    );
    const models = await runner.query(
      'SELECT COUNT(*) AS count FROM data_models WHERE datasourceId = ?',
      [id],
    );
    const modelGroups = await runner.query(
      'SELECT COUNT(*) AS count FROM data_model_groups WHERE datasourceId = ?',
      [id],
    );
    const accessGroups = await runner.query(
      'SELECT COUNT(*) AS count FROM data_access_group WHERE fileSourceId = ?',
      [id],
    );
    return {
      accesses: Number(access[0].count),
      models: Number(models[0].count),
      folders: Number(modelGroups[0].count) + Number(accessGroups[0].count),
    };
  }
  async dependencies(id: string, user: DataAccessUserContext) {
    return this.lock(id, async (runner) => {
      await this.source(runner, id, user);
      return this.usage(runner, id);
    });
  }
  async remove(
    id: string,
    dto: DeleteFileSourceDto,
    user: DataAccessUserContext,
  ) {
    return this.lock(id, async (runner) => {
      const source = await this.source(runner, id, user);
      this.version(source, dto.expectedVersion);
      const dependencies = await this.usage(runner, id);
      if (dependencies.accesses || dependencies.models || dependencies.folders)
        throw new ConflictException(
          '来源仍被接入、模型或文件夹引用，请先移除相关定义',
        );
      const tables = await runner.manager.find(FileSourceTable, {
          where: { sourceId: id },
        }),
        suffix = randomUUID().replace(/-/g, '').slice(0, 8);
      const journal: FileJournal = {
        id: randomUUID(),
        action: 'DELETE',
        sourceId: id,
        baseVersion: source.currentVersion,
        nextVersion: source.currentVersion,
        operator: user.id,
        entries: tables.map((table) => ({
          table: table.tableName,
          stage: table.tableName + '_tmp_' + suffix,
          incoming: table.tableName + '_in_' + suffix,
          previous: table.tableName + '_old_' + suffix,
        })),
        backups: this.journals
          .historyFor(id)
          .flatMap((history) => history.backups),
      };
      this.journals.save(journal);
      let committed = false;
      try {
        if (journal.entries.length)
          await runner.query(
            'RENAME TABLE ' +
              journal.entries
                .map(
                  (entry) =>
                    `${managedTable(id, entry.table)} TO ${managedTable(id, entry.previous)}`,
                )
                .join(', '),
          );
        await runner.startTransaction();
        await runner.manager.delete(FileSourceVersion, { sourceId: id });
        await runner.manager.delete(FileSourceTable, { sourceId: id });
        await runner.manager.delete(FileSource, { id });
        await runner.commitTransaction();
        committed = true;
        await this.journals.finish(runner, journal);
        return { deleted: true, sourceId: id };
      } catch (error) {
        if (runner.isTransactionActive) await runner.rollbackTransaction();
        if (!committed) await this.journals.restore(runner, journal);
        throw error;
      }
    });
  }
  async export(id: string, user: DataAccessUserContext, version?: number) {
    return this.lock(id, async (runner) => {
      const source = await this.source(runner, id, user),
        workbook = XLSX.utils.book_new();
      const snapshot =
        version !== undefined && version !== source.currentVersion
          ? this.journals
              .historyFor(id)
              .find(
                (journal) =>
                  journal.baseVersion === version && journal.backups.length,
              )
          : undefined;
      if (
        version !== undefined &&
        version !== source.currentVersion &&
        !snapshot
      )
        throw new NotFoundException('此版本没有可下载的数据备份');
      const tables = snapshot
        ? snapshot.backups
        : (
            await runner.manager.find(FileSourceTable, {
              where: { sourceId: id },
              order: { sheetIndex: 'ASC' },
            })
          ).map((table) => ({
            table: table.tableName,
            sheetName: table.sheetName,
            columns: table.columns as NormalizedColumn[],
          }));
      for (const table of tables) {
        const rows = await runner.query(
          `SELECT ${table.columns.map((column) => quote(column.dbColumnName)).join(', ')} FROM ${managedTable(id, table.table)} ORDER BY _row_index, _id`,
        );
        const data = [
          table.columns.map(
            (column) =>
              column.columnAlias ||
              column.originalColumnName ||
              column.dbColumnName,
          ),
          ...rows.map((row: Record<string, unknown>) =>
            table.columns.map((column) => row[column.dbColumnName] ?? null),
          ),
        ];
        XLSX.utils.book_append_sheet(
          workbook,
          XLSX.utils.aoa_to_sheet(data),
          table.sheetName,
        );
      }
      return {
        fileName:
          source.sourceName +
          (version === undefined ? '' : '-v' + version) +
          '.xlsx',
        buffer: XLSX.write(workbook, {
          type: 'buffer',
          bookType: 'xlsx',
        }) as Buffer,
      };
    });
  }
}
